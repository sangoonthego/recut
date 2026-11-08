import { Link, useParams } from 'react-router-dom';
import { Info } from 'lucide-react';

/** Real projects never silently render fabricated variants. */
export function GenerationUnavailablePage() {
  const { projectId = '' } = useParams();
  return <section data-testid="generation-unavailable" className="mx-auto w-full max-w-3xl rounded-2xl border border-border bg-card p-6 text-foreground sm:p-8">
    <Info aria-hidden="true" className="h-8 w-8 text-text-secondary" />
    <h1 className="mt-4 text-2xl font-semibold">Bước này chưa được triển khai cho dự án thực</h1>
    <p className="mt-3 text-sm leading-relaxed text-text-secondary">ReCut chưa tạo biến thể video cho dự án thực. Script đã xác nhận chỉ là đầu vào cho bước lập kế hoạch; nội dung demo không được dùng thay cho dữ liệu đã lưu.</p>
    <p className="mt-3 text-sm text-text-secondary">Hãy kiểm tra Control Script đã xác nhận trước khi tiếp tục khi tính năng biến thể có sẵn.</p>
    <div className="mt-6 flex flex-wrap gap-4 text-sm underline underline-offset-4">
      <Link to={`/app/projects/${projectId}/product`}>Sản phẩm</Link>
      <Link to={`/app/projects/${projectId}/creative-settings`}>Thiết lập creative</Link>
      <Link to={`/app/projects/${projectId}/angles`}>Hướng sáng tạo đã lưu</Link>
      <Link to={`/app/projects/${projectId}/script`}>Control Script</Link>
      <Link to="/app/projects">Về Dự án</Link>
    </div>
  </section>;
}
