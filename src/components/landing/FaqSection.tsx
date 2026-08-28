import { useState } from 'react';
import { HelpCircle, ChevronDown, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const faqs: FaqItem[] = [
  {
    id: 'faq-01',
    question: 'ReCut thực sự giúp tôi làm gì?',
    answer:
      'ReCut có hai cách bắt đầu. Bạn có thể tạo short-form creative mới từ product link bằng Generation, hoặc đưa một creative đang có vào Optimizer để ReCut phân tích, khoanh vùng điểm cần chú ý và đề xuất một thay đổi có căn cứ trước khi remake và test.',
  },
  {
    id: 'faq-02',
    question: 'ReCut có phải là một AI video generator thông thường không?',
    answer:
      'Không. Generation giúp tạo creative mới nhưng vẫn đi qua product analysis, thiết lập creative, chọn góc nội dung, duyệt kịch bản, tạo biến thể và chuẩn bị test. Optimizer tập trung vào giữ phần tốt và chỉ chỉnh đúng phần cần thay đổi.',
  },
  {
    id: 'faq-03',
    question: 'Tôi chỉ cần dán link sản phẩm là đủ sao?',
    answer:
      'Với Generation, product link là điểm bắt đầu chính. ReCut sẽ cấu trúc các thông tin như hình ảnh, mô tả, lợi ích, claim, thành phần và review để làm nền cho creative. Nếu nguồn chưa đủ dữ liệu, bạn vẫn có thể kiểm tra và bổ sung trước khi đi tiếp.',
  },
  {
    id: 'faq-04',
    question: 'Nếu tôi đã có sẵn video quảng cáo thì sao?',
    answer:
      'Khi đó bạn dùng Optimizer. ReCut phân tích hình ảnh, lời thoại, chữ trên màn hình và cấu trúc nội dung để tạo Functional Timeline, sau đó kết hợp evidence và reference để hình thành weak-region hypothesis và hướng chỉnh sửa.',
  },
  {
    id: 'faq-05',
    question: 'ReCut có tự quyết định creative thay tôi không?',
    answer:
      'Không hoàn toàn. ReCut xử lý phần phức tạp và đưa ra đề xuất, còn bạn vẫn giữ các checkpoint quan trọng như chọn creative angle, duyệt kịch bản chính và quyết định những biến thể nào sẽ được đưa sang test.',
  },
  {
    id: 'faq-06',
    question: 'Các biến thể của ReCut khác nhau như thế nào?',
    answer:
      'ReCut ưu tiên controlled variants. Ví dụ nếu đang test Hook 0–3s, các biến thể có thể thay voice, overlay text và opening visual trong vùng đó, trong khi angle, body script, proof, CTA và duration vẫn được giữ nguyên.',
  },
  {
    id: 'faq-07',
    question: 'ReCut có đảm bảo CTR, CVR hay ROAS sẽ tăng không?',
    answer:
      'Không. ReCut không cam kết uplift nếu chưa có controlled experiment. Reference, benchmark hay Pattern Memory chỉ giúp tạo performance prior và hypothesis tốt hơn, không phải causal ground truth. Kết quả thực tế vẫn cần được xác nhận bằng test.',
  },
  {
    id: 'faq-08',
    question: 'Tôi có cần dữ liệu campaign thật để dùng ReCut không?',
    answer:
      'Không bắt buộc. Public Mode có thể dựa trên creative, product intelligence và reference phù hợp. Nếu bạn có first-party campaign data, Evidence Mode có thể bổ sung retention, CTR, CVR hoặc các metric liên quan để đánh giá sát hơn.',
  },
  {
    id: 'faq-09',
    question: 'ReCut học được gì sau mỗi lần test?',
    answer:
      'ReCut có thể lưu Context → Variation → Outcome → Confidence vào Pattern Memory. Mục tiêu không phải biến một test thành quy luật, mà tích lũy dần các trường hợp đã kiểm chứng để recommendation sau có thêm căn cứ.',
  },
];

export function FaqSection() {
  const [openId, setOpenId] = useState<string | null>('faq-01');

  const toggleFaq = (id: string) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  return (
    <section id="faq" className="py-16 md:py-24 border-t border-border/70 bg-canvas scroll-mt-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto space-y-3 mb-12 sm:mb-16">
          <div className="inline-flex items-center gap-2 rounded-full bg-rose-50 border border-rose-200/80 px-3.5 py-1 text-xs font-bold text-scarlet-600">
            <HelpCircle className="h-3.5 w-3.5 text-scarlet-500" />
            <span>FAQ</span>
          </div>

          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink">
            Có thể bạn <span className="text-scarlet-500">đang thắc mắc</span>
          </h2>

          <p className="text-base sm:text-lg text-muted-foreground font-medium">
            Từ product link, creative hiện có đến cách ReCut đưa ra đề xuất, tạo biến thể và học từ kết quả test.
          </p>

          <div className="flex items-center justify-center gap-2 pt-1 text-xs font-semibold text-muted-foreground">
            <span>Không thấy câu trả lời bạn cần?</span>
            <a
              href="#how-it-works"
              className="inline-flex items-center gap-1 font-bold text-scarlet-600 hover:text-scarlet-700 transition-colors"
            >
              <span>Xem cách ReCut hoạt động</span>
              <ArrowRight className="h-3 w-3" />
            </a>
          </div>
        </div>

        {/* Minimalist Line-Separated FAQ List Layout (Matching Reference Screenshot) */}
        <div className="max-w-3xl mx-auto divide-y divide-border/80 border-t border-b border-border/80">
          {faqs.map((item) => {
            const isOpen = openId === item.id;

            return (
              <div key={item.id} className="group">
                <button
                  type="button"
                  id={`faq-trigger-${item.id}`}
                  aria-expanded={isOpen}
                  aria-controls={`faq-answer-${item.id}`}
                  onClick={() => toggleFaq(item.id)}
                  className="flex w-full items-center justify-between gap-4 py-5 sm:py-6 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-scarlet-500/40 rounded-lg"
                >
                  <span
                    className={cn(
                      'text-base sm:text-lg font-medium sm:font-semibold tracking-tight transition-colors leading-snug',
                      isOpen ? 'text-scarlet-600' : 'text-ink group-hover:text-scarlet-600'
                    )}
                  >
                    {item.question}
                  </span>

                  <ChevronDown
                    className={cn(
                      'h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-muted-foreground transition-transform duration-200 ease-out',
                      isOpen ? 'rotate-180 text-scarlet-600' : 'group-hover:text-ink'
                    )}
                  />
                </button>

                <div
                  id={`faq-answer-${item.id}`}
                  role="region"
                  aria-labelledby={`faq-trigger-${item.id}`}
                  className={cn(
                    'grid transition-all duration-200 ease-in-out',
                    isOpen ? 'grid-rows-[1fr] opacity-100 pb-5 sm:pb-6' : 'grid-rows-[0fr] opacity-0'
                  )}
                >
                  <div className="overflow-hidden">
                    <p className="text-sm sm:text-[15px] leading-relaxed text-muted-foreground/90 font-normal pr-6 sm:pr-10">
                      {item.answer}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
