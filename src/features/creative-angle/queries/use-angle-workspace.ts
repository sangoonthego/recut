import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCreativeAngleState, useGenerateCreativeAngles, useConfirmCreativeAngle, useCreativeAngleJobAction } from './creative-angle-hooks';
import { PublicApiError } from '@/api/client';
import type { UserErrorContext } from '@/api/errors';
import { angleBatchCurrent, angleContextOwned, confirmedAngle, sameAngleContext, sameAngleIdentity, sameSelectedAngle } from '../api/angle-readiness';
import { sameJsonSnapshot } from '../model/snapshot-equality';

export function useAngleWorkspace(projectId: string) {
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const acceptedJob = search.get('angleJob');
  const state = useCreativeAngleState(projectId, acceptedJob);
  const generate = useGenerateCreativeAngles(projectId);
  const confirm = useConfirmCreativeAngle(projectId);
  const jobAction = useCreativeAngleJobAction(projectId);
  const [selection, setSelection] = useState<{ id: string; generationId: string }>();
  const [operationError, setOperationError] = useState<unknown>();
  const [errorContext, setErrorContext] = useState<UserErrorContext>('confirm-creative-angle');
  const generationKey = useRef<{ context: string; key: string }>();
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const data = angleContextOwned(state.data, projectId) ? state.data : undefined;
  const [regeneration, setRegeneration] = useState<typeof data>();
  const loadError = state.data && !data ? new PublicApiError({ code: 'BAD_RESPONSE' }) : state.error;
  const referenceMismatch = Boolean(acceptedJob && data?.job?.id !== acceptedJob);
  const pending = Boolean(referenceMismatch || generate.isPending || ['QUEUED', 'RUNNING'].includes(data?.job?.state ?? ''));
  const currentBatch = !referenceMismatch && angleBatchCurrent(data, projectId);
  const confirmed = !referenceMismatch ? confirmedAngle(data, projectId) : undefined;
  const selectedId = confirmed?.id ?? (currentBatch && selection?.generationId === data?.candidates[0]?.generationId ? selection?.id : undefined);
  const mutationsPending = confirm.isPending || jobAction.isPending || generate.isPending;
  const canConfirm = Boolean(currentBatch && !mutationsPending && !confirmed && data?.job?.state === 'SUCCEEDED'
    && data.candidates.every(a => a.status === 'candidate') && data.candidates.some(a => a.id === selectedId));
  const canContinue = Boolean(confirmed && !pending && !mutationsPending);
  const selectionLocked = Boolean(!currentBatch || confirmed || pending || mutationsPending);

  const fresh = async () => {
    const latest = await state.refetch();
    if (latest.error) throw latest.error;
    if (!angleContextOwned(latest.data, projectId)) throw new PublicApiError({ code: 'BAD_RESPONSE' });
    return latest.data!;
  };
  const runGeneration = async (expected?: NonNullable<typeof data>) => {
    if (busy.current || pending || !data || data.job?.state === 'FAILED_RETRYABLE') return;
    busy.current = true; setOperationError(undefined); setErrorContext('generate-creative-angles');
    try {
      const before = await fresh();
      if (!alive.current) return;
      if (expected && (!sameAngleContext(before, expected) || before.contextCurrent !== expected.contextCurrent
        || before.job?.id !== expected.job?.id || before.job?.state !== expected.job?.state
        || !sameJsonSnapshot(before.job?.result, expected.job?.result)
        || before.candidates.length !== expected.candidates.length
        || !expected.candidates.every((angle, index) => sameAngleIdentity(before.candidates[index], angle)
          && before.candidates[index].status === angle.status)
        || angleBatchCurrent(expected, projectId) && !angleBatchCurrent(before, projectId))) {
        throw new PublicApiError({ code: 'ANGLE_NOT_CONFIRMABLE' });
      }
      if (acceptedJob && before.job?.id !== acceptedJob || before.job && ['QUEUED', 'RUNNING', 'FAILED_RETRYABLE'].includes(before.job.state)) return;
      const context = `${before.profile.id}/${before.profile.version}/${before.setup.id}/${before.setup.version}`;
      if (generationKey.current?.context !== context) generationKey.current = { context, key: crypto.randomUUID() };
      const accepted = await generate.mutateAsync(generationKey.current.key);
      if (!alive.current) return;
      if (!accepted.jobId) throw new PublicApiError({ code: 'BAD_RESPONSE' });
      generationKey.current = undefined; setSelection(undefined);
      setSearch(previous => { const next = new URLSearchParams(previous); next.set('angleJob', accepted.jobId); return next; }, { replace: true });
    } catch (error) { if (alive.current) setOperationError(error); }
    finally { if (alive.current) busy.current = false; }
  };
  const requestGeneration = () => {
    if (busy.current || pending || mutationsPending || !data || data.job?.state === 'FAILED_RETRYABLE') return;
    if (data.candidates.length) setRegeneration(data);
    else void runGeneration();
  };
  const confirmRegeneration = () => {
    if (!regeneration) return;
    const expected = regeneration;
    setRegeneration(undefined);
    void runGeneration(expected);
  };
  const advance = async () => {
    if (busy.current || !data || !selectedId || (!canConfirm && !canContinue)) return;
    busy.current = true; setOperationError(undefined); setErrorContext('confirm-creative-angle');
    const expected = data.candidates.find(a => a.id === selectedId)!;
    try {
      const before = await fresh();
      if (!alive.current) return;
      if (!sameAngleContext(before, data) || !angleBatchCurrent(before, projectId)
        || acceptedJob && before.job?.id !== acceptedJob) throw new PublicApiError({ code: 'ANGLE_NOT_CONFIRMABLE' });
      const candidate = before.candidates.find(a => a.id === expected.id);
      if (!sameAngleIdentity(candidate, expected)) throw new PublicApiError({ code: 'ANGLE_NOT_CONFIRMABLE' });
      const alreadyConfirmed = confirmedAngle(before, projectId);
      if (alreadyConfirmed && alreadyConfirmed.id !== expected.id) throw new PublicApiError({ code: 'ANGLE_NOT_CONFIRMABLE' });
      if (!alreadyConfirmed) {
        if (!before.candidates.every(a => a.status === 'candidate')) throw new PublicApiError({ code: 'ANGLE_NOT_CONFIRMABLE' });
        const response = await confirm.mutateAsync(expected.id);
        if (!alive.current) return;
        if (!sameSelectedAngle(response, expected)) throw new PublicApiError({ code: 'ANGLE_NOT_CONFIRMABLE' });
      }
      const latest = await fresh();
      if (!alive.current) return;
      if (!sameAngleContext(latest, data) || !sameSelectedAngle(confirmedAngle(latest, projectId), expected)
        || acceptedJob && latest.job?.id !== acceptedJob) throw new PublicApiError({ code: 'ANGLE_NOT_CONFIRMABLE' });
      navigate(`/app/projects/${projectId}/script`);
    } catch (error) { if (alive.current) setOperationError(error); }
    finally { if (alive.current) busy.current = false; }
  };
  const runJobAction = async (action: 'retry' | 'cancel') => {
    if (busy.current || referenceMismatch || !data?.job) return;
    const expectedId = data.job.id;
    busy.current = true; setOperationError(undefined); setErrorContext('generate-creative-angles');
    try {
      const before = await fresh();
      if (!alive.current) return;
      if (before.job?.id !== expectedId || before.job.projectId !== projectId
        || acceptedJob && acceptedJob !== expectedId
        || !(action === 'retry' ? ['FAILED_RETRYABLE'] : ['QUEUED', 'FAILED_RETRYABLE']).includes(before.job.state)) return;
      const result = await jobAction.mutateAsync({ jobId: expectedId, action });
      if (!alive.current) return;
      if (result.id !== expectedId || result.projectId !== projectId) throw new PublicApiError({ code: 'BAD_RESPONSE' });
      setSelection(undefined);
    } catch (error) { if (alive.current) setOperationError(error); }
    finally { if (alive.current) busy.current = false; }
  };
  return { state, data, loadError, generate, confirm, jobAction, selection, setSelection, pending, confirmed, selectedId,
    canConfirm, canContinue, selectionLocked, referenceMismatch, requestGeneration, regeneration, confirmRegeneration,
    cancelRegeneration: () => setRegeneration(undefined), advance, runJobAction,
    mutationError: operationError, mutationContext: errorContext };
}
