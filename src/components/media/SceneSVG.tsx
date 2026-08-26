import { memo } from 'react';

interface SceneSVGProps {
  type: 'hook' | 'problem' | 'reveal' | 'demo' | 'proof' | 'cta';
  variant?: 'control' | 'A' | 'B' | 'C';
  className?: string;
}

const sceneConfig: Record<
  SceneSVGProps['type'],
  { bg: string; accent: string; label: string; sublabel: string; icon: string }
> = {
  hook: { bg: '#1a1414', accent: '#F21B22', label: 'Móc câu', sublabel: '0–3s', icon: 'hook' },
  problem: { bg: '#1a1614', accent: '#D97706', label: 'Vấn đề', sublabel: '3–7s', icon: 'problem' },
  reveal: { bg: '#141a18', accent: '#12A594', label: 'Giới thiệu', sublabel: '7–13s', icon: 'reveal' },
  demo: { bg: '#16181a', accent: '#9B4D86', label: 'Demo', sublabel: '13–21s', icon: 'demo' },
  proof: { bg: '#181a14', accent: '#087F72', label: 'Bằng chứng', sublabel: '21–29s', icon: 'proof' },
  cta: { bg: '#1a1414', accent: '#F21B22', label: 'CTA', sublabel: '29–33s', icon: 'cta' },
};

function SceneSVGBase({ type, variant = 'control', className }: SceneSVGProps) {
  const cfg = sceneConfig[type];

  return (
    <svg
      viewBox="0 0 270 480"
      className={className}
      preserveAspectRatio="xMidYMid slice"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={`bg-${type}-${variant}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={cfg.bg} />
          <stop offset="100%" stopColor="#0D0B0B" />
        </linearGradient>
        <radialGradient id={`glow-${type}-${variant}`} cx="50%" cy="35%" r="50%">
          <stop offset="0%" stopColor={cfg.accent} stopOpacity="0.15" />
          <stop offset="100%" stopColor={cfg.accent} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Background */}
      <rect width="270" height="480" fill={`url(#bg-${type}-${variant})`} />
      <rect width="270" height="480" fill={`url(#glow-${type}-${variant})`} />

      {/* Scene-specific artwork */}
      {renderSceneArt(type, variant, cfg.accent)}

      {/* Top label bar */}
      <rect x="0" y="0" width="270" height="32" fill="rgba(0,0,0,0.4)" />
      <text x="12" y="21" fill="white" fontSize="13" fontWeight="600" fontFamily="Inter, sans-serif">
        {cfg.label}
      </text>
      <text x="258" y="21" fill="rgba(255,255,255,0.6)" fontSize="11" textAnchor="end" fontFamily="Inter, sans-serif">
        {cfg.sublabel}
      </text>

      {/* Variant badge */}
      {variant !== 'control' && (
        <g>
          <rect x="218" y="440" width="44" height="28" rx="6" fill={cfg.accent} />
          <text x="240" y="458" fill="white" fontSize="13" fontWeight="700" textAnchor="middle" fontFamily="Inter, sans-serif">
            {variant}
          </text>
        </g>
      )}
      {variant === 'control' && (
        <text x="12" y="462" fill="rgba(255,255,255,0.4)" fontSize="10" fontFamily="Inter, sans-serif">
          Bản gốc
        </text>
      )}
    </svg>
  );
}

function renderSceneArt(type: SceneSVGProps['type'], variant: string, accent: string) {
  switch (type) {
    case 'hook':
      return (
        <g>
          {/* Product bottle silhouette */}
          <ellipse cx="135" cy="180" rx="50" ry="80" fill={accent} opacity="0.12" />
          <rect x="115" y="120" width="40" height="120" rx="8" fill="rgba(255,255,255,0.08)" stroke={accent} strokeWidth="1.5" />
          <rect x="125" y="108" width="20" height="16" rx="3" fill={accent} opacity="0.6" />
          <text x="135" y="200" fill="white" fontSize="11" fontWeight="700" textAnchor="middle" fontFamily="Inter, sans-serif">LUMINA</text>
          <text x="135" y="220" fill="rgba(255,255,255,0.5)" fontSize="8" textAnchor="middle" fontFamily="Inter, sans-serif">Vitamin C</text>
          {/* Hook text */}
          {variant === 'B' || variant === 'A' ? (
            <text x="135" y="320" fill="white" fontSize="18" fontWeight="700" textAnchor="middle" fontFamily="Inter, sans-serif">
              <tspan x="135" dy="0">Da sáng khỏe</tspan>
              <tspan x="135" dy="24" fill={accent}>sau 7 ngày</tspan>
            </text>
          ) : variant === 'C' ? (
            <text x="135" y="320" fill="white" fontSize="14" fontWeight="600" textAnchor="middle" fontFamily="Inter, sans-serif">
              <tspan x="135" dy="0">"Mình đã thử</tspan>
              <tspan x="135" dy="20">và thấy hiệu quả..."</tspan>
            </text>
          ) : (
            <text x="135" y="320" fill="rgba(255,255,255,0.7)" fontSize="13" fontWeight="500" textAnchor="middle" fontFamily="Inter, sans-serif">
              <tspan x="135" dy="0">Da sáng khỏe</tspan>
              <tspan x="135" dy="20">sau 7 ngày</tspan>
            </text>
          )}
        </g>
      );
    case 'problem':
      return (
        <g>
          {/* Dull skin representation */}
          <circle cx="135" cy="180" r="60" fill="rgba(255,255,255,0.06)" />
          <circle cx="135" cy="180" r="60" fill="none" stroke={accent} strokeWidth="1" opacity="0.4" />
          <text x="135" y="170" fill={accent} fontSize="22" textAnchor="middle" fontFamily="Inter, sans-serif">!</text>
          <text x="135" y="200" fill="rgba(255,255,255,0.6)" fontSize="10" textAnchor="middle" fontFamily="Inter, sans-serif">Da xỉn màu</text>
          <text x="135" y="290" fill="rgba(255,255,255,0.5)" fontSize="11" textAnchor="middle" fontFamily="Inter, sans-serif">
            <tspan x="135" dy="0">Nám, tàn nhang</tspan>
            <tspan x="135" dy="18">thiếu sức sống</tspan>
          </text>
        </g>
      );
    case 'reveal':
      return (
        <g>
          {/* Serum dropper */}
          <rect x="125" y="100" width="20" height="60" rx="4" fill={accent} opacity="0.5" />
          <circle cx="135" cy="175" r="12" fill={accent} opacity="0.3" />
          <circle cx="135" cy="175" r="8" fill={accent} opacity="0.5" />
          {/* Product bottle */}
          <rect x="105" y="200" width="60" height="140" rx="10" fill="rgba(255,255,255,0.1)" stroke={accent} strokeWidth="1.5" />
          <text x="135" y="260" fill="white" fontSize="12" fontWeight="700" textAnchor="middle" fontFamily="Inter, sans-serif">LUMINA</text>
          <text x="135" y="280" fill="rgba(255,255,255,0.5)" fontSize="9" textAnchor="middle" fontFamily="Inter, sans-serif">Brightening</text>
          <text x="135" y="295" fill="rgba(255,255,255,0.5)" fontSize="9" textAnchor="middle" fontFamily="Inter, sans-serif">Serum</text>
          {/* Citrus elements */}
          <circle cx="80" cy="220" r="18" fill={accent} opacity="0.2" />
          <circle cx="190" cy="240" r="14" fill={accent} opacity="0.15" />
        </g>
      );
    case 'demo':
      return (
        <g>
          {/* Application demo */}
          <rect x="60" y="120" width="150" height="200" rx="12" fill="rgba(255,255,255,0.06)" stroke={accent} strokeWidth="1" opacity="0.5" />
          {/* Hand/skin area */}
          <ellipse cx="135" cy="200" rx="55" ry="40" fill="rgba(255,255,255,0.08)" />
          {/* Serum drops */}
          <ellipse cx="120" cy="160" rx="4" ry="8" fill={accent} opacity="0.6" />
          <ellipse cx="140" cy="155" rx="4" ry="8" fill={accent} opacity="0.5" />
          <ellipse cx="155" cy="165" rx="4" ry="8" fill={accent} opacity="0.4" />
          <text x="135" y="260" fill="rgba(255,255,255,0.6)" fontSize="10" textAnchor="middle" fontFamily="Inter, sans-serif">Thoa đều lên da</text>
          <text x="135" y="280" fill="rgba(255,255,255,0.4)" fontSize="9" textAnchor="middle" fontFamily="Inter, sans-serif">2 giọt / buổi sáng</text>
        </g>
      );
    case 'proof':
      return (
        <g>
          {/* Before/After comparison */}
          <rect x="30" y="120" width="100" height="160" rx="8" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.1)" />
          <text x="80" y="145" fill="rgba(255,255,255,0.4)" fontSize="10" textAnchor="middle" fontFamily="Inter, sans-serif">Trước</text>
          <circle cx="80" cy="200" r="30" fill="rgba(255,255,255,0.06)" />
          <rect x="30" y="120" width="100" height="160" rx="8" fill="none" stroke={accent} strokeWidth="1" opacity="0.3" />

          <rect x="140" y="120" width="100" height="160" rx="8" fill={accent} opacity="0.08" stroke={accent} strokeWidth="1" />
          <text x="190" y="145" fill={accent} fontSize="10" textAnchor="middle" fontWeight="600" fontFamily="Inter, sans-serif">Sau 7 ngày</text>
          <circle cx="190" cy="200" r="30" fill={accent} opacity="0.15" />

          <text x="135" y="320" fill="white" fontSize="13" fontWeight="600" textAnchor="middle" fontFamily="Inter, sans-serif">Kết quả sau 7 ngày</text>
          <text x="135" y="340" fill="rgba(255,255,255,0.4)" fontSize="10" textAnchor="middle" fontFamily="Inter, sans-serif">Da sáng hơn rõ rệt</text>
        </g>
      );
    case 'cta':
      return (
        <g>
          {/* CTA button */}
          <rect x="45" y="180" width="180" height="56" rx="12" fill={accent} />
          <text x="135" y="214" fill="white" fontSize="16" fontWeight="700" textAnchor="middle" fontFamily="Inter, sans-serif">MUA NGAY</text>
          <text x="135" y="270" fill="rgba(255,255,255,0.5)" fontSize="11" textAnchor="middle" fontFamily="Inter, sans-serif">Giảm 30% hôm nay</text>
          <text x="135" y="290" fill="rgba(255,255,255,0.3)" fontSize="9" textAnchor="middle" fontFamily="Inter, sans-serif">Dùng mã: LUMINA30</text>
        </g>
      );
  }
}

export const SceneSVG = memo(SceneSVGBase);
