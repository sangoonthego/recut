import { useNavigate } from 'react-router-dom';

export function FooterSection() {
  const navigate = useNavigate();

  return (
    <footer className="border-t border-border/80 bg-surface py-12 text-xs text-muted-foreground">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-8">
        
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          
          {/* Col 1: Brand */}
          <div className="space-y-3 md:col-span-1">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-scarlet-500 text-white font-extrabold">
                R
              </div>
              <span className="text-base font-extrabold text-ink">ReCut</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Operating System for Beauty Short-Form Creative Intelligence.
            </p>
          </div>

          {/* Col 2: Sản phẩm */}
          <div className="space-y-2">
            <h5 className="font-bold text-ink text-xs uppercase tracking-wider">Sản phẩm</h5>
            <ul className="space-y-1.5 font-medium">
              <li>
                <a href="#product" className="hover:text-scarlet-600 transition-colors">Generation & Optimizer</a>
              </li>
              <li>
                <a href="#how-it-works" className="hover:text-scarlet-600 transition-colors">Trước & Với ReCut</a>
              </li>
              <li>
                <a href="#beauty-library" className="hover:text-scarlet-600 transition-colors">Thư viện Beauty</a>
              </li>
            </ul>
          </div>

          {/* Col 3: Quy trình */}
          <div className="space-y-2">
            <h5 className="font-bold text-ink text-xs uppercase tracking-wider">Quy trình</h5>
            <ul className="space-y-1.5 font-medium">
              <li>
                <a href="#how-it-works" className="hover:text-scarlet-600 transition-colors">5 Trạm Generation</a>
              </li>
              <li>
                <a href="#how-it-works" className="hover:text-scarlet-600 transition-colors">Chẩn đoán Timeline</a>
              </li>
              <li>
                <a href="#why-recut" className="hover:text-scarlet-600 transition-colors">Bằng chứng 4 Tầng</a>
              </li>
            </ul>
          </div>

          {/* Col 4: AI & Nghiên cứu */}
          <div className="space-y-2">
            <h5 className="font-bold text-ink text-xs uppercase tracking-wider">Trí tuệ AI</h5>
            <ul className="space-y-1.5 font-medium">
              <li>
                <a href="#why-recut" className="hover:text-scarlet-600 transition-colors">Nguyên tắc Kiểm soát 1 Biến</a>
              </li>
              <li>
                <span className="text-muted-foreground">Pattern Memory Architecture</span>
              </li>
              <li>
                <span className="text-muted-foreground">Beauty DNA Knowledge Base</span>
              </li>
            </ul>
          </div>

        </div>

        {/* Demo & Research Disclosure */}
        <div className="pt-6 border-t border-border/60 text-[11px] text-muted-foreground/80 leading-relaxed space-y-2">
          <p>
            * ReCut là nền tảng thử nghiệm và tối ưu hóa sáng tạo dành riêng cho thương mại điện tử ngành Beauty & Skincare. Mọi phân tích, chỉ số chiến dịch và kết quả thử nghiệm trong bản demo đều là dữ liệu mô phỏng tất định (deterministic simulation) phục vụ nghiên cứu và chuẩn hóa quy trình sáng tạo.
          </p>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 text-[11px]">
            <span>© {new Date().getFullYear()} ReCut. All rights reserved.</span>
            <span>Beauty Creative Intelligence OS</span>
          </div>
        </div>

      </div>
    </footer>
  );
}
