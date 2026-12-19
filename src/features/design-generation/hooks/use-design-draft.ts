import { useContext, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  analyzeDesignProduct, patchDesignDraft, readDesignCampaign, readDesignProduct, readDesignProductProfile,
  saveDesignProjectProduct, type DesignAcceptedDto, type DesignCampaignDto, type DesignDecisionDto,
} from '@/api/design-generation';
import { PublicApiError } from '@/api/client';
import { StudioContext, useStudio } from '../store/studio-context';
import { validateReferenceFile } from '../model/planner';
import type { ProductReference } from '../model/types';
import { designMessage } from '../services/live/commands';
import {
  inferCanonicalCategory, mapPersistedProfileToProduct, resolveConfirmedProductPatch,
  type ConfirmedProfileMeta,
} from '../services/live/profile-sync';
import {
  confirmReviewedProduct, ensureLiveProjectAndCampaign, normalizeProductPayload, uploadLiveProductFile,
} from '../services/live/workflow-actions';
import type { LiveArtifactViewState } from '../services/live/response-mapper';
import type { useLiveCommand } from './use-live-command';
import type { useDesignGenerationJob } from './use-design-generation-job';

export function useDesignDraft(
  enabled: boolean, subject: string, projectId: string | null, step: string | undefined,
  observer: ReturnType<typeof useDesignGenerationJob>, command: ReturnType<typeof useLiveCommand>,
  states: Record<string, LiveArtifactViewState>, setProject: (projectId: string, campaignId: string) => void,
  watch: (receipt: DesignAcceptedDto) => void,
) {
  const { campaign, campaignKey, refresh, analysisJob } = observer;
  const { run, replay, setError } = command;
  const client = useQueryClient();
  const store = useContext(StudioContext);
  const product = useStudio(s => s.product);
  const refs = useStudio(s => s.references);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [submittingAnalysis, setSubmittingAnalysis] = useState(false);
  const [analyzedInput, setAnalyzedInput] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<DesignDecisionDto[]>([]);
  const [retryFiles, setRetryFiles] = useState<File[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [edited, setEdited] = useState(false);
  const [confirmedProfileMeta, setConfirmedProfileMeta] = useState<ConfirmedProfileMeta | null>(null);
  const hydrated = useRef(false);
  const hydratedProfileId = useRef<string | null>(null);
  const pendingAnalysis = useRef<{ signature: string; revision: number }>();
  const [settingsBase, setSettingsBase] = useState<DesignCampaignDto['draft']['settings']>();
  const fileKeys = useRef(new WeakMap<File, string>());
  const latestProduct = useQuery({
    queryKey: ['design-generation', subject, projectId, 'product'],
    enabled: enabled && !!projectId && !!campaign,
    queryFn: ({ signal }) => readDesignProduct(projectId!, signal),
    retry: false, staleTime: Infinity,
  });
  const pinnedProfile = campaign?.draft.state === 'READY' ? campaign.draft.profile : null;
  const approvedProfile = useQuery({
    queryKey: ['design-generation', subject, projectId, 'product-profile', pinnedProfile?.id ?? null],
    enabled: enabled && step === 'product' && Boolean(pinnedProfile?.id),
    queryFn: ({ signal }) => readDesignProductProfile(pinnedProfile!.id, signal),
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
  useEffect(() => {
    const item = latestProduct.data;
    if (!item || item.id !== campaign?.draft.productId || item.projectId !== projectId ||
        loadedProduct.current || edited || hydratedProfileId.current) return;
    loadedProduct.current = true;
    const isConfirmedDraft = Boolean(campaign?.draft.state === 'READY' && campaign.draft.profile);
    store.getState().updateProduct({
      name: item.name, brand: item.brand, description: item.description,
      category: item.productType || item.category, benefits: item.benefits ?? [],
      confirmed: isConfirmedDraft,
      confirmedAt: campaign?.draft.profile?.confirmedAt,
    });
    if (isConfirmedDraft && campaign?.draft.profile) {
      setConfirmedProfileMeta((prev) => prev?.profileId === campaign.draft.profile!.id ? prev : {
        profileId: campaign.draft.profile!.id,
        version: campaign.draft.profile!.version,
        confirmedAt: campaign.draft.profile!.confirmedAt,
        canonicalCategory: inferCanonicalCategory(item.category),
        productType: item.productType?.trim() || null,
      });
    }
  }, [latestProduct.data, campaign, projectId, store, edited]);

  // Hydrate authoritative persisted ProductProfile when returning to Step 1 or reloading a confirmed campaign.
  useEffect(() => {
    const profile = approvedProfile.data;
    if (!profile || !pinnedProfile || profile.id !== pinnedProfile.id ||
        edited || hydratedProfileId.current === profile.id) return;
    hydratedProfileId.current = profile.id;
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
      return [{
        id, name: item.originalFilename || id, role: 'unclassified', imageUrl: states[id]?.objectUrl ?? '',
        isPrimary: id === campaign.draft.primaryMediaId, source: 'upload', fileName: item.originalFilename,
        fileSizeBytes: item.sizeBytes, mimeType: item.mediaType, addedAt: item.createdAt,
      }];
    });
    if (JSON.stringify(store.getState().references) !== JSON.stringify(list)) store.getState().replaceServerReferences(list);
  }, [campaign, states, store]);

  const signature = JSON.stringify([product, refs.map(ref => [ref.id, ref.isPrimary])]);
  const ready = Boolean(campaign?.draft.state === 'READY' && campaign.draft.profile && !edited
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
    setEdited(true);
    setAnalyzedInput(null);
    await refresh();
  });

  const uploadFiles = async (files: File[]) => {
    const added: ProductReference[] = [], rejected: string[] = [], failed: File[] = [];
    const valid: File[] = [];
    for (const file of files) {
      const check = validateReferenceFile(file, []);
      if (!check.valid) rejected.push(check.reason!);
      else if (refs.length + valid.length >= 10) rejected.push('Mỗi sản phẩm có tối đa 10 ảnh.');
      else valid.push(file);
    }
    if (valid.length && !projectId && (!product.name.trim() || !product.brand.trim() || !product.category.trim())) {
      setRetryFiles(valid);
      rejected.push('Nhập tên, thương hiệu và danh mục rồi chọn “Tải ảnh đã chọn”.');
    } else if (valid.length) {
      await run(async signal => {
        setUploadingCount(valid.length);
        setRetryFiles(valid);
        try {
          const ensured = campaign ? { projectId: campaign.draft.projectId, campaign }
            : await replay(['project', product], key => ensureLiveProjectAndCampaign({
              existingProjectId: projectId, product, projectKey: key, signal,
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
          for (const file of valid) {
            try {
              // A retry keeps the original File and key. The server deduplicates the bytes.
              const uploadId = fileKeys.current.get(file) ?? crypto.randomUUID();
              fileKeys.current.set(file, uploadId);
              signal.throwIfAborted();
              const item = await replay(['upload', draft.id, uploadId], key => uploadLiveProductFile({
                projectId: ensured.projectId, file, isFirst: !draft.referenceIds.length, key, signal,
              }));
              if (item.projectId !== draft.projectId || item.productId !== draft.productId) throw new PublicApiError({ code: 'BAD_RESPONSE' });
              if (draft.referenceIds.includes(item.id)) continue;
              draft = await patchRefs({ ...current, draft }, [...draft.referenceIds, item.id], draft.primaryMediaId ?? item.id, signal);
              signal.throwIfAborted();
              uploaded.push(item);
              added.push({ id: item.id, name: item.originalFilename || file.name, imageUrl: '', role: 'unclassified',
                source: 'upload', isPrimary: draft.primaryMediaId === item.id, addedAt: item.createdAt });
              client.setQueryData(['design-generation', subject, draft.projectId, 'campaign', campaignKey[4]],
                { ...current, draft, references: uploaded.slice(), analysis: null });
              setEdited(true);
              setAnalyzedInput(null);
            } catch (error) {
              signal.throwIfAborted();
              if (error instanceof PublicApiError && error.status === 409) throw error;
              failed.push(file);
              rejected.push(file.name + ': ' + designMessage(error, 'Tải ảnh không thành công.'));
            } finally {
              if (!signal.aborted) setUploadingCount(n => Math.max(0, n - 1));
            }
          }
          setRetryFiles(failed);
          await client.invalidateQueries({ queryKey: ['design-generation', subject, draft.projectId, 'campaign'] });
        } finally {
          if (!signal.aborted) setUploadingCount(0);
        }
      });
    }
    setUploadErrors(rejected);
    return { added, rejected };
  };

  const analyze = () => run(async signal => {
    if (!campaign || !projectId || !refs.length || !product.name.trim() || !product.brand.trim() || !product.category.trim()) {
      setError('Hãy nhập thông tin bắt buộc và tải ảnh lên trước khi phân tích.');
      return;
    }
    setSubmittingAnalysis(true);
    try {
      const body = normalizeProductPayload(product);
      // A lost analysis receipt must replay the same revision, without another PUT/PATCH.
      if (pendingAnalysis.current?.signature !== signature) {
        const saved = await saveDesignProjectProduct(projectId, body, signal);
        if (saved.id !== campaign.draft.productId) throw new PublicApiError({ code: 'BAD_RESPONSE' });
        const draft = await patchRefs(campaign, campaign.draft.referenceIds, campaign.draft.primaryMediaId, signal);
        signal.throwIfAborted();
        pendingAnalysis.current = { signature, revision: draft.revision };
        remember({ ...campaign, draft, analysis: null });
        setEdited(true);
      }
      const { revision } = pendingAnalysis.current;
      const accepted = await replay(['analysis', campaign.draft.id, signature, revision], key =>
        analyzeDesignProduct(campaign.draft.id, revision, key, signal)).catch(error => {
        if (error instanceof PublicApiError && error.status === 409) pendingAnalysis.current = undefined;
        throw error;
      });
      pendingAnalysis.current = undefined;
      signal.throwIfAborted();
      setEdited(true);
      setAnalyzedInput(signature);
      setDecisions([]);
      watch(accepted);
      await refresh();
    } finally {
      setSubmittingAnalysis(false);
    }
  });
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
    loadedProduct.current = true;
    store.getState().updateProduct(resolved.productPatch);
    setConfirmedProfileMeta({
      profileId: latest.draft.profile.id,
      version: latest.draft.profile.version,
      confirmedAt: latest.draft.profile.confirmedAt,
      canonicalCategory: resolved.canonicalCategory,
      productType: resolved.productType,
    });
    remember(latest);
    setEdited(false);
    setAnalyzedInput(null);
    return true;
  });

  return {
    initialized, settingsBase, setSettingsBase, ready, analysis, decisions, setDecisions, analyze, confirm, changeReference,
    uploadFiles, uploadingCount, uploadErrors, retryFiles, submittingAnalysis, confirmedProfileMeta, edited,
    markEdited: () => { pendingAnalysis.current = undefined; setEdited(true); setAnalyzedInput(null); },
  };
}
