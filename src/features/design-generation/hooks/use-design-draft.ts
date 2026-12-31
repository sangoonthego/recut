import { useContext, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  analyzeDesignProduct, patchDesignDraft, readDesignCampaign, readDesignProduct, readDesignProductProfile,
  saveDesignProjectProduct, type DesignAcceptedDto, type DesignCampaignDto, type DesignDecisionDto,
  type DesignProfileFieldChangesDto, type DesignProfileRevisionResultDto,
} from '@/api/design-generation';
import { deleteProductMedia } from '@/api/product-media';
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
  readonly error?: string;
}

async function readFileBytes(file: File): Promise<ArrayBuffer | null> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  if (typeof FileReader !== 'undefined') {
    return new Promise<ArrayBuffer | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result instanceof ArrayBuffer ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsArrayBuffer(file);
    });
  }
  return null;
}

async function computeFileSha256(file: File): Promise<string | null> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) {
      return null;
    }
    const buffer = await readFileBytes(file);
    if (!buffer) return null;
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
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
  const [uploadActive, setUploadActive] = useState(false);
  const [mutatingReferenceCount, setMutatingReferenceCount] = useState(0);
  const [savingProduct, setSavingProduct] = useState(false);
  const [productSaveError, setProductSaveError] = useState<string | null>(null);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const batchValidationErrorsRef = useRef<string[]>([]);
  const [submittingAnalysis, setSubmittingAnalysis] = useState(false);
  const [analyzedInput, setAnalyzedInput] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<DesignDecisionDto[]>([]);
  const [pendingUploads, setPendingUploads] = useState<PendingUploadPreview[]>([]);
  const pendingUploadsRef = useRef<PendingUploadPreview[]>([]);
  const cancelledUploads = useRef(new WeakSet<File>());
  const uploadedMediaByFileRef = useRef(
    new WeakMap<File, { readonly projectId: string; readonly campaignId: string; readonly media: DesignCampaignDto['references'][number] }>(),
  );
  const deletingMediaIdsRef = useRef(new Set<string>());
  const deletedMediaIdsRef = useRef(new Set<string>());
  const deleteInFlightRef = useRef(new Map<string, Promise<void>>());
  const lifecycleAbortRef = useRef<AbortController>(new AbortController());
  const autosaveTimerRef = useRef<number | null>(null);
  const draftQueueRef = useRef<Promise<void>>(Promise.resolve());
  const uploadInFlightRef = useRef<Promise<void> | null>(null);
  const productSaveInFlightRef = useRef<Promise<void> | null>(null);
  const localEditVersionRef = useRef(0);
  const productSaveSeqRef = useRef(0);
  const activeContextRef = useRef<{ projectId: string | null; campaignId: string | null }>({
    projectId,
    campaignId: campaign?.draft.id ?? null,
  });
  activeContextRef.current = { projectId, campaignId: campaign?.draft.id ?? null };
  const campaignRef = useRef<DesignCampaignDto | null>(campaign);
  campaignRef.current = campaign;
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
    queryKey: [
      'design-generation',
      subject,
      projectId,
      'product-profile',
      pinnedProfile?.id ?? null,
      pinnedProfile?.version ?? null,
    ],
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
        loadedProduct.current || productChanged.current || localEditVersionRef.current > 0 || hydratedProfileId.current) return;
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

  const campaignKeyForProject = (targetProjectId: string) =>
    ['design-generation', subject, targetProjectId, 'campaign', campaignKey[4]] as const;

  const getLatestCampaign = (targetProjectId?: string | null): DesignCampaignDto | null => {
    const resolvedProjectId = targetProjectId ?? campaignRef.current?.draft.projectId ?? projectId;
    if (resolvedProjectId) {
      const cached = client.getQueryData<DesignCampaignDto>(campaignKeyForProject(resolvedProjectId));
      if (cached) return cached;
    }
    if (campaignRef.current && (!resolvedProjectId || campaignRef.current.draft.projectId === resolvedProjectId)) {
      return campaignRef.current;
    }
    return null;
  };

  const remember = (value: DesignCampaignDto) => {
    const sanitizedReferences = value.references.filter(
      (item) => !deletedMediaIdsRef.current.has(item.id) || value.draft.referenceIds.includes(item.id),
    );
    const sanitizedValue = sanitizedReferences.length === value.references.length
      ? value
      : { ...value, references: sanitizedReferences };
    if (!activeContextRef.current.projectId || activeContextRef.current.projectId === sanitizedValue.draft.projectId) {
      campaignRef.current = sanitizedValue;
    }
    client.setQueryData(campaignKeyForProject(sanitizedValue.draft.projectId), sanitizedValue);
  };

  const enqueueDraftPatch = <T,>(task: () => Promise<T>): Promise<T> => {
    const runTask = () => task();
    const next = draftQueueRef.current.then(runTask, runTask);
    draftQueueRef.current = next.then(() => undefined, () => undefined);
    return next;
  };

  const patchRefs = async (value: DesignCampaignDto, ids: string[], primary: string | null, signal: AbortSignal) => {
    const updated = await patchDesignDraft(value.draft.id, {
      expectedRevision: value.draft.revision, referenceIds: ids, primaryMediaId: primary,
    }, signal);
    if (updated.id !== value.draft.id) throw new PublicApiError({ code: 'BAD_RESPONSE' });
    return updated;
  };

  const patchLatestDraft = (
    targetProjectId: string,
    computeNext: (current: DesignCampaignDto) => {
      readonly ids: string[];
      readonly primary: string | null;
      readonly mergeRef?: DesignCampaignDto['references'][number];
      readonly skip?: boolean;
    },
    signal: AbortSignal,
    expectedCampaignId?: string,
  ): Promise<DesignCampaignDto | null> =>
    enqueueDraftPatch(async () => {
      const applyOnce = async (current: DesignCampaignDto): Promise<DesignCampaignDto> => {
        if (current.draft.projectId !== targetProjectId) {
          throw new PublicApiError({ code: 'REQUEST_ABORTED', retryable: false });
        }
        if (expectedCampaignId && current.draft.id !== expectedCampaignId) {
          throw new PublicApiError({ code: 'REQUEST_ABORTED', retryable: false });
        }
        const plan = computeNext(current);
        if (plan.skip) return current;
        const draft = await patchRefs(current, plan.ids, plan.primary, signal);
        signal.throwIfAborted();
        const latestAfter = getLatestCampaign(targetProjectId) ?? current;
        const baseReferences = latestAfter.references.filter(
          (r) => !deletedMediaIdsRef.current.has(r.id) || draft.referenceIds.includes(r.id),
        );
        const references = plan.mergeRef
          ? (baseReferences.some((r) => r.id === plan.mergeRef!.id)
              ? baseReferences.map((r) => (r.id === plan.mergeRef!.id ? plan.mergeRef! : r))
              : [...baseReferences, plan.mergeRef])
          : baseReferences;
        const nextCampaign: DesignCampaignDto = { ...latestAfter, draft, references, analysis: null };
        remember(nextCampaign);
        return nextCampaign;
      };

      const initial = getLatestCampaign(targetProjectId);
      if (!initial) return null;
      try {
        return await applyOnce(initial);
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof PublicApiError && error.code === 'DESIGN_REVISION_CONFLICT') {
          const fresh = await readDesignCampaign(targetProjectId, campaignKey[4] ?? undefined, signal);
          signal.throwIfAborted();
          if (expectedCampaignId && fresh.draft.id !== expectedCampaignId) {
            throw new PublicApiError({ code: 'REQUEST_ABORTED', retryable: false });
          }
          remember(fresh);
          return applyOnce(fresh);
        }
        throw error;
      }
    });

  const bestEffortDeleteMedia = (targetProjectId: string, mediaId: string, signal: AbortSignal): Promise<void> => {
    const existing = deleteInFlightRef.current.get(mediaId);
    if (existing) return existing;
    deletingMediaIdsRef.current.add(mediaId);
    const runDelete = async () => {
      try {
        await deleteProductMedia(mediaId, signal);
        deletedMediaIdsRef.current.add(mediaId);
        if (signal.aborted) return;
        const latest = getLatestCampaign(targetProjectId);
        if (latest && !latest.draft.referenceIds.includes(mediaId)) {
          remember({
            ...latest,
            references: latest.references.filter((item) => item.id !== mediaId),
          });
        }
      } catch (error) {
        if (error instanceof PublicApiError && error.status === 404) {
          deletedMediaIdsRef.current.add(mediaId);
          if (!signal.aborted) {
            const latest = getLatestCampaign(targetProjectId);
            if (latest && !latest.draft.referenceIds.includes(mediaId)) {
              remember({
                ...latest,
                references: latest.references.filter((item) => item.id !== mediaId),
              });
            }
          }
          return;
        }
        if (signal.aborted) return;
        // 409 MEDIA_IN_USE (pinned in historical analysis/generation) is expected; keep it available for safe reuse.
        if (error instanceof PublicApiError && (error.code === 'MEDIA_IN_USE' || error.status === 409)) {
          return;
        }
      } finally {
        deletingMediaIdsRef.current.delete(mediaId);
      }
    };
    const task: Promise<void> = runDelete().finally(() => {
      if (deleteInFlightRef.current.get(mediaId) === task) {
        deleteInFlightRef.current.delete(mediaId);
      }
    });
    deleteInFlightRef.current.set(mediaId, task);
    return task;
  };

  const syncUploadErrors = (nextValidationErrors?: string[]) => {
    if (nextValidationErrors !== undefined) {
      batchValidationErrorsRef.current = nextValidationErrors;
    }
    const failedMessages = pendingUploadsRef.current
      .filter((item) => item.status === 'failed' && item.error)
      .map((item) => item.error!);
    setUploadErrors([...batchValidationErrorsRef.current, ...failedMessages]);
  };

  const changeReference = (id: string, remove: boolean) => {
    const currentCampaign = getLatestCampaign();
    if (!currentCampaign || !currentCampaign.draft.referenceIds.includes(id)) return;
    const targetProjectId = currentCampaign.draft.projectId;
    const targetCampaignId = currentCampaign.draft.id;
    const signal = lifecycleAbortRef.current.signal;
    if (remove) {
      deletingMediaIdsRef.current.add(id);
    }
    setMutatingReferenceCount((n) => n + 1);
    syncUploadErrors([]);
    void (async () => {
      try {
        await patchLatestDraft(
          targetProjectId,
          (latest) => {
            if (!latest.draft.referenceIds.includes(id)) {
              return { ids: latest.draft.referenceIds, primary: latest.draft.primaryMediaId, skip: true };
            }
            const ids = latest.draft.referenceIds.filter((x) => !remove || x !== id);
            const primary = !remove
              ? id
              : latest.draft.primaryMediaId === id
                ? ids[0] ?? null
                : latest.draft.primaryMediaId;
            return { ids, primary };
          },
          signal,
          targetCampaignId,
        );
        if (signal.aborted) return;
        pendingAnalysis.current = undefined;
        setEdited(true);
        setAnalyzedInput(null);
        if (remove) {
          await bestEffortDeleteMedia(targetProjectId, id, signal);
        }
      } catch (error) {
        if (remove) {
          deletingMediaIdsRef.current.delete(id);
        }
        if (!signal.aborted) {
          const fallback = remove ? 'Không thể gỡ ảnh khỏi chiến dịch.' : 'Không thể đổi ảnh chính.';
          syncUploadErrors([`${fallback} ${designMessage(error)}`]);
        }
      } finally {
        if (!signal.aborted) {
          setMutatingReferenceCount((n) => Math.max(0, n - 1));
        }
      }
    })();
  };

  const previousProjectIdRef = useRef<string | null>(projectId);
  useEffect(() => {
    const prev = previousProjectIdRef.current;
    previousProjectIdRef.current = projectId;
    if (prev && projectId && prev !== projectId) {
      lifecycleAbortRef.current.abort();
      lifecycleAbortRef.current = new AbortController();
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      for (const item of pendingUploadsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
      pendingUploadsRef.current = [];
      setPendingUploads([]);
      batchValidationErrorsRef.current = [];
      setUploadErrors([]);
      setUploadingCount(0);
      setUploadActive(false);
      setMutatingReferenceCount(0);
      setSavingProduct(false);
      setProductSaveError(null);
      deletingMediaIdsRef.current.clear();
      deletedMediaIdsRef.current.clear();
      deleteInFlightRef.current.clear();
      localEditVersionRef.current = 0;
      productSaveSeqRef.current = 0;
      productChanged.current = false;
      loadedProduct.current = false;
      hydrated.current = false;
      hydratedProfileId.current = null;
      provisionalProfileId.current = null;
      pendingAnalysis.current = undefined;
    }
  }, [projectId]);

  useEffect(() => {
    const controller = new AbortController();
    lifecycleAbortRef.current = controller;
    const localPreviews = localPreviewsRef.current;
    return () => {
      controller.abort();
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      for (const item of pendingUploadsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
      for (const url of localPreviews.values()) {
        URL.revokeObjectURL(url);
      }
      localPreviews.clear();
    };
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
    fileKeys.current.delete(target.file);
    const priorUploaded = uploadedMediaByFileRef.current.get(target.file);
    if (priorUploaded) {
      uploadedMediaByFileRef.current.delete(target.file);
      const latest = getLatestCampaign(priorUploaded.projectId);
      if (!latest || !latest.draft.referenceIds.includes(priorUploaded.media.id)) {
        void bestEffortDeleteMedia(priorUploaded.projectId, priorUploaded.media.id, lifecycleAbortRef.current.signal);
      }
    }
    URL.revokeObjectURL(target.previewUrl);
    updatePending(pendingUploadsRef.current.filter(item => item.id !== id));
    syncUploadErrors();
  };

  const retryPendingUpload = (id: string) => {
    const target = pendingUploadsRef.current.find(item => item.id === id && item.status === 'failed');
    if (!target) return;
    cancelledUploads.current.delete(target.file);
    const currentProduct = store.getState().product;
    const hasIdentity = Boolean(
      currentProduct.name.trim() && currentProduct.brand.trim() && currentProduct.category.trim(),
    );
    if (workspaceEnabled && projectId) {
      // Workspace auto-flush useEffect picks up status === 'pending' once without double-starting
      updatePending(
        pendingUploadsRef.current.map(item =>
          item === target ? { ...item, status: 'pending', error: undefined } : item,
        ),
      );
      syncUploadErrors([]);
    } else if (!workspaceEnabled && (projectId || hasIdentity)) {
      updatePending(
        pendingUploadsRef.current.map(item =>
          item === target ? { ...item, status: 'uploading', error: undefined } : item,
        ),
      );
      syncUploadErrors([]);
      void startIndependentUpload([target.file]);
    } else {
      updatePending(
        pendingUploadsRef.current.map(item =>
          item === target ? { ...item, status: 'pending', error: undefined } : item,
        ),
      );
      syncUploadErrors([]);
    }
  };

  const markUploadStatus = (files: File[], status: PendingUploadPreview['status']) =>
    updatePending(
      pendingUploadsRef.current.map(item =>
        files.includes(item.file)
          ? { ...item, status, ...(status === 'uploading' ? { error: undefined } : {}) }
          : item,
      ),
    );

  const settleUploads = (files: File[], failed: File[], errorByFile?: ReadonlyMap<File, string>) => {
    updatePending(pendingUploadsRef.current.flatMap(item => {
      if (!files.includes(item.file)) return [item];
      if (failed.includes(item.file)) {
        const message = errorByFile?.get(item.file) ?? item.error;
        return [{ ...item, status: 'failed', ...(message ? { error: message } : {}) }];
      }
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
    const errorByFile = new Map<File, string>();
    appendPendingFiles(filesToUpload.filter(file => !cancelledUploads.current.has(file)));
    markUploadStatus(filesToUpload, 'uploading');
    setUploadActive(true);
    setUploadingCount((n) => n + filesToUpload.length);
    try {
      // Wait for any in-flight reference deletions to commit & prune cache before inspecting stored media or uploading.
      if (deleteInFlightRef.current.size > 0) {
        await Promise.allSettled([...deleteInFlightRef.current.values()]);
        signal.throwIfAborted();
      }
      const existingCampaign = getLatestCampaign();
      const ensured = existingCampaign
        ? { projectId: existingCampaign.draft.projectId, campaign: existingCampaign }
        : await replay(['project', targetProduct], (key) => ensureLiveProjectAndCampaign({
            existingProjectId: projectId, product: targetProduct, projectKey: key, signal,
          }));
      const targetProjectId = ensured.projectId;
      const targetCampaignId = ensured.campaign.draft.id;
      if (!projectId) {
        signal.throwIfAborted();
        loadedProduct.current = true;
        remember(ensured.campaign);
        setProject(targetProjectId, targetCampaignId);
      }

      const uploadFreshForCampaign = async (
        file: File,
        currentCampaign: DesignCampaignDto,
      ): Promise<DesignCampaignDto['references'][number]> => {
        const uploadId = fileKeys.current.get(file) ?? crypto.randomUUID();
        fileKeys.current.set(file, uploadId);
        signal.throwIfAborted();
        const item = await replay(['upload', currentCampaign.draft.id, uploadId], (key) => uploadLiveProductFile({
          projectId: targetProjectId, file, isFirst: currentCampaign.draft.referenceIds.length === 0, key, signal,
        }));
        if (item.projectId !== currentCampaign.draft.projectId || item.productId !== currentCampaign.draft.productId) {
          throw new PublicApiError({ code: 'BAD_RESPONSE' });
        }
        signal.throwIfAborted();
        uploadedMediaByFileRef.current.set(file, {
          projectId: targetProjectId,
          campaignId: currentCampaign.draft.id,
          media: item,
        });
        deletedMediaIdsRef.current.delete(item.id);
        return item;
      };

      const attachItemToDraft = (
        file: File,
        item: DesignCampaignDto['references'][number],
      ) =>
        patchLatestDraft(
          targetProjectId,
          (latest) => {
            if (cancelledUploads.current.has(file) || latest.draft.referenceIds.includes(item.id)) {
              return { ids: latest.draft.referenceIds, primary: latest.draft.primaryMediaId, skip: true };
            }
            return {
              ids: [...latest.draft.referenceIds, item.id],
              primary: latest.draft.primaryMediaId ?? item.id,
              mergeRef: item,
            };
          },
          signal,
          targetCampaignId,
        );

      for (const file of filesToUpload) {
        try {
          if (cancelledUploads.current.has(file)) {
            settleUploads([file], []);
            continue;
          }
          if (deleteInFlightRef.current.size > 0) {
            await Promise.allSettled([...deleteInFlightRef.current.values()]);
            signal.throwIfAborted();
          }
          const latestBefore = getLatestCampaign(targetProjectId) ?? ensured.campaign;
          if (latestBefore.draft.id !== targetCampaignId) {
            throw new PublicApiError({ code: 'REQUEST_ABORTED', retryable: false });
          }
          const fileSha256 = await computeFileSha256(file);
          signal.throwIfAborted();

          // 1) Active-reference deduplication: prevent duplicate active references of identical file + content
          const activeDuplicate = latestBefore.references.find(
            (ref) =>
              latestBefore.draft.referenceIds.includes(ref.id)
              && ref.originalFilename === file.name
              && (fileSha256 ? ref.sha256 === fileSha256 : ref.sizeBytes === file.size),
          );
          if (activeDuplicate) {
            fileKeys.current.delete(file);
            uploadedMediaByFileRef.current.delete(file);
            settleUploads([file], []);
            rejected.push(`${file.name}: Ảnh này đã có trong chiến dịch.`);
            continue;
          }

          // 2) Idempotent retry: if this exact File already uploaded to this campaign but prior PATCH failed, reuse it without re-uploading!
          const priorUploaded = uploadedMediaByFileRef.current.get(file);
          const canReusePriorUpload = Boolean(
            priorUploaded
            && priorUploaded.projectId === targetProjectId
            && priorUploaded.campaignId === targetCampaignId
            && !deletingMediaIdsRef.current.has(priorUploaded.media.id)
            && !deletedMediaIdsRef.current.has(priorUploaded.media.id),
          );

          // 3) Safe reuse: if a previously detached (pinned/retained) stored asset for this campaign has identical SHA-256 and is NOT deleting/deleted, re-attach it directly
          const reusableStored = !canReusePriorUpload && fileSha256
            ? latestBefore.references.find(
                (ref) =>
                  !latestBefore.draft.referenceIds.includes(ref.id)
                  && !deletingMediaIdsRef.current.has(ref.id)
                  && !deletedMediaIdsRef.current.has(ref.id)
                  && ref.projectId === targetProjectId
                  && ref.productId === latestBefore.draft.productId
                  && ref.sha256 === fileSha256,
              )
            : undefined;

          let resolvedItem: DesignCampaignDto['references'][number];
          let uploadedFreshly = false;
          let reusedCandidate = false;

          if (canReusePriorUpload && priorUploaded) {
            resolvedItem = priorUploaded.media;
            reusedCandidate = true;
          } else if (reusableStored) {
            resolvedItem = reusableStored;
            reusedCandidate = true;
          } else {
            const item = await uploadFreshForCampaign(file, latestBefore);
            if (cancelledUploads.current.has(file)) {
              fileKeys.current.delete(file);
              uploadedMediaByFileRef.current.delete(file);
              settleUploads([file], []);
              void bestEffortDeleteMedia(targetProjectId, item.id, lifecycleAbortRef.current.signal);
              continue;
            }
            resolvedItem = item;
            uploadedFreshly = true;
          }

          let updatedCampaign: DesignCampaignDto | null;
          try {
            updatedCampaign = await attachItemToDraft(file, resolvedItem);
          } catch (patchError) {
            signal.throwIfAborted();
            // If PATCH returned 404 NOT_FOUND, verify whether the campaign still exists and only a stale media ID was gone.
            if (patchError instanceof PublicApiError && patchError.status === 404 && patchError.code === 'NOT_FOUND') {
              const fresh = await readDesignCampaign(targetProjectId, campaignKey[4] ?? undefined, signal);
              signal.throwIfAborted();
              if (fresh.draft.id !== targetCampaignId) {
                throw patchError;
              }
              remember(fresh);
              const candidateStillExists = fresh.references.some((ref) => ref.id === resolvedItem.id);
              if (!candidateStillExists && reusedCandidate) {
                deletedMediaIdsRef.current.add(resolvedItem.id);
                uploadedMediaByFileRef.current.delete(file);
                const freshItem = await uploadFreshForCampaign(file, fresh);
                if (cancelledUploads.current.has(file)) {
                  fileKeys.current.delete(file);
                  uploadedMediaByFileRef.current.delete(file);
                  settleUploads([file], []);
                  void bestEffortDeleteMedia(targetProjectId, freshItem.id, lifecycleAbortRef.current.signal);
                  continue;
                }
                resolvedItem = freshItem;
                uploadedFreshly = true;
                updatedCampaign = await attachItemToDraft(file, resolvedItem);
              } else if (candidateStillExists) {
                // Another stale reference ID in client cache caused 404; retry once against authoritative server referenceIds.
                updatedCampaign = await attachItemToDraft(file, resolvedItem);
              } else {
                throw patchError;
              }
            } else {
              throw patchError;
            }
          }
          signal.throwIfAborted();

          // If cancelled while patch was in flight, immediately detach and clean up if freshly uploaded
          if (cancelledUploads.current.has(file)) {
            await patchLatestDraft(
              targetProjectId,
              (latest) => {
                if (!latest.draft.referenceIds.includes(resolvedItem.id)) {
                  return { ids: latest.draft.referenceIds, primary: latest.draft.primaryMediaId, skip: true };
                }
                const remaining = latest.draft.referenceIds.filter((id) => id !== resolvedItem.id);
                const primary = latest.draft.primaryMediaId === resolvedItem.id ? remaining[0] ?? null : latest.draft.primaryMediaId;
                return { ids: remaining, primary };
              },
              lifecycleAbortRef.current.signal,
              targetCampaignId,
            );
            if (uploadedFreshly) {
              void bestEffortDeleteMedia(targetProjectId, resolvedItem.id, lifecycleAbortRef.current.signal);
            }
            fileKeys.current.delete(file);
            uploadedMediaByFileRef.current.delete(file);
            settleUploads([file], []);
            continue;
          }

          fileKeys.current.delete(file);
          uploadedMediaByFileRef.current.delete(file);
          const activeDraft = updatedCampaign?.draft ?? latestBefore.draft;
          added.push({
            id: resolvedItem.id,
            name: resolvedItem.originalFilename || file.name,
            imageUrl: '',
            role: 'unclassified',
            source: 'upload',
            isPrimary: activeDraft.primaryMediaId === resolvedItem.id,
            addedAt: resolvedItem.createdAt,
          });
          adoptPendingPreview(file, resolvedItem.id);
          pendingAnalysis.current = undefined;
          setEdited(true);
          setAnalyzedInput(null);
        } catch (error) {
          if (signal.aborted || (error instanceof PublicApiError && error.code === 'REQUEST_ABORTED')) {
            throw error;
          }
          failed.push(file);
          const message = file.name + ': ' + designMessage(error, 'Tải ảnh không thành công.');
          errorByFile.set(file, message);
          settleUploads([file], [file], errorByFile);
          rejected.push(message);
        } finally {
          if (!signal.aborted) setUploadingCount((n) => Math.max(0, n - 1));
        }
      }
      settleUploads(filesToUpload, failed, errorByFile);
      syncUploadErrors();
      const finalCampaign = getLatestCampaign(targetProjectId) ?? ensured.campaign;
      return { projectId: targetProjectId, campaign: finalCampaign, added, failed, rejected };
    } finally {
      if (!signal.aborted) {
        setUploadActive(false);
        const unsettled = pendingUploadsRef.current.filter(
          (item) => item.status === 'uploading' && filesToUpload.includes(item.file),
        );
        if (unsettled.length) markUploadStatus(unsettled.map((item) => item.file), 'failed');
        syncUploadErrors();
      }
    }
  };

  const startIndependentUpload = (files: File[]): Promise<{
    readonly added: ProductReference[];
    readonly rejected: string[];
  }> => {
    const signal = lifecycleAbortRef.current.signal;
    const prev = uploadInFlightRef.current ?? Promise.resolve();
    let resultAdded: ProductReference[] = [];
    let resultRejected: string[] = [];
    const runPromise = prev.then(async () => {
      if (signal.aborted) return;
      const outcome = await uploadBatchInternal(files, store.getState().product, signal);
      resultAdded = outcome.added;
      resultRejected = outcome.rejected;
      if (!signal.aborted) {
        const nonFailedRejections = outcome.rejected.filter(
          (msg) => !pendingUploadsRef.current.some((item) => item.status === 'failed' && item.error === msg),
        );
        syncUploadErrors(nonFailedRejections);
      }
    }).catch((error) => {
      if (!signal.aborted && !(error instanceof PublicApiError && error.code === 'REQUEST_ABORTED')) {
        const msg = designMessage(error, 'Không thể tải ảnh.');
        resultRejected = [msg];
        syncUploadErrors([msg]);
      }
    });
    const tracked = runPromise.finally(() => {
      if (uploadInFlightRef.current === tracked) {
        uploadInFlightRef.current = null;
      }
    });
    uploadInFlightRef.current = tracked;
    return tracked.then(() => ({ added: resultAdded, rejected: resultRejected }));
  };

  const uploadFiles = async (files: File[]) => {
    const added: ProductReference[] = [], rejected: string[] = [];
    const valid: File[] = [];
    const currentProduct = store.getState().product;
    const existingPending = pendingUploadsRef.current
      .filter((item) => item.status === 'pending')
      .map((item) => item.file);
    const activeCount = (getLatestCampaign()?.draft.referenceIds.length ?? refs.length);
    for (const file of files) {
      const check = validateReferenceFile(file, []);
      if (!check.valid) rejected.push(check.reason!);
      else if (activeCount + pendingUploadsRef.current.length + valid.length >= 10) rejected.push('Mỗi sản phẩm có tối đa 10 ảnh.');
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
      const batch: File[] = [...existingPending];
      for (const file of valid) {
        if (!batch.includes(file)) batch.push(file);
      }
      if (batch.length) {
        const outcome = await startIndependentUpload(batch);
        added.push(...outcome.added);
        rejected.push(...outcome.rejected);
      }
    }
    const validationOnly = rejected.filter(
      (msg) => !pendingUploadsRef.current.some((item) => item.status === 'failed' && item.error === msg),
    );
    syncUploadErrors(validationOnly);
    return { added, rejected };
  };

  const flushPending = useRef<(files: File[]) => void>();
  flushPending.current = (files) => {
    void startIndependentUpload(files);
  };

  useEffect(() => {
    if (!workspaceEnabled || !projectId || !campaign || step !== 'product' || busy || uploadActive || campaign.activeJobIds.length) return;
    const files = pendingUploads.filter(item => item.status === 'pending').map(item => item.file);
    if (files.length) flushPending.current?.(files);
  }, [workspaceEnabled, projectId, campaign, step, busy, uploadActive, pendingUploads]);

  const runBackgroundProductSave = useRef<() => Promise<void>>();
  runBackgroundProductSave.current = async () => {
    const currentCampaign = getLatestCampaign();
    if (!projectId || !currentCampaign || !productChanged.current) return;
    const signal = lifecycleAbortRef.current.signal;
    const editVersion = localEditVersionRef.current;
    const seq = ++productSaveSeqRef.current;
    const payload = normalizeProductPayload(store.getState().product);
    setSavingProduct(true);
    setProductSaveError(null);
    const task = (async () => {
      try {
        const saved = await saveDesignProjectProduct(projectId, payload, signal);
        if (saved.id !== currentCampaign.draft.productId) {
          throw new PublicApiError({ code: 'BAD_RESPONSE' });
        }
        signal.throwIfAborted();
        // Ignore stale out-of-order responses; never overwrite newer local edits
        if (seq !== productSaveSeqRef.current) return;
        client.setQueryData(['design-generation', subject, projectId, 'product'], saved);
        await patchLatestDraft(
          projectId,
          (latest) => ({ ids: latest.draft.referenceIds, primary: latest.draft.primaryMediaId }),
          signal,
          currentCampaign.draft.id,
        );
        signal.throwIfAborted();
        pendingAnalysis.current = undefined;
        // Clear dirty flag ONLY if no newer local edits occurred while this save was in flight
        if (localEditVersionRef.current === editVersion) {
          productChanged.current = false;
        }
      } catch (error) {
        if (!signal.aborted && seq === productSaveSeqRef.current) {
          setProductSaveError(`Chưa lưu được thông tin sản phẩm. ${designMessage(error)}`);
        }
      } finally {
        if (!signal.aborted && seq === productSaveSeqRef.current) {
          setSavingProduct(false);
        }
      }
    })();
    productSaveInFlightRef.current = task.finally(() => {
      if (productSaveInFlightRef.current === task) {
        productSaveInFlightRef.current = null;
      }
    });
    await task;
  };

  const autosaveCampaignId = campaign?.draft.id ?? null;
  const autosaveActiveJobCount = campaign?.activeJobIds.length ?? 0;

  useEffect(() => {
    if (!workspaceEnabled || !projectId || !autosaveCampaignId || pinnedProfile || step !== 'product' || busy ||
        autosaveActiveJobCount > 0 || !productChanged.current ||
        !product.name.trim() || !product.brand.trim() || !product.category.trim()) return;
    const timer = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      void runBackgroundProductSave.current?.();
    }, 600);
    autosaveTimerRef.current = timer;
    return () => {
      window.clearTimeout(timer);
      if (autosaveTimerRef.current === timer) {
        autosaveTimerRef.current = null;
      }
    };
  }, [workspaceEnabled, projectId, autosaveCampaignId, pinnedProfile, step, busy, autosaveActiveJobCount, product]);

  const analyze = (productOverride?: typeof product) => {
    const reanalyzingApproved = Boolean(pinnedProfile && !edited && !productOverride && pendingUploadsRef.current.length === 0);
    return run(async signal => {
      // Cancel any pending debounced autosave timer; analyze() will persist latest product directly below
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      // Wait for any in-flight background upload, delete, or autosave to settle before snapshotting
      if (uploadInFlightRef.current) {
        await uploadInFlightRef.current;
        signal.throwIfAborted();
      }
      if (deleteInFlightRef.current.size > 0) {
        await Promise.allSettled([...deleteInFlightRef.current.values()]);
        signal.throwIfAborted();
      }
      if (productSaveInFlightRef.current) {
        await productSaveInFlightRef.current;
        signal.throwIfAborted();
      }
      const failedPending = pendingUploadsRef.current.filter((item) => item.status === 'failed');
      if (failedPending.length > 0) {
        setError('Có ảnh tải lên thất bại. Vui lòng thử tải lại hoặc gỡ ảnh lỗi trước khi phân tích.');
        return 'validation' as const;
      }
      const targetProduct = productOverride ?? store.getState().product;
      const queuedPending = pendingUploadsRef.current
        .filter((item) => item.status === 'pending')
        .map((item) => item.file);
      const latestRefsCount = getLatestCampaign()?.draft.referenceIds.length ?? refs.length;
      const hasAnyImage = latestRefsCount > 0 || queuedPending.length > 0;
      if (!hasAnyImage || !targetProduct.name.trim() || !targetProduct.brand.trim() || !targetProduct.category.trim()) {
        setError('Hãy nhập thông tin bắt buộc và tải ảnh lên trước khi phân tích.');
        return 'validation' as const;
      }
      setReanalysisRequirement(null);
      setRevisionSuccessMessage(null);
      setProductSaveError(null);
      try {
        let activeCampaign = getLatestCampaign();
        let activeProjectId = projectId;
        if (queuedPending.length > 0) {
          const uploadOutcome = await uploadBatchInternal(queuedPending, targetProduct, signal);
          if (uploadOutcome.failed.length > 0) {
            setError('Một số ảnh chưa tải lên được. Vui lòng thử lại hoặc gỡ ảnh lỗi trước khi phân tích.');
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
            const patched = await patchLatestDraft(
              activeProjectId,
              (latest) => ({ ids: latest.draft.referenceIds, primary: latest.draft.primaryMediaId }),
              signal,
            );
            signal.throwIfAborted();
            productChanged.current = false;
            client.setQueryData(['design-generation', subject, activeProjectId, 'product'], saved);
            if (patched) activeCampaign = patched;
            pendingAnalysis.current = { signature: targetSignature, revision: activeCampaign.draft.revision };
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
      void client.invalidateQueries({
        queryKey: ['design-confirmed-product-intelligence', subject, campaign.draft.id],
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
    uploadFiles, uploadingCount, uploadActive, mutatingReferenceCount,
    savingProduct, productSaveError,
    retryProductSave: () => { void runBackgroundProductSave.current?.(); },
    uploadErrors, retryFiles, pendingUploads, removePendingUpload, retryPendingUpload,
    submittingAnalysis, confirmedProfileMeta, edited,
    approvedProfile:
      approvedProfile.data
      && pinnedProfile
      && approvedProfile.data.id === pinnedProfile.id
      && approvedProfile.data.version === pinnedProfile.version
      && approvedProfile.data.projectId === projectId
        ? approvedProfile.data
        : null,
    approvedProfileLoading: awaitingApprovedProfile && !approvedProfile.isError,
    approvedProfileUnavailable: awaitingApprovedProfile && approvedProfile.isError,
    canRetrySavedAnalysis: pendingUploads.length === 0 && (!edited || analyzedInput === signature),
    markEdited: () => {
      productChanged.current = true;
      localEditVersionRef.current += 1;
      pendingAnalysis.current = undefined;
      setEdited(true);
      setAnalyzedInput(null);
      setRevisionSuccessMessage(null);
      setProductSaveError(null);
    },
  };
}
