import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { components } from '../../../../contracts/generated/public';
import { publicClient, PublicApiError } from '@/api/client';
import { productProfileKeys, useCreateProductProfile } from './product-profile-hooks';
import { supportReference, toUserFacingError } from '@/api/errors';
import { profileMatchesJob, sameApprovedProfile } from '../api/profile-readiness';
import { productMediaError, type PendingProductImage } from '../api/product-media';

type Input = components['schemas']['ProductInput'];
type Created = Awaited<ReturnType<ReturnType<typeof useCreateProductProfile>['mutateAsync']>>;
type Status = 'idle' | 'submitting' | 'polling' | 'confirming' | 'waiting' | 'retryable' | 'failed' | 'cancelled' | 'error' | 'image-error' | 'succeeded';
const busyStates: Status[] = ['submitting', 'polling', 'confirming'];

/** Owns one submitted intent and its requests; timeout/navigation never manufacture approval. */
export function useProductSubmission(context: string, onConfirmed: (projectId: string) => void, onProject?: (projectId: string) => void) {
  const create = useCreateProductProfile();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Status>('idle');
  const [message, setMessage] = useState('');
  const active = useRef<AbortController>();
  const contextRef = useRef(context); contextRef.current = context;
  const mounted = useRef(false);
  const intent = useRef<{ key: string; nonce: string; input: Input; priceAmount?: number; image?: PendingProductImage; projectId?: string; created?: Created }>();
  const busy = useRef(false);
  const confirmedCallback = useRef(onConfirmed); confirmedCallback.current = onConfirmed;
  const projectCallback = useRef(onProject); projectCallback.current = onProject;
  useEffect(() => {
    mounted.current = true;
    setStatus('idle'); setMessage('');
    return () => { mounted.current = false; active.current?.abort(); busy.current = false; intent.current = undefined; };
  }, [context]);

  async function execute(input?: Input, image?: PendingProductImage, priceAmount?: number) {
    if (busy.current) return;
    const originalContext = context;
    if (input) {
      const key = JSON.stringify({ input, priceAmount, imageKey: image?.key });
      if (intent.current?.key !== key || status === 'failed' || status === 'cancelled') {
        intent.current = { key, nonce: crypto.randomUUID(), input, priceAmount, image,
          projectId: intent.current?.projectId ?? intent.current?.created?.project.id };
      }
    }
    const current = intent.current;
    if (!current) return;
    active.current?.abort();
    const controller = new AbortController(); active.current = controller; busy.current = true;
    const isCurrent = () => mounted.current && contextRef.current === originalContext
      && active.current === controller && !controller.signal.aborted;
    const assertCurrent = () => { if (!isCurrent()) throw new PublicApiError({ code: 'REQUEST_ABORTED' }); };
    const show = (next: Status, text: string) => { assertCurrent(); setStatus(next); setMessage(text); };
    const pause = () => new Promise<void>((resolve, reject) => {
      const abort = () => { clearTimeout(timer); reject(new PublicApiError({ code: 'REQUEST_ABORTED' })); };
      const timer = setTimeout(() => { controller.signal.removeEventListener('abort', abort); resolve(); }, 200);
      controller.signal.addEventListener('abort', abort, { once: true });
    });
    let uploadingImage = false;
    try {
      if (!current.created) {
        show('submitting', 'Đang lưu thông tin sản phẩm…');
        const created = await create.mutateAsync({ input: current.input, priceAmount: current.priceAmount, image: current.image, nonce: current.nonce, signal: controller.signal,
          onUploading: () => { uploadingImage = true; show('submitting', 'Đang lưu ảnh sản phẩm…'); },
          onImageSaved: () => { uploadingImage = false; show('submitting', 'Ảnh đã được lưu. Đang tạo Hồ sơ sản phẩm…'); },
          ...(current.projectId ? { projectId: current.projectId }
            : originalContext !== 'new' && originalContext !== 'demo' ? { projectId: originalContext } : {}),
          onProject: (id) => { assertCurrent(); projectCallback.current?.(id); } });
        assertCurrent(); current.created = created;
      }
      const { project, product, accepted } = current.created;
      show('polling', 'Thông tin đã được lưu. Đang chờ Hồ sơ sản phẩm…');
      for (let attempt = 0; attempt < 12; attempt++) {
        await pause(); assertCurrent();
        const job = await publicClient('get', '/api/v1/jobs/{jobId}', { params: { jobId: accepted.jobId }, signal: controller.signal });
        assertCurrent();
        if (job.id !== accepted.jobId || job.projectId !== project.id || product.projectId !== project.id) {
          throw new PublicApiError({ code: 'PROFILE_NOT_READY' });
        }
        if (job.state === 'CANCELLED') { show('cancelled', 'Đã hủy tạo Hồ sơ sản phẩm. Công việc này chưa hoàn tất.'); return; }
        if (job.state === 'FAILED_FINAL') { show('failed', toUserFacingError(job.error, 'create-product-profile').message); return; }
        if (job.state === 'FAILED_RETRYABLE') { show('retryable', toUserFacingError(job.error, 'create-product-profile').message); return; }
        if (job.state !== 'SUCCEEDED') continue;
        const state = await publicClient('get', '/api/v1/projects/{projectId}/product-profile', {
          params: { projectId: project.id }, signal: controller.signal,
        });
        assertCurrent();
        if (!profileMatchesJob(state, job, product.id) || !state.profile) continue;
        const expected = state.profile;
        if (expected.status === 'superseded') continue;
        show('confirming', 'Đang xác nhận Hồ sơ sản phẩm hiện tại…');
        const confirmed = expected.status === 'approved' ? expected : await publicClient('post', '/api/v1/product-profiles/{profileId}/confirm', {
          params: { profileId: expected.id }, signal: controller.signal,
        });
        assertCurrent();
        if (!sameApprovedProfile(confirmed, expected)) throw new PublicApiError({ code: 'PROFILE_NOT_READY' });
        const latest = await publicClient('get', '/api/v1/projects/{projectId}/product-profile', {
          params: { projectId: project.id }, signal: controller.signal,
        });
        assertCurrent();
        if (!profileMatchesJob(latest, job, product.id) || !sameApprovedProfile(latest.profile, expected)) {
          throw new PublicApiError({ code: 'PROFILE_NOT_READY' });
        }
        queryClient.setQueryData(productProfileKeys.state(project.id), latest);
        show('succeeded', 'Hồ sơ hiện tại đã được xác nhận.');
        confirmedCallback.current(project.id);
        return;
      }
      show('waiting', 'Tiến trình chưa hoàn tất trong thời gian chờ. Công việc vẫn được lưu; hãy kiểm tra lại, không cần tạo dự án mới.');
    } catch (error) {
      if (!isCurrent()) return;
      if (uploadingImage) { show('image-error', `${productMediaError(error)} Ảnh chưa được xác nhận lưu; hãy thử tải lại ảnh để tiếp tục.`); return; }
      const safe = toUserFacingError(error, 'create-product-profile');
      show('error', [safe.message, supportReference(safe)].filter(Boolean).join(' '));
    } finally { if (active.current === controller) busy.current = false; }
  }
  async function resume() {
    if (busy.current) return;
    const created = intent.current?.created;
    if (status === 'retryable' && created) {
      const originalContext = context;
      const controller = new AbortController(); active.current = controller; busy.current = true;
      setStatus('submitting');
      try {
        await publicClient('post', '/api/v1/jobs/{jobId}/retry', { params: { jobId: created.accepted.jobId }, signal: controller.signal });
        if (!mounted.current || controller.signal.aborted || contextRef.current !== originalContext) return;
      } catch (error) {
        if (!mounted.current || controller.signal.aborted || contextRef.current !== originalContext) return;
        setStatus('error'); setMessage(toUserFacingError(error, 'retry-product-profile').message); return;
      } finally { if (active.current === controller) busy.current = false; }
    }
    if (mounted.current) await execute();
  }
  return { submit: execute, resume, status, message, isPending: busyStates.includes(status),
    projectId: intent.current?.created?.project.id };
}
