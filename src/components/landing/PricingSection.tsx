import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, CheckCircle2, Coins, TrendingUp, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface PricingPlan {
  id: string;
  name: string;
  description: string;
  monthlyPrice: string;
  yearlyPrice: string;
  recommended: boolean;
  badge?: string;
  features: string[];
  ctaText: string;
  ctaVariant: 'outline' | 'filled';
}

const plans: PricingPlan[] = [
  {
    id: 'starter',
    name: 'Starter',
    description: 'Cho cá nhân và team nhỏ khám phá ReCut.',
    monthlyPrice: '399.000đ',
    yearlyPrice: '319.000đ',
    recommended: false,
    features: [
      'Generation Mode',
      'Optimizer Mode',
      '20 Creative Credits / tháng',
      '10 active projects',
      '1 user',
      'Pattern Memory cơ bản',
      'Basic Test setup',
    ],
    ctaText: 'Bắt đầu với Starter',
    ctaVariant: 'outline',
  },
  {
    id: 'growth',
    name: 'Growth',
    badge: 'Phổ biến nhất',
    description: 'Cho marketer Beauty tạo, tối ưu và test creative liên tục.',
    monthlyPrice: '999.000đ',
    yearlyPrice: '799.000đ',
    recommended: true,
    features: [
      'Generation + Optimizer',
      '60 Creative Credits / tháng',
      '50 active projects',
      '3 users',
      'Full Pattern Memory',
      'Controlled A/B/C variants',
      'Full Test workflow',
      'Brand presets',
      'Priority processing',
    ],
    ctaText: 'Chọn Growth',
    ctaVariant: 'filled',
  },
  {
    id: 'scale',
    name: 'Scale',
    description: 'Cho brand/team có nhiều sản phẩm và creative volume cao.',
    monthlyPrice: '2.490.000đ',
    yearlyPrice: '1.990.000đ',
    recommended: false,
    features: [
      '180 Creative Credits / tháng',
      '200 active projects',
      '10 users',
      'Shared Pattern Memory',
      'Batch variant generation',
      'Bulk export',
      'Priority support',
    ],
    ctaText: 'Chọn Scale',
    ctaVariant: 'outline',
  },
];

export function PricingSection() {
  const navigate = useNavigate();
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');

  return (
    <section id="pricing" className="py-16 md:py-24 border-t border-border/70 bg-canvas scroll-mt-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto space-y-3 mb-10">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200/80 px-3.5 py-1 text-xs font-bold text-scarlet-600">
            <Sparkles className="h-3.5 w-3.5 text-scarlet-500" />
            <span>Pricing</span>
          </div>

          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink">
            Chọn gói phù hợp với <span className="text-scarlet-500">tốc độ sáng tạo của bạn</span>
          </h2>

          <p className="text-sm sm:text-base text-muted-foreground font-medium max-w-2xl mx-auto leading-relaxed">
            Tất cả gói đều có Generation và Optimizer. Khác biệt nằm ở volume, collaboration và mức độ tích lũy intelligence.
          </p>

          {/* Billing Switch (Toggle) */}
          <div className="flex justify-center pt-4">
            <div className="inline-flex items-center rounded-xl bg-surface-alt/80 p-1 border border-border/80 text-xs sm:text-sm font-semibold">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={cn(
                  'rounded-lg px-5 py-2 transition-all cursor-pointer',
                  billingCycle === 'monthly'
                    ? 'bg-surface text-ink shadow-xs font-bold'
                    : 'text-muted-foreground hover:text-ink'
                )}
              >
                Hàng tháng
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('yearly')}
                className={cn(
                  'rounded-lg px-5 py-2 transition-all cursor-pointer',
                  billingCycle === 'yearly'
                    ? 'bg-surface text-ink shadow-xs font-bold'
                    : 'text-muted-foreground hover:text-ink'
                )}
              >
                Hàng năm · Tiết kiệm 20%
              </button>
            </div>
          </div>
        </div>

        {/* Pricing Cards Grid (3 Columns on Desktop) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-6xl mx-auto items-stretch pt-6">
          {plans.map((plan) => {
            const price = billingCycle === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice;

            return (
              <div
                key={plan.id}
                className={cn(
                  'rounded-3xl bg-surface p-6 sm:p-7 flex flex-col justify-between relative transition-all duration-200',
                  plan.recommended
                    ? 'border-2 border-scarlet-500 shadow-xl shadow-scarlet-500/10'
                    : 'border border-border/80 shadow-xs hover:border-border'
                )}
              >
                {/* Growth Recommended Badge */}
                {plan.recommended && plan.badge && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-scarlet-500 text-white px-3.5 py-1 text-xs font-bold shadow-sm whitespace-nowrap">
                      <Sparkles className="h-3 w-3 fill-white" />
                      <span>{plan.badge}</span>
                    </span>
                  </div>
                )}

                <div>
                  {/* Plan Name & Description */}
                  <h3 className="text-xl font-bold text-ink tracking-tight">{plan.name}</h3>
                  <p className="text-xs text-muted-foreground mt-1.5 min-h-[34px] leading-relaxed">
                    {plan.description}
                  </p>

                  {/* Price */}
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="text-2xl sm:text-3xl font-extrabold text-scarlet-600 tracking-tight">
                      {price}
                    </span>
                    <span className="text-xs text-muted-foreground font-medium">/ tháng</span>
                  </div>

                  {billingCycle === 'yearly' && (
                    <span className="text-[11px] text-teal-600 font-semibold block mt-0.5">
                      Thanh toán theo năm (tiết kiệm 20%)
                    </span>
                  )}

                  {/* Divider */}
                  <div className="border-b border-border/60 my-5" />

                  {/* Features list */}
                  <ul className="space-y-3 mb-8">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-center gap-2.5 text-xs font-medium text-ink/85">
                        <CheckCircle2 className="h-4 w-4 text-teal-600 shrink-0" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* CTA Button */}
                <div className="pt-2 mt-auto">
                  {plan.ctaVariant === 'filled' ? (
                    <Button
                      onClick={() => navigate('/app')}
                      className="w-full h-11 rounded-xl bg-scarlet-500 text-white hover:bg-scarlet-600 text-xs font-bold shadow-md shadow-scarlet-500/20 active:scale-95 transition-all"
                    >
                      {plan.ctaText}
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      onClick={() => navigate('/app')}
                      className="w-full h-11 rounded-xl border border-scarlet-500 bg-surface text-scarlet-600 hover:bg-rose-50/60 hover:text-scarlet-700 text-xs font-bold shadow-xs active:scale-95 transition-all"
                    >
                      {plan.ctaText}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Compact Supporting Information Row (Below Cards) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto pt-10 mt-12 border-t border-border/70">
          {/* Item 1: Creative Credits */}
          <div className="flex items-start gap-3">
            <Coins className="h-5 w-5 text-scarlet-500 shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground font-medium leading-relaxed">
              Creative Credits được dùng cho các tác vụ tạo hoặc remake media bằng AI.
            </p>
          </div>

          {/* Item 2: Extra Volume */}
          <div className="flex items-start gap-3 md:border-l md:border-border/60 md:pl-6">
            <TrendingUp className="h-5 w-5 text-scarlet-500 shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground font-medium leading-relaxed">
              Cần thêm volume? Có thể mua thêm Creative Credits bất cứ lúc nào.
            </p>
          </div>

          {/* Item 3: Controlled Experiment */}
          <div className="flex items-start gap-3 md:border-l md:border-border/60 md:pl-6">
            <ShieldCheck className="h-5 w-5 text-scarlet-500 shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground font-medium leading-relaxed">
              Không cam kết uplift nếu chưa có controlled experiment.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
