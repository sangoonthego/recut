import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { CreativeSettings } from '@/data/demoGeneration';
import { useReCutStore } from '@/store/useReCutStore';
import { useCreativeSetupState, useSaveCreativeSetup, useConfirmCreativeSetup } from './creative-setup-hooks';
import { creativeSetupWorkspaceView, creativeSetupInputFromView, creativeSetupFieldErrors } from '../api/creative-setup';
import type { CreativeSetupWorkspaceModel } from '../model/setup-draft';
import { supportReference, toUserFacingError } from '@/api/errors';
import { PublicApiError } from '@/api/client';
import { approvedSetupMatches, setupStateMatchesProject } from '../api/setup-readiness';

const DEFAULT_CREATIVE_CONSTRAINTS = [
  'Xuất hiện sản phẩm trong 3s đầu',
  'Phụ đề chữ lớn, độ tương phản cao',
  'Không giật gân, phản cảm',
];

const DEFAULT_CLAIM_CONSTRAINTS = [
  'Không cam kết khỏi mụn 100%',
  'Tuân thủ quy định quảng cáo mỹ phẩm',
  'Minh bạch nguồn gốc thành phần',
];


/** Owns the editable draft/revisions and confirmation commands, never a second server cache. */
export function useSetupEditor() {
  const navigate = useNavigate();
  const { projectId = 'demo' } = useParams();
  const isServerSetup = projectId !== 'demo';

  const setProjectMode = useReCutStore((state) => state.setProjectMode);
  const setCurrentStep = useReCutStore((state) => state.setCurrentStep);
  const localCreativeSettings = useReCutStore((state) => state.creativeSettings);
  const setLocalCreativeSettings = useReCutStore((state) => state.setCreativeSettings);

  // Server state hooks
  const setupState = useCreativeSetupState(isServerSetup ? projectId : undefined);
  const saveSetup = useSaveCreativeSetup(projectId);
  const confirmSetup = useConfirmCreativeSetup(projectId);

  // Form model
  const [model, setModel] = useState<CreativeSetupWorkspaceModel>(() => ({
    ...(isServerSetup ? { platform: 'TikTok', objective: 'Chuyển đổi', format: '9:16', duration: '30s', tone: 'Chuyên nghiệp', language: 'vi' } as const : localCreativeSettings),
    cta: isServerSetup ? '' : 'Mua ngay nhận ưu đãi 30%',
    creativeConstraints: isServerSetup ? [] : [...DEFAULT_CREATIVE_CONSTRAINTS],
    claimSafetyConstraints: isServerSetup ? [] : [...DEFAULT_CLAIM_CONSTRAINTS],
    notes: '',
  }));
  const [isDirty, setIsDirty] = useState(false);
  const fieldErrors = creativeSetupFieldErrors(model);
  const isInvalid = Object.keys(fieldErrors).length > 0;
  const isDirtyRef = useRef(false);
  const editRevisionRef = useRef(0);
  const advancingRef = useRef(false);
  const savingRef = useRef(false);
  const confirmedReference = useRef<Parameters<typeof approvedSetupMatches>[1]>();
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  // Extra constraints inputs
  const [newCreativeConstraint, setNewCreativeConstraint] = useState('');
  const [newClaimConstraint, setNewClaimConstraint] = useState('');

  // Mode & step sync
  useEffect(() => {
    if (isServerSetup) return;
    setProjectMode('Generation');
    setCurrentStep(3);
  }, [isServerSetup, setProjectMode, setCurrentStep]);

  // Server state hydration & refresh recovery
  useEffect(() => {
    if (!isServerSetup || !setupState.data?.setup || isDirtyRef.current || !setupStateMatchesProject(setupState.data, projectId)) return;
    const restored = creativeSetupWorkspaceView(setupState.data);
    if (restored) {
      setModel(restored);
      isDirtyRef.current = false;
      setIsDirty(false);
    }
  }, [isServerSetup, setupState.data, projectId]);

  const handleUpdateSetting = <K extends keyof CreativeSetupWorkspaceModel>(key: K, val: CreativeSetupWorkspaceModel[K]) => {
    const updated = { ...model, [key]: val };
    setModel(updated);
    if (isServerSetup) {
      editRevisionRef.current += 1;
      isDirtyRef.current = true;
      setIsDirty(true);
    } else {
      setLocalCreativeSettings({ [key]: val as never });
    }
  };

  const handleAddCreativeConstraint = () => {
    if (!newCreativeConstraint.trim()) return;
    const updated = [...(model.creativeConstraints ?? []), newCreativeConstraint.trim()];
    handleUpdateSetting('creativeConstraints', updated);
    setNewCreativeConstraint('');
  };

  const handleRemoveCreativeConstraint = (index: number) => {
    const updated = (model.creativeConstraints ?? []).filter((_, i) => i !== index);
    handleUpdateSetting('creativeConstraints', updated);
  };

  const handleAddClaimConstraint = () => {
    if (!newClaimConstraint.trim()) return;
    const updated = [...(model.claimSafetyConstraints ?? []), newClaimConstraint.trim()];
    handleUpdateSetting('claimSafetyConstraints', updated);
    setNewClaimConstraint('');
  };

  const handleRemoveClaimConstraint = (index: number) => {
    const updated = (model.claimSafetyConstraints ?? []).filter((_, i) => i !== index);
    handleUpdateSetting('claimSafetyConstraints', updated);
  };

  // Save Draft Handler
  const handleSaveDraft = async () => {
    if (isInvalid || savingRef.current || advancingRef.current) return;
    if (isServerSetup) {
      savingRef.current = true;
      try {
        const submittedRevision = editRevisionRef.current;
        const input = creativeSetupInputFromView(model);
        const saved = await saveSetup.mutateAsync(input);
        if (!alive.current) return;
        if (saved.projectId !== projectId) throw new PublicApiError({ code: 'BAD_RESPONSE' });
        setModel((prev) => ({
          ...prev,
          id: saved.id,
          version: saved.version,
          status: saved.status,
          confirmedAt: saved.confirmedAt,
        }));
        if (editRevisionRef.current === submittedRevision) {
          isDirtyRef.current = false;
          setIsDirty(false);
        }
        toast.success(`Đã lưu thiết lập creative (Phiên bản ${saved.version} - Bản nháp).`, {
          id: `creative-setup-save-${projectId}`,
          description: saved.cta,
        });
      } catch (error) {
        if (!alive.current) return;
        const userError = toUserFacingError(error, 'save-creative-setup');
        toast.error(userError.title, { description: [userError.message, supportReference(userError)].filter(Boolean).join(' ') });
      } finally { savingRef.current = false; }
      return;
    }
    setLocalCreativeSettings(model as CreativeSettings);
    toast.success('Đã lưu thiết lập creative.');
  };

  // Confirm Setup Handler
  const handleConfirm = async (): Promise<boolean> => {
    if (isServerSetup) {
      try {
        const submittedRevision = editRevisionRef.current;
        const input = creativeSetupInputFromView(model);
        const saved = await saveSetup.mutateAsync(input);
        if (!alive.current) return false;
        if (saved.projectId !== projectId) throw new PublicApiError({ code: 'BAD_RESPONSE' });
        const confirmed = await confirmSetup.mutateAsync(saved.id);
        if (!alive.current) return false;
        if (!approvedSetupMatches(confirmed, saved)) throw new PublicApiError({ code: 'SETUP_NOT_CONFIRMED' });
        confirmedReference.current = confirmed;
        setModel((prev) => ({
          ...prev,
          id: confirmed.id,
          version: confirmed.version,
          status: confirmed.status,
          confirmedAt: confirmed.confirmedAt,
        }));
        if (editRevisionRef.current === submittedRevision) {
          isDirtyRef.current = false;
          setIsDirty(false);
        }
        if (editRevisionRef.current !== submittedRevision) {
          toast.info('Bạn đã có thay đổi mới. Hãy xác nhận lại trước khi tiếp tục.');
          return false;
        }
        toast.success('Đã xác nhận thiết lập creative.');
        return true;
      } catch (error) {
        if (!alive.current) return false;
        const userError = toUserFacingError(error, 'confirm-creative-setup');
        toast.error(userError.title, { description: [userError.message, supportReference(userError)].filter(Boolean).join(' ') });
        return false;
      }
    }
    setLocalCreativeSettings(model as CreativeSettings);
    toast.success('Thiết lập creative đã được xác nhận.');
    return true;
  };

  // Continue to Next Step (Creative Angle)
  const handleContinue = async () => {
    if (isInvalid || advancingRef.current || savingRef.current || saveSetup.isPending || confirmSetup.isPending) return;
    advancingRef.current = true;
    try {
      if (isServerSetup) {
        let expected = setupState.data?.setup;
        if (model.status !== 'approved' || isDirtyRef.current) {
          const confirmed = await handleConfirm();
          if (!confirmed) return;
          expected = undefined;
        }
        if (!alive.current) return;
        const latest = await setupState.refetch();
        if (!alive.current) return;
        if (latest.error) throw latest.error;
        const reference = expected ?? confirmedReference.current;
        if (!reference || !setupStateMatchesProject(latest.data, projectId) || !latest.data?.creativeAngleReady
          || !approvedSetupMatches(latest.data.setup, reference) || isDirtyRef.current) throw new PublicApiError({ code: 'SETUP_NOT_CONFIRMED' });
        navigate(`/app/projects/${projectId}/angles`);
      } else {
        setLocalCreativeSettings(model as CreativeSettings);
        navigate('/app/projects/demo/angles');
      }
    } catch (error) {
      if (!alive.current) return;
      const copy = toUserFacingError(error, 'confirm-creative-setup');
      toast.error(copy.title, { description: [copy.message, supportReference(copy)].filter(Boolean).join(' ') });
    } finally {
      advancingRef.current = false;
    }
  };


  return { navigate, projectId, isServerSetup, setupState, saveSetup, confirmSetup, model, isDirty, fieldErrors, isInvalid, newCreativeConstraint, setNewCreativeConstraint, newClaimConstraint, setNewClaimConstraint, handleUpdateSetting, handleAddCreativeConstraint, handleRemoveCreativeConstraint, handleAddClaimConstraint, handleRemoveClaimConstraint, handleSaveDraft, handleContinue };
}
