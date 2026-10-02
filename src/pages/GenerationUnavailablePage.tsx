import { Link, useParams } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';
import { useCreativeAngleState } from '@/api/creative-angle-hooks';

export function GenerationUnavailablePage() {
  const { projectId = '' } = useParams();
  const angles = useCreativeAngleState(projectId);
  return <section data-testid="generation-unavailable" className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10">
    <div className="rounded-2xl border border-border bg-card p-6 sm:p-10">
      <LockKeyhole aria-hidden="true" className="mb-4 h-7 w-7 text-muted-foreground" />
      <h1 className="text-2xl font-semibold">Bước tiếp theo chưa khả dụng</h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">{angles.data?.controlScriptReady && angles.data.contextCurrent
        ? 'Hướng sáng tạo đã được xác nhận và lưu. Script & Storyboard và Biến thể chưa được triển khai cho dự án này; chưa có kịch bản hay video nào được tạo.'
        : 'Hãy hoàn tất các bước trước và xác nhận một hướng sáng tạo. Script & Storyboard và Biến thể chưa được triển khai cho dự án này.'}</p>
      <Link to={`/app/projects/${projectId}/angles`} className="mt-6 inline-block rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Quay lại Creative Angle</Link>
    </div>
  </section>;
}
