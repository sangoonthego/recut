import { useContext, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  analyzeDesignProduct, patchDesignDraft, readDesignCampaign, readDesignProduct, readDesignProductProfile,
  saveDesignProjectProduct, type DesignAcceptedDto, type DesignCampaignDto, type DesignDecisionDto,
  type DesignProfileFieldChangesDto, type DesignProfileRevisionResultDto,
} from '@/api/design-generation';
import { PublicApiError } from '@/api/client';
import { StudioContext, useStudio } from '../store/studio-context';
import { validateReferenceFile } from '../model/planner';
import type { ProductReference } from '../model/types';
import { designMessage } from '../services/live/commands';
import { isCampaignWorkspaceEnabled } from '../services/live/mode-config';
import {
  mapPersistedProfileToProduct, mapRevisionResultToProduct, resolveConfirmedProductPatch,
  type ConfirmedProfileMeta,
} from '../services/live/profile-sync';
import {
  confirmReviewedProduct, ensureLiveProjectAndCampaign, normalizeProductPayload, reviseLiveProductProfile,
  uploadLiveProductFile,
} from '../services/live/workflow-actions';
import type { LiveArtifactViewState } from '../services/live/response-mapper';
import type { useLiveCommand } from './use-live-command';
import type { useDesignGenerationJob } from './use-design-generation-job';

export interface PendingUploadPreview {
  readonly id: string;
  readonly file: File;
  readonly name: string;
  readonly previewUrl: string;
  readonly status: 'pending' | 'uploading' | 'failed';
}

export function useDesignDraft(
  enabled: boolean, subject: string, projectId: string | null, step: string | undefined,
  observer: ReturnType<typeof useDesignGenerationJob>, command: ReturnType<typeof useLiveCommand>,
  states: Record<string, LiveArtifactViewState>, setProject: (projectId: string, campaignId: string) => void,
  watch: (receipt: DesignAcceptedDto) => void,
) {
  const { campaign, campaignKey, refresh, analysisJob } = observer;
  const { run, replay, setError, busy } = command;
  const client = useQueryClient();
  const store = useContext(StudioContext);
  const product = useStudio(s => s.product);
  const refs = useStudio(s => s.references);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [submittingAnalysis, setSubmittingAnalysis] = useState(false);
  const [analyzedInput, setAnalyzedInput] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<DesignDecisionDto[]>([]);
  const [pendingUploads, setPendingUploads] = useState<PendingUploadPreview[]>([]);
  const pendingUploadsRef = useRef<PendingUploadPreview[]>([]);
  const cancelledUploads = useRef(new WeakSet<File>());
  const workspaceEnabled = isCampaignWorkspaceEnabled();
  const retryFiles = pendingUploads.map((item) => item.file);
  const [initialized, setInitialized] = useState(false);
  const [edited, setEdited] = useState(false);
  const [confirmedProfileMeta, setConfirmedProfileMeta] = useState<ConfirmedProfileMeta | null>(null);
  const [reanalysisRequirement, setReanalysisRequirement] = useState<{
    readonly reason: string;
    readonly pendingChanges: DesignProfileFieldChangesDto;
  } | null>(null);
  const [revisionSuccessMessage, setRevisionSuccessMessage] = useState<string | null>(null);
  const hydrated = useRef(false);
  const hydratedProfileId = useRef<string | null>(null);
  const provisionalProfileId = useRef<string | null>(null);
  const pendingAnalysis = useRef<{ signature: string; revision: number }>();
  const [settingsBase, setSettingsBase] = useState<DesignCampaignDto['draft']['settings']>();
  const fileKeys = useRef(new WeakMap<File, string>());
  const localPreviewsRef = useRef<Map<string, string>>(new Map());
  const latestProduct = useQuery({
    queryKey: ['design-generation', subject, projectId, 'product'],
    enabled: enabled && !!projectId && !!campaign,
    queryFn: ({ signal }) => readDesignProduct(projectId!, signal),
    retry: false, staleTime: Infinity,
  });
  const pinnedProfile = campaign?.draft.state === 'READY' ? campaign.draft.profile : null;
  const approvedProfile = useQuery({
    queryKey: ['design-generation', subject, projectId, 'product-profile', pinnedProfile?.id ?? null],
    enabled: enabled && Boolean(pinnedProfile?.id),
    queryFn: async ({ signal }) => {
      const profile = await readDesignProductProfile(pinnedProfile!.id, signal);
      if (profile.id !== pinnedProfile!.id || profile.version !== pinnedProfile!.version
          || profile.status !== 'approved' || profile.projectId !== projectId) {
        throw new PublicApiError({ code: 'BAD_RESPONSE' });
      }
      return profile;
    },
    retry: false, staleTime: Infinity,
  });
  useEffect(() => {
    if (!campaign || hydrated.current) return;
    const { settings, title } = campaign.draft;
    store.setState({ customCampaignTitle: title, selectedThemeId: settings.themeId });
    store.getState().setCustomAssetRoles(settings.requestedRoles);
    store.getState().setIncludeMarketingContent(settings.includeContent);
    setSettingsBase(settings);
    hydrated.current = true;
    setInitialized(true);
  }, [campaign, store]);

  const loadedProduct = useRef(false);
  const productChanged = useRef(false);
  useEffect(() => {
    if (!campaign || pinnedProfile || !hydratedProfileId.current) return;
    hydratedProfileId.current = null;
    provisionalProfileId.current = null;
    setConfirmedProfileMeta(null);
    setRevisionSuccessMessage(null);
    setReanalysisRequirement(null);

    // The reference set changed. Return to the input draft and discard the
    // current form's approved visual facts while retaining historical profiles.
    loadedProduct.current = productChanged.current;
    store.getState().updateProduct({
      ...(!productChanged.current && { name: '', brand: '', category: '', description: '', benefits: [] }),
      confirmed: false,
      confirmedAt: undefined,
      visualAttributes: [],
      colorPalette: [],
      analysisSource: 'user-edited',
    });
  }, [campaign, pinnedProfile, store]);

  useEffect(() => {
    const item = latestProduct.data;
    if (!item || item.id !== campaign?.draft.productId || item.projectId !== projectId ||
        loadedProduct.current || productChanged.current || hydratedProfileId.current) return;
    if (pinnedProfile) return;
    loadedProduct.current = true;
    store.getState().updateProduct({
      name: item.name, brand: item.brand, description: item.description,
      category: item.productType || item.category, benefits: item.benefits ?? [],
      confirmed: false,
    });
  }, [latestProduct.data, campaign, pinnedProfile, projectId, store]);

  // Hydrate authoritative persisted ProductProfile when returning to Step 1, reloading, or reconciling post-confirm.
  useEffect(() => {
    const profile = approvedProfile.data;
    if (!profile || !pinnedProfile || profile.id !== pinnedProfile.id || edited) return;
    if (hydratedProfileId.current === profile.id && provisionalProfileId.current !== profile.id) return;
    hydratedProfileId.current = profile.id;
    provisionalProfileId.current = null;
    loadedProduct.current = true;
    const mapped = mapPersistedProfileToProduct(profile, latestProduct.data);
    store.getState().updateProduct(mapped.productPatch);
    setConfirmedProfileMeta({
      profileId: profile.id,
      version: profile.version,
      confirmedAt: profile.confirmedAt ?? pinnedProfile.confirmedAt,
      canonicalCategory: mapped.canonicalCategory,
      productType: mapped.productType,
    });
  }, [approvedProfile.data, pinnedProfile, latestProduct.data, edited, store]);

  useEffect(() => {
    if (!campaign) return;
    const byId = new Map(campaign.references.map(item => [item.id, item]));
    const list: ProductReference[] = campaign.draft.referenceIds.flatMap(id => {
      const item = byId.get(id);
      if (!item) return [];
      const serverUrl = states[id]?.objectUrl;
      const localUrl = localPreviewsRef.current.get(id);
      if (serverUrl && localUrl) {
        URL.revokeObjectURL(localUrl);
        localPreviewsRef.current.delete(id);
      }
      return [{
        id, name: item.originalFilename || id, role: 'unclassified', imageUrl: serverUrl || localUrl || '',
        isPrimary: id === campaign.draft.primaryMediaId, source: 'upload', fileName: item.originalFilename,
        fileSizeBytes: item.sizeBytes, mimeType: item.mediaType, addedAt: item.createdAt,
      }];
    });
    if (JSON.stringify(store.getState().references) !== JSON.stringify(list)) store.getState().replaceServerReferences(list);
  }, [campaign, states, store]);

  const signature = JSON.stringify([product, refs.map(ref => [ref.id, ref.isPrimary])]);
  const reanalysisNeedsReview = Boolean(analyzedInput === signature && campaign?.analysis
    && analysisJob?.state === 'SUCCEEDED' && analysisJob.analysisId === campaign.analysis.id);
  const awaitingApprovedProfile = Boolean(pinnedProfile && !edited && confirmedProfileMeta?.profileId !== pinnedProfile.id);
  const ready = Boolean(campaign && pinnedProfile && !awaitingApprovedProfile && !edited && !reanalysisNeedsReview
    && !campaign.eligibility.assignments.some(item => item.status === 'INELIGIBLE' && item.reason === 'PREVIEW_PENDING'));
  const analysis = campaign?.analysis && !ready &&
    (!analysisJob || (analysisJob.state === 'SUCCEEDED' && analysisJob.analysisId === campaign.analysis.id)) &&
    (analyzedInput === signature || (!edited && !analyzedInput && campaign.analysis.sourceDraftRevision === campaign.draft.revision)) ? campaign.analysis : null;
  useEffect(() => setDecisions([]), [analysis?.id]);

  const remember = (value: DesignCampaignDto) => {
    client.setQueryData(campaignKey, value);
  };
  const patchRefs = async (value: DesignCampaignDto, ids: string[], primary: string | null, signal: AbortSignal) => {
    const updated = await patchDesignDraft(value.draft.id, {
      expectedRevision: value.draft.revision, referenceIds: ids, primaryMediaId: primary,
    }, signal);
    if (updated.id !== value.draft.id) throw new PublicApiError({ code: 'BAD_RESPONSE' });
    return updated;
  };
  const changeReference = (id: string, remove: boolean) => run(async signal => {
    if (!campaign || !campaign.draft.referenceIds.includes(id)) return;
    const ids = campaign.draft.referenceIds.filter(x => !remove || x !== id);
    const primary = !remove ? id : campaign.draft.primaryMediaId === id ? ids[0] ?? null : campaign.draft.primaryMediaId;
    const draft = await patchRefs(campaign, ids, primary, signal);
    signal.throwIfAborted();
    remember({ ...campaign, draft, analysis: null });
    pendingAnalysis.current = undefined;
    setEdited(true);
    setAnalyzedInput(null);
    await refresh();
  }, remove ? 'Không thể gỡ ảnh khỏi chiến dịch.' : 'Không thể đổi ảnh chính.');

  useEffect(() => () => {
    for (const item of pendingUploadsRef.current) {
      URL.revokeObjectURL(item.previewUrl);
    }
    for (const url of localPreviewsRef.current.values()) {
      URL.revokeObjectURL(url);
    }
    localPreviewsRef.current.clear();
  }, []);

  const updatePending = (next: PendingUploadPreview[]) => {
    pendingUploadsRef.current = next;
    setPendingUploads(next);
  };

  const appendPendingFiles = (files: File[]) => {
    const next = [...pendingUploadsRef.current];
    for (const file of files) {
      if (next.some(item => item.file.name === file.name && item.file.size === file.size
          && item.file.lastModified === file.lastModified)) continue;
      cancelledUploads.current.delete(file);
      next.push({ id: crypto.randomUUID(), file, name: file.name, status: 'pending', previewUrl: URL.createObjectURL(file) });
    }
    updatePending(next);
  };

  const removePendingUpload = (id: string) => {
    const target = pendingUploadsRef.current.find(item => item.id === id);
    if (!target) return;
    cancelledUploads.current.add(target.file);
    URL.revokeObjectURL(target.previewUrl);
    updatePending(pendingUploadsRef.current.filter(item => item.id !== id));
  };

  const retryPendingUpload = (id: string) => {
    const target = pendingUploadsRef.current.find(item => item.id === id && item.status === 'failed');
    if (!target) return;
    updatePending(pendingUploadsRef.current.map(item => item === target ? { ...item, status: 'pending' } : item));
    if (!workspaceEnabled) void uploadFiles([]);
  };

  const markUploadStatus = (files: File[], status: PendingUploadPreview['status']) =>
    updatePending(pendingUploadsRef.current.map(item => files.includes(item.file) ? { ...item, status } : item));

  const settleUploads = (files: File[], failed: File[]) => {
    updatePending(pendingUploadsRef.current.flatMap(item => {
      if (!files.includes(item.file)) return [item];
      if (failed.includes(item.file)) return [{ ...item, status: 'failed' }];
      URL.revokeObjectURL(item.previewUrl);
      return [];
    }));
  };

  const adoptPendingPreview = (file: File, mediaId: string) => {
    let adopted = false;
    updatePending(pendingUploadsRef.current.flatMap(item => {
      if (item.file !== file) return [item];
      if (!adopted) {
        adopted = true;
        const previous = localPreviewsRef.current.get(mediaId);
        if (previous && previous !== item.previewUrl) URL.revokeObjectURL(previous);
        localPreviewsRef.current.set(mediaId, item.previewUrl);
      } else {
        URL.revokeObjectURL(item.previewUrl);
      }
      return [];
    }));
  };

  const uploadBatchInternal = async (
    filesToUpload: File[],
    targetProduct: typeof product,
    signal: AbortSignal,
  ): Promise<{
    readonly projectId: string;
    readonly campaign: DesignCampaignDto;
    readonly added: ProductReference[];
    readonly failed: File[];
    readonly rejected: string[];
  }> => {
    const added: ProductReference[] = [];
    const failed: File[] = [];
    const rejected: string[] = [];
    appendPendingFiles(filesToUpload.filter(file => !cancelledUploads.current.has(file)));
    markUploadStatus(filesToUpload, 'uploading');
    setUploadingCount(filesToUpload.length);
    try {
      const ensured = campaign
        ? { projectId: campaign.draft.projectId, campaign }
        : await replay(['project', targetProduct], (key) => ensureLiveProjectAndCampaign({
            existingProjectId: projectId, product: targetProduct, projectKey: key, signal,
          }));
      const current = ensured.campaign;
      let draft = current.draft;
      if (!projectId) {
        signal.throwIfAborted();
        loadedProduct.current = true;
        client.setQueryData(['design-generation', subject, ensured.projectId, 'campaign', null], current);
        setProject(ensured.projectId, draft.id);
      }
      const uploaded = [...current.references];
      for (const file of filesToUpload) {
        try {
          if (cancelledUploads.current.has(file)) continue;
          // A retry keeps the original File and key. The server deduplicates the bytes.
          const uploadId = fileKeys.current.get(file) ?? crypto.randomUUID();
          fileKeys.current.set(file, uploadId);
          signal.throwIfAborted();
          const item = await replay(['upload', draft.id, uploadId], (key) => uploadLiveProductFile({
            projectId: ensured.projectId, file, isFirst: !draft.referenceIds.length, key, signal,
          }));
          if (item.projectId !== draft.projectId || item.productId !== draft.productId) {
            throw new PublicApiError({ code: 'BAD_RESPONSE' });
          }
          signal.throwIfAborted();
          if (cancelledUploads.current.has(file) || draft.referenceIds.includes(item.id)) {
            settleUploads([file], []);
            continue;
          }
          draft = await patchRefs(
            { ...current, draft },
            [...draft.referenceIds, item.id],
            draft.primaryMediaId ?? item.id,
            signal,
          );
          signal.throwIfAborted();
          if (cancelledUploads.current.has(file)) {
            const remaining = draft.referenceIds.filter(id => id !== item.id);
            const primary = draft.primaryMediaId === item.id ? remaining[0] ?? null : draft.primaryMediaId;
            draft = await patchRefs({ ...current, draft }, remaining, primary, signal);
            settleUploads([file], []);
            continue;
          }
          uploaded.push(item);
          added.push({
            id: item.id, name: item.originalFilename || file.name, imageUrl: '', role: 'unclassified',
            source: 'upload', isPrimary: draft.primaryMediaId === item.id, addedAt: item.createdAt,
          });
          adoptPendingPreview(file, item.id);
          client.setQueryData(
            ['design-generation', subject, draft.projectId, 'campaign', campaignKey[4]],
            { ...current, draft, references: uploaded.slice(), analysis: null },
          );
          pendingAnalysis.current = undefined;
          setEdited(true);
          setAnalyzedInput(null);
        } catch (error) {
          signal.throwIfAborted();
          if (error instanceof PublicApiError && error.status === 409) throw error;
          failed.push(file);
          settleUploads([file], [file]);
          rejected.push(file.name + ': ' + designMessage(error, 'Tải ảnh không thành công.'));
        } finally {
          if (!signal.aborted) setUploadingCount((n) => Math.max(0, n - 1));
        }
      }
      settleUploads(filesToUpload, failed);
      const nextCampaign: DesignCampaignDto = { ...current, draft, references: uploaded.slice(), analysis: null };
      await client.invalidateQueries({ queryKey: ['design-generation', subject, draft.projectId, 'campaign'] });
      return { projectId: ensured.projectId, campaign: nextCampaign, added, failed, rejected };
    } finally {
      if (!signal.aborted) {
        setUploadingCount(0);
        const unsettled = pendingUploadsRef.current.filter(item => item.status === 'uploading' && filesToUpload.includes(item.file));
        if (unsettled.length) markUploadStatus(unsettled.map(item => item.file), 'failed');
      }
    }
  };

  const uploadFiles = async (files: File[]) => {
    const added: ProductReference[] = [], rejected: string[] = [];
    const valid: File[] = [];
    const currentProduct = store.getState().product;
    const existingPending = pendingUploadsRef.current.map((item) => item.file);
    for (const file of files) {
      const check = validateReferenceFile(file, []);
      if (!check.valid) rejected.push(check.reason!);
      else if (refs.length + existingPending.length + valid.length >= 10) rejected.push('Mỗi sản phẩm có tối đa 10 ảnh.');
      else valid.push(file);
    }
    const hasIdentity = Boolean(
      currentProduct.name.trim() && currentProduct.brand.trim() && currentProduct.category.trim(),
    );
    if (workspaceEnabled && projectId) {
      if (valid.length) appendPendingFiles(valid);
    } else if (valid.length && !projectId && !hasIdentity) {
      // Queue locally with immediate visual preview; auto-uploads seamlessly once required basic info is entered.
      appendPendingFiles(valid);
    } else if (valid.length || (existingPending.length && (projectId || hasIdentity))) {
      // Merge any previously queued pending files with newly selected files so nothing is ever lost.
      const batch: File[] = [...existingPending];
      for (const file of valid) {
        if (!batch.includes(file)) batch.push(file);
      }
      if (batch.length) {
        await run(async (signal) => {
          const outcome = await uploadBatchInternal(batch, currentProduct, signal);
          added.push(...outcome.added);
          rejected.push(...outcome.rejected);
        });
      }
    }
    setUploadErrors(rejected);
    return { added, rejected };
  };

  const flushPending = useRef<(files: File[]) => void>();
  flushPending.current = files => {
    void run(async signal => {
      const outcome = await uploadBatchInternal(files, store.getState().product, signal);
      setUploadErrors(outcome.rejected);
    }, 'Không thể tải ảnh.');
  };

  useEffect(() => {
    if (!workspaceEnabled || !projectId || !campaign || step !== 'product' || busy || campaign.activeJobIds.length) return;
    const files = pendingUploads.filter(item => item.status === 'pending').map(item => item.file);
    if (files.length) flushPending.current?.(files);
  }, [workspaceEnabled, projectId, campaign, step, busy, pendingUploads]);

  const savePendingProduct = useRef<() => void>();
  savePendingProduct.current = () => {
    if (!projectId || !campaign || !productChanged.current) return;
    const input = store.getState().product;
    const payload = normalizeProductPayload(input);
    const signature = JSON.stringify(payload);
    void run(async signal => {
      const saved = await saveDesignProjectProduct(projectId, payload, signal);
      if (saved.id !== campaign.draft.productId) throw new PublicApiError({ code: 'BAD_RESPONSE' });
      signal.throwIfAborted();
      const draft = await patchRefs(campaign, campaign.draft.referenceIds, campaign.draft.primaryMediaId, signal);
      signal.throwIfAborted();
      client.setQueryData(['design-generation', subject, projectId, 'product'], saved);
      remember({ ...campaign, draft, analysis: null });
      pendingAnalysis.current = undefined;
      if (JSON.stringify(normalizeProductPayload(store.getState().product)) === signature) productChanged.current = false;
    }, 'Không thể lưu thông tin sản phẩm.');
  };

  useEffect(() => {
    if (!workspaceEnabled || !projectId || !campaign || pinnedProfile || step !== 'product' || busy ||
        command.error || campaign.activeJobIds.length || !productChanged.current ||
        !product.name.trim() || !product.brand.trim() || !product.category.trim()) return;
    const timer = window.setTimeout(() => savePendingProduct.current?.(), 450);
    return () => window.clearTimeout(timer);
  }, [workspaceEnabled, projectId, campaign, pinnedProfile, step, busy, command.error, product]);

  const analyze = (productOverride?: typeof product) => {
    const reanalyzingApproved = Boolean(pinnedProfile && !edited && !productOverride && pendingUploadsRef.current.length === 0);
    return run(async signal => {
      const targetProduct = productOverride ?? store.getState().product;
      const currentPending = pendingUploadsRef.current.map((item) => item.file);
      const hasAnyImage = refs.length > 0 || currentPending.length > 0;
      if (!hasAnyImage || !targetProduct.name.trim() || !targetProduct.brand.trim() || !targetProduct.category.trim()) {
        setError('Hãy nhập thông tin bắt buộc và tải ảnh lên trước khi phân tích.');
        return 'validation' as const;
      }
      setReanalysisRequirement(null);
      setRevisionSuccessMessage(null);
      try {
        let activeCampaign = campaign;
        let activeProjectId = projectId;
        if (currentPending.length > 0) {
          const uploadOutcome = await uploadBatchInternal(currentPending, targetProduct, signal);
          setUploadErrors(uploadOutcome.rejected);
          if (uploadOutcome.failed.length > 0) {
            setError('Một số ảnh chưa tải lên được. Vui lòng thử lại trước khi phân tích.');
            return 'validation' as const;
          }
          activeCampaign = uploadOutcome.campaign;
          activeProjectId = uploadOutcome.projectId;
        }
        if (!activeCampaign || !activeProjectId || activeCampaign.draft.referenceIds.length === 0) {
          setError('Hãy nhập thông tin bắt buộc và tải ảnh lên trước khi phân tích.');
          return 'validation' as const;
        }
        setSubmittingAnalysis(true);
        const primaryMediaId = activeCampaign.draft.primaryMediaId;
        const targetSignature = JSON.stringify([
          targetProduct,
          activeCampaign.draft.referenceIds.map((id) => [id, id === primaryMediaId]),
        ]);
        // Explicit re-analysis of the approved view uses the saved inputs and leaves the profile intact.
        // If a receipt is lost, replay against the same revision.
        if (pendingAnalysis.current?.signature !== targetSignature) {
          const savedInput = latestProduct.data;
          const useSavedInput = reanalyzingApproved || (!productOverride && !productChanged.current
            && savedInput?.id === activeCampaign.draft.productId && savedInput.projectId === activeProjectId);
          if (useSavedInput) {
            pendingAnalysis.current = { signature: targetSignature, revision: activeCampaign.draft.revision };
          } else {
            const saved = await saveDesignProjectProduct(activeProjectId, normalizeProductPayload(targetProduct), signal);
            if (saved.id !== activeCampaign.draft.productId) throw new PublicApiError({ code: 'BAD_RESPONSE' });
            const draft = await patchRefs(
              activeCampaign,
              activeCampaign.draft.referenceIds,
              activeCampaign.draft.primaryMediaId,
              signal,
            );
            signal.throwIfAborted();
            productChanged.current = false;
            client.setQueryData(['design-generation', subject, activeProjectId, 'product'], saved);
            pendingAnalysis.current = { signature: targetSignature, revision: draft.revision };
            remember({ ...activeCampaign, draft, analysis: null });
            activeCampaign = { ...activeCampaign, draft, analysis: null };
            setEdited(true);
          }
        }
        const { revision } = pendingAnalysis.current;
        const campaignIdForAnalysis = activeCampaign.draft.id;
        const accepted = await replay(['analysis', campaignIdForAnalysis, targetSignature, revision], key =>
          analyzeDesignProduct(campaignIdForAnalysis, revision, key, signal)).catch(error => {
          if (error instanceof PublicApiError && error.status === 409) pendingAnalysis.current = undefined;
          throw error;
        });
        pendingAnalysis.current = undefined;
        signal.throwIfAborted();
        if (!reanalyzingApproved) setEdited(true);
        setAnalyzedInput(targetSignature);
        setDecisions([]);
        watch(accepted);
        await refresh();
        return 'accepted' as const;
      } finally {
        setSubmittingAnalysis(false);
      }
    }, reanalyzingApproved ? 'Không thể phân tích lại sản phẩm.' : 'Không thể phân tích sản phẩm.');
  };
  const confirm = () => run(async signal => {
    if (!analysis || !campaign || !projectId) return false;
    const baseProductSnapshot = store.getState().product;
    const analysisSnapshot = analysis;
    const decisionsSnapshot = decisions;
    const latest = await replay(['confirm', campaign.draft.id, analysis.id, campaign.draft.revision, decisions], async key => {
      const confirmed = await confirmReviewedProduct(campaign, decisions, key, signal);
      const current = await readDesignCampaign(projectId, campaignKey[4] ?? undefined, signal);
      if (confirmed.profile.id !== current.draft.profile?.id || confirmed.profile.version !== current.draft.profile.version) {
        throw new PublicApiError({ code: 'DESIGN_ANALYSIS_STALE' });
      }
      return current;
    });
    signal.throwIfAborted();
    if (latest.draft.id !== campaign.draft.id || latest.draft.state !== 'READY' || !latest.draft.profile) {
      throw new PublicApiError({ code: 'DESIGN_ANALYSIS_STALE' });
    }
    const resolved = resolveConfirmedProductPatch({
      baseProduct: baseProductSnapshot,
      analysis: analysisSnapshot,
      decisions: decisionsSnapshot,
      confirmedAt: latest.draft.profile.confirmedAt,
    });
    hydratedProfileId.current = latest.draft.profile.id;
    provisionalProfileId.current = latest.draft.profile.id;
    loadedProduct.current = true;
    productChanged.current = false;
    store.getState().updateProduct(resolved.productPatch);
    setConfirmedProfileMeta({
      profileId: latest.draft.profile.id,
      version: latest.draft.profile.version,
      confirmedAt: latest.draft.profile.confirmedAt,
      canonicalCategory: resolved.canonicalCategory,
      productType: resolved.productType,
    });
    setReanalysisRequirement(null);
    setRevisionSuccessMessage(null);
    remember(latest);
    setEdited(false);
    setAnalyzedInput(null);
    void client.invalidateQueries({
      queryKey: ['design-generation', subject, projectId, 'product-profile', latest.draft.profile.id],
    });
    return true;
  });

  const reviseProfile = (
    changes: DesignProfileFieldChangesDto,
  ): Promise<DesignProfileRevisionResultDto | undefined> => run(async (signal) => {
    if (!campaign || !projectId || campaign.draft.state !== 'READY' || !campaign.draft.profile) {
      return undefined;
    }
    const baseProfile = campaign.draft.profile;
    setReanalysisRequirement(null);
    setRevisionSuccessMessage(null);
    const result = await replay(
      ['profile-revision', campaign.draft.id, campaign.draft.revision, baseProfile.id, baseProfile.version, changes],
      (key) => reviseLiveProductProfile({
        campaign,
        baseProfileId: baseProfile.id,
        baseProfileVersion: baseProfile.version,
        changes,
        idempotencyKey: key,
        signal,
      }),
    );
    signal.throwIfAborted();

    if (result.outcome === 'REANALYSIS_REQUIRED') {
      setReanalysisRequirement({
        reason: result.reason ?? 'Thay đổi này ảnh hưởng đến thông tin nhận diện sản phẩm. Cần phân tích lại ảnh để tiếp tục.',
        pendingChanges: changes,
      });
      return result;
    }

    if (result.outcome === 'REVISED') {
      const mapped = mapRevisionResultToProduct(result);
      hydratedProfileId.current = result.profile.id;
      provisionalProfileId.current = null;
      loadedProduct.current = true;
      store.getState().updateProduct(mapped.productPatch);
      const prevTitle = store.getState().customCampaignTitle;
      if (
        mapped.productPatch.name
        && (!prevTitle || prevTitle === campaign.draft.title || prevTitle === store.getState().product.name)
      ) {
        store.setState({ customCampaignTitle: mapped.productPatch.name });
      }
      setConfirmedProfileMeta({
        profileId: result.profile.id,
        version: result.profile.version,
        confirmedAt: result.profile.confirmedAt,
        canonicalCategory: mapped.canonicalCategory,
        productType: mapped.productType,
      });
      remember({
        ...campaign,
        draft: {
          ...campaign.draft,
          revision: result.draftRevision,
          state: 'READY',
          profile: result.profile,
        },
      });
      setEdited(false);
      setAnalyzedInput(null);
      setRevisionSuccessMessage('Thông tin sản phẩm đã được cập nhật.');
      void client.invalidateQueries({
        queryKey: ['design-generation', subject, projectId, 'product-profile'],
      });
    }
    return result;
  }, 'Không thể cập nhật hồ sơ sản phẩm.');

  const applyChangesAndReanalyze = async (changes: DesignProfileFieldChangesDto) => {
    const current = store.getState().product;
    const nextProduct = {
      ...current,
      ...(changes.brand !== undefined ? { brand: changes.brand } : {}),
      ...(changes.name !== undefined ? { name: changes.name } : {}),
      ...(changes.category !== undefined ? { category: changes.category } : {}),
      ...(changes.summary !== undefined ? { description: changes.summary } : {}),
      ...(changes.benefits !== undefined ? { benefits: [...changes.benefits] } : {}),
      confirmed: false,
    };
    store.getState().updateProduct(nextProduct);
    productChanged.current = true;
    pendingAnalysis.current = undefined;
    setEdited(true);
    setAnalyzedInput(null);
    setReanalysisRequirement(null);
    await analyze(nextProduct);
  };

  return {
    initialized, settingsBase, setSettingsBase, ready, analysis, decisions, setDecisions, analyze, confirm,
    reviseProfile, applyChangesAndReanalyze, reanalysisRequirement,
    clearReanalysisRequirement: () => setReanalysisRequirement(null),
    revisionSuccessMessage,
    clearRevisionSuccessMessage: () => setRevisionSuccessMessage(null),
    changeReference,
    uploadFiles, uploadingCount, uploadErrors, retryFiles, pendingUploads, removePendingUpload, retryPendingUpload,
    submittingAnalysis, confirmedProfileMeta, edited,
    approvedProfileLoading: awaitingApprovedProfile && !approvedProfile.isError,
    approvedProfileUnavailable: awaitingApprovedProfile && approvedProfile.isError,
    canRetrySavedAnalysis: pendingUploads.length === 0 && (!edited || analyzedInput === signature),
    markEdited: () => {
      productChanged.current = true;
      pendingAnalysis.current = undefined;
      setEdited(true);
      setAnalyzedInput(null);
      setRevisionSuccessMessage(null);
    },
  };
}
