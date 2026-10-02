import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Sparkles,
  Clock,
  Tag,
  Globe,
  Smartphone,
  Target,
  Check,
  CheckCircle2,
  Info,
  ArrowLeft,
  ArrowRight,
  Plus,
  Play,
  Pause,
  LayoutGrid,
  Mic,
  Video,
  Volume2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  demoScripts,
  demoContentAngles,
  type DemoScript,
} from '@/data/demoGeneration';
import { useReCutStore } from '@/store/useReCutStore';

const ROLE_THEMES: Record<string, {
  badge: string;
  node: string;
  ring: string;
  label: string;
  barColor: string;
}> = {
  HOOK: {
    badge: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
    node: 'bg-rose-500',
    ring: 'ring-rose-500/20',
    label: 'HOOK (0s – 3s)',
    barColor: 'bg-rose-500',
  },
  REVEAL: {
    badge: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/25',
    node: 'bg-indigo-500',
    ring: 'ring-indigo-500/20',
    label: 'REVEAL (3s – 6s)',
    barColor: 'bg-indigo-500',
  },
  DEMO: {
    badge: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
    node: 'bg-amber-500',
    ring: 'ring-amber-500/20',
    label: 'DEMO (6s – 11s)',
    barColor: 'bg-amber-500',
  },
  CTA: {
    badge: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    node: 'bg-emerald-500',
    ring: 'ring-emerald-500/20',
    label: 'CTA (11s – 15s)',
    barColor: 'bg-emerald-500',
  },
};

export function ScriptPage() {
  const navigate = useNavigate();
  const { projectId = 'demo' } = useParams();
  const isDemo = !projectId || projectId === 'demo';

  const setProjectMode = useReCutStore((state) => state.setProjectMode);
  const setCurrentStep = useReCutStore((state) => state.setCurrentStep);
  const creativeSettings = useReCutStore((state) => state.creativeSettings);
  const selectedContentAngle = useReCutStore((state) => state.selectedContentAngle);
  const selectedScriptId = useReCutStore((state) => state.selectedScriptId);
  const setSelectedScriptId = useReCutStore((state) => state.setSelectedScriptId);
  const setApprovedScript = useReCutStore((state) => state.setApprovedScript);

  // Set mode to generation & step 4
  useEffect(() => {
    setProjectMode('Generation');
    setCurrentStep(4);
  }, [setProjectMode, setCurrentStep]);

  // Scripts state
  const [scripts, setScripts] = useState<DemoScript[]>(demoScripts);
  const [activeScriptId, setActiveScriptId] = useState<string>(selectedScriptId || 'script-1');

  // Canonical recommended script vs alternatives
  const recommendedScript = scripts.find((s) => s.isAiRecommended) || scripts[0];
  const alternativeScripts = scripts.filter((s) => s.id !== recommendedScript.id);

  // Selected script object
  const selectedScript = scripts.find((s) => s.id === activeScriptId) || scripts[0];

  // Active angle info for context strip
  const activeAngle = demoContentAngles.find((a) => a.id === selectedContentAngle) || demoContentAngles[0];

  // Modals & interactive features
  const [isStoryboardOpen, setIsStoryboardOpen] = useState(false);
  const [isCreateScriptOpen, setIsCreateScriptOpen] = useState(false);
  const [newScriptTitle, setNewScriptTitle] = useState('');
  const [newScriptHookPrompt, setNewScriptHookPrompt] = useState('');

  // Audio preview simulation state
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSeconds, setPlaybackSeconds] = useState(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Handle audio play/pause simulation
  const handleTogglePlay = () => {
    if (isPlaying) {
      if (timerRef.current) clearInterval(timerRef.current);
      setIsPlaying(false);
    } else {
      setIsPlaying(true);
      timerRef.current = setInterval(() => {
        setPlaybackSeconds((prev) => {
          if (prev >= selectedScript.durationSeconds) {
            if (timerRef.current) clearInterval(timerRef.current);
            setIsPlaying(false);
            return 0;
          }
          return prev + 1;
        });
      }, 1000);
    }
  };

  // Reset audio when active script changes
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    setIsPlaying(false);
    setPlaybackSeconds(0);
  }, [activeScriptId]);

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const handleSelectScript = (id: string) => {
    setActiveScriptId(id);
    setSelectedScriptId(id);
    toast.success(`Đã chuyển sang kịch bản: ${scripts.find((s) => s.id === id)?.title}`);
  };

  const handleCreateNewScript = () => {
    if (!newScriptTitle.trim()) {
      toast.error('Vui lòng nhập tên kịch bản');
      return;
    }

    const newId = `script-${scripts.length + 1}`;
    const newNumber = String(scripts.length + 1).padStart(2, '0');
    const created: DemoScript = {
      id: newId,
      number: newNumber,
      title: newScriptTitle.trim(),
      duration: '15 giây',
      durationSeconds: 15,
      hookType: 'Custom Hook',
      summary: newScriptHookPrompt.trim() || 'Kịch bản biến thể mới tạo dựa trên Product DNA.',
      isAiRecommended: false,
      segments: [
        {
          timeRange: '0s – 3s',
          role: 'HOOK',
          text: newScriptHookPrompt.trim() || 'Bật mí giải pháp phục hồi da chuẩn chuyên gia cùng Nuvia.',
          durationSeconds: 3,
          visualPrompt: 'Cận cảnh sản phẩm với hiệu ứng ánh sáng nổi bật.',
        },
        {
          timeRange: '3s – 6s',
          role: 'REVEAL',
          text: 'Nuvia Ceramide Barrier Cream — phục hồi màng ẩm tức thì.',
          durationSeconds: 3,
          visualPrompt: 'Góc quay 3D tuýp kem Nuvia.',
        },
        {
          timeRange: '6s – 11s',
          role: 'DEMO',
          text: 'Chất kem mỏng nhẹ thấm sâu, không gây bết dính và giữ ẩm suốt cả ngày.',
          durationSeconds: 5,
          visualPrompt: 'Creator apply kem mỏng mịn trên da.',
        },
        {
          timeRange: '11s – 15s',
          role: 'CTA',
          text: 'Khám phá ngay để sở hữu làn da khỏe đẹp.',
          durationSeconds: 4,
          visualPrompt: 'Bộ sản phẩm kèm ưu đãi hấp dẫn.',
        },
      ],
      whySuitable: [
        'Được tối ưu theo yêu cầu mới của bạn.',
        'Giữ nguyên các thành phần proof Ceramide cốt lõi.',
        'Đồng bộ với tone và định dạng đã chọn.',
      ],
      sources: ['Custom Prompt', 'Product Analysis', 'Pattern Memory'],
      recutInsight: 'Kịch bản bổ sung giúp đa dạng hóa góc tiếp cận khi bước vào giai đoạn tạo biến thể.',
      timelineStructure: [
        { role: 'HOOK', range: '0–3s', startSec: 0, endSec: 3, color: 'bg-primary', legendColor: 'bg-primary', label: 'Hook (0–3s)', percentage: 20 },
        { role: 'REVEAL', range: '3–6s', startSec: 3, endSec: 6, color: 'bg-surface-hover border border-border-strong', legendColor: 'bg-surface-hover', label: 'Reveal (3–6s)', percentage: 20 },
        { role: 'DEMO', range: '6–11s', startSec: 6, endSec: 11, color: 'bg-surface-interactive border border-border-strong', legendColor: 'bg-surface-interactive', label: 'Demo (6–11s)', percentage: 33.33 },
        { role: 'CTA', range: '11–15s', startSec: 11, endSec: 15, color: 'bg-surface-selected border border-border-selected', legendColor: 'bg-surface-selected', label: 'CTA (11–15s)', percentage: 26.67 },
      ],
    };

    setScripts((prev) => [...prev, created]);
    setActiveScriptId(newId);
    setSelectedScriptId(newId);
    setIsCreateScriptOpen(false);
    setNewScriptTitle('');
    setNewScriptHookPrompt('');
    toast.success('Đã tạo thêm kịch bản mới thành công!');
  };

  const handleApproveAndContinue = () => {
    if (!activeScriptId) {
      toast.error('Vui lòng chọn một kịch bản để tiếp tục');
      return;
    }
    setApprovedScript(activeScriptId, 1);
    toast.success(`Đã duyệt kịch bản: ${selectedScript.title}. Chuyển sang tạo biến thể.`);
    navigate(isDemo ? '/app/projects/demo/variants' : `/app/projects/${projectId}/variants`);
  };

  return (
    <div className="min-h-screen bg-transparent pb-16">
      <div className="mx-auto max-w-[1140px] px-4 pt-4 sm:px-6 lg:px-10">

        {/* ======================================================== */}
        {/* TOP HEADER & INFO BANNER                                 */}
        {/* ======================================================== */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-interactive text-foreground border border-border mt-1">
              <Sparkles className="h-5 w-5 text-muted-foreground" />
            </div>
            <div>
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Bước 4 / 5 · Demo
              </span>
              <h1 className="mt-0.5 text-2xl font-bold text-foreground sm:text-3xl">
                Kịch bản đề xuất
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-muted-foreground max-w-2xl">
                ReCut đã tạo một kịch bản chính và một số lựa chọn thay thế dựa trên góc nội dung bạn đã chọn.
              </p>
            </div>
          </div>

          {/* Top-right Info Card */}
          <div className="flex items-start gap-2.5 rounded-2xl bg-surface border border-border p-3 max-w-xs md:max-w-sm shrink-0">
            <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-interactive text-muted-foreground border border-border mt-0.5">
              <Info className="h-3 w-3" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-foreground">Về kịch bản</h4>
              <p className="text-[11px] text-muted-foreground leading-relaxed mt-0.5">
                ReCut tạo kịch bản dựa trên Product DNA và dữ liệu tham chiếu.
              </p>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* CONTEXT STRIP                                            */}
        {/* ======================================================== */}
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl bg-surface px-3.5 py-2 border border-border text-xs shadow-sm">
          <div className="flex h-4 w-4 items-center justify-center rounded-full bg-surface-interactive text-muted-foreground border border-border font-bold text-[10px]">
            !
          </div>
          <span className="font-semibold text-foreground">Bạn đang tạo video</span>
          <span className="text-border-strong">·</span>
          <span className="text-muted-foreground font-medium">
            {activeAngle?.title || 'Proof-first Demo'} · {creativeSettings.tone} · {creativeSettings.duration} · {creativeSettings.language} · {creativeSettings.format} · {creativeSettings.objective}
          </span>
        </div>

        {/* ======================================================== */}
        {/* MAIN WORKSPACE (Master - Detail layout)                   */}
        {/* ======================================================== */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">

          {/* ======================================================== */}
          {/* LEFT COLUMN: SCRIPT LIST (lg:col-span-4 / ~33%)          */}
          {/* ======================================================== */}
          <div className="lg:col-span-4 space-y-4">

            {/* 1. KỊCH BẢN ĐANG DÙNG (CANONICAL RECOMMENDED) */}
            <div>
              <div className="flex items-center gap-2 pb-1.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Kịch bản đang dùng
                </h2>
              </div>

              <div
                onClick={() => handleSelectScript(recommendedScript.id)}
                className={cn(
                  'relative rounded-2xl border p-4 transition-all cursor-pointer shadow-xs',
                  activeScriptId === recommendedScript.id
                    ? 'border-2 border-primary bg-primary/[0.03] dark:bg-primary/[0.08] ring-1 ring-primary/20 shadow-sm'
                    : 'border-border bg-surface hover:border-border-strong hover:bg-muted/40'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={cn(
                      "flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold shadow-xs transition-colors",
                      activeScriptId === recommendedScript.id
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-raised text-muted-foreground border border-border"
                    )}>
                      {recommendedScript.number}
                    </span>

                    <div className="flex items-center gap-1.5 rounded-full bg-primary/10 border border-primary/20 px-2 py-0.5 text-[10px] font-semibold text-primary">
                      <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse"></span>
                      AI đề xuất
                    </div>
                  </div>

                  {activeScriptId === recommendedScript.id ? (
                    <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm shrink-0">
                      <Check className="h-3 w-3 stroke-[3]" />
                    </div>
                  ) : (
                    <div className="h-5 w-5 rounded-full border-2 border-border shrink-0" />
                  )}
                </div>

                <h3 className="mt-2.5 text-sm font-bold text-foreground">
                  {recommendedScript.title}
                </h3>

                <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground font-medium">
                  <div className="flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-muted-foreground/80" />
                    <span>{recommendedScript.duration}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Tag className="h-3.5 w-3.5 text-muted-foreground/80" />
                    <span>{recommendedScript.hookType}</span>
                  </div>
                </div>

                <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                  {recommendedScript.summary}
                </p>
              </div>
            </div>

            {/* 2. KỊCH BẢN THAY THẾ (OPTIONAL ALTERNATIVES) */}
            <div>
              <div className="flex items-center justify-between pb-1.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Kịch bản thay thế
                </h2>
                <span className="text-[11px] text-muted-foreground font-medium">
                  {alternativeScripts.length} lựa chọn
                </span>
              </div>

              <div className="space-y-2.5">
                {alternativeScripts.map((script) => {
                  const isSelected = script.id === activeScriptId;

                  return (
                    <div
                      key={script.id}
                      onClick={() => handleSelectScript(script.id)}
                      className={cn(
                        'relative rounded-2xl border p-3.5 transition-all cursor-pointer shadow-xs',
                        isSelected
                          ? 'border-2 border-primary bg-primary/[0.03] dark:bg-primary/[0.08] ring-1 ring-primary/20 shadow-sm'
                          : 'border-border bg-surface hover:border-border-strong hover:bg-muted/40'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className={cn(
                            "flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold transition-colors",
                            isSelected
                              ? "bg-primary text-primary-foreground"
                              : "border border-border bg-surface-raised text-muted-foreground"
                          )}>
                            {script.number}
                          </span>
                          <h4 className="text-xs font-bold text-foreground">
                            {script.title}
                          </h4>
                        </div>

                        {isSelected ? (
                          <div className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm shrink-0">
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </div>
                        ) : (
                          <div className="h-4 w-4 rounded-full border-2 border-border shrink-0" />
                        )}
                      </div>

                      <div className="mt-1 flex items-center gap-2.5 text-[11px] text-muted-foreground font-medium pl-7">
                        <span>{script.duration}</span>
                        <span>·</span>
                        <span>{script.hookType}</span>
                      </div>

                      <p className="mt-1.5 text-[11px] text-muted-foreground leading-relaxed pl-7">
                        {script.summary}
                      </p>
                    </div>
                  );
                })}

                {/* Bottom: Tạo thêm kịch bản mới Button */}
                <button
                  type="button"
                  onClick={() => setIsCreateScriptOpen(true)}
                  className="w-full flex items-center gap-2.5 rounded-2xl border border-dashed border-border bg-surface-raised p-3 text-left transition-all hover:bg-surface-hover hover:border-border-strong"
                >
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg border border-border bg-surface text-foreground shadow-xs shrink-0">
                    <Plus className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-foreground">Tạo thêm kịch bản mới</h4>
                    <p className="text-[10px] text-muted-foreground">
                      Tạo kịch bản bổ sung theo ý tưởng của bạn
                    </p>
                  </div>
                </button>
              </div>
            </div>

          </div>

          {/* ======================================================== */}
          {/* RIGHT COLUMN: SELECTED SCRIPT DETAIL (lg:col-span-8 / ~67%)*/}
          {/* ======================================================== */}
          <div className="lg:col-span-8">
            <div className="rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-sm">

              {/* Detail Header Area */}
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-4 border-b border-border">
                <div>
                  {selectedScript.isAiRecommended && (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 border border-primary/20 px-2.5 py-0.5 text-xs font-semibold text-primary mb-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse"></span>
                      Kịch bản AI tối ưu cho Beauty DNA
                    </div>
                  )}
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground font-heading">
                    {selectedScript.title}
                  </h2>

                  {/* Metadata Chips Row */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-foreground">
                      <Clock className="h-3.5 w-3.5 text-primary" />
                      <span>{selectedScript.duration}</span>
                    </div>

                    <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-foreground">
                      <Tag className="h-3.5 w-3.5 text-indigo-500" />
                      <span>{selectedScript.hookType}</span>
                    </div>

                    <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-foreground">
                      <Globe className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{creativeSettings.language}</span>
                    </div>

                    <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-foreground">
                      <Smartphone className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{creativeSettings.format}</span>
                    </div>

                    <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-foreground">
                      <Target className="h-3.5 w-3.5 text-emerald-500" />
                      <span>{creativeSettings.objective}</span>
                    </div>
                  </div>
                </div>

                {/* Top-Right Action: Storyboard */}
                <Button
                  variant="outline"
                  onClick={() => setIsStoryboardOpen(true)}
                  className="h-9 gap-2 rounded-xl border-border bg-surface px-3.5 text-xs font-semibold text-foreground shadow-xs hover:bg-muted/40 shrink-0"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-muted-foreground" />
                  Xem storyboard chi tiết
                </Button>
              </div>

              {/* Sub-grid: Voice-over Script (Left) & Why / Pacing (Right) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5">

                {/* ---------------------------------------------------- */}
                {/* SUB-COLUMN 1: VOICE-OVER SCRIPT (lg:col-span-7)      */}
                {/* ---------------------------------------------------- */}
                <div className="lg:col-span-7 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          Phân cảnh & Lời thoại
                        </h4>
                        <p className="text-[11px] text-muted-foreground font-medium mt-0.5">
                          Voice-over đồng bộ với visual cue theo từng mốc thời gian
                        </p>
                      </div>
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-muted text-muted-foreground border border-border/50">
                        {selectedScript.segments.length} phân đoạn
                      </span>
                    </div>

                    {/* Voice Timeline Flow */}
                    <div className="relative pl-6 space-y-4 before:absolute before:left-[11px] before:top-3 before:bottom-3 before:w-[2px] before:bg-gradient-to-b before:from-rose-500/50 before:via-indigo-500/50 before:to-emerald-500/50">
                      {selectedScript.segments.map((segment, idx) => {
                        const roleConfig = ROLE_THEMES[segment.role] || {
                          badge: 'bg-muted text-muted-foreground border-border',
                          node: 'bg-primary',
                          ring: 'ring-primary/20',
                          label: segment.role,
                          barColor: 'bg-primary',
                        };

                        return (
                          <div key={idx} className="relative group">
                            {/* Marker Node on Connected Track */}
                            <div className={cn(
                              "absolute -left-6 top-2 h-3.5 w-3.5 rounded-full border-2 border-surface shadow-xs transition-transform group-hover:scale-110",
                              roleConfig.node,
                              roleConfig.ring
                            )} />

                            {/* Scene Content Card */}
                            <div className="rounded-xl border border-border/70 bg-card p-3.5 transition-all shadow-xs hover:border-border-strong space-y-3">
                              {/* Header: Role badge + Time badge */}
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className={cn(
                                    "px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-md border",
                                    roleConfig.badge
                                  )}>
                                    {roleConfig.label}
                                  </span>
                                  <span className="font-mono text-xs font-bold text-foreground">
                                    {segment.timeRange}
                                  </span>
                                </div>

                                <span className="font-mono text-[10px] font-medium text-muted-foreground bg-muted/60 px-2 py-0.5 rounded border border-border/40">
                                  {segment.durationSeconds}s
                                </span>
                              </div>

                              {/* Voice-over spoken text */}
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                  <Mic className="h-3 w-3 text-primary" />
                                  <span>Voice-over (Lời đọc)</span>
                                </div>
                                <p className="text-xs sm:text-sm font-semibold text-foreground leading-relaxed italic border-l-2 border-primary/60 pl-3 py-0.5">
                                  “{segment.text}”
                                </p>
                              </div>

                              {/* Visual prompt / Camera direction */}
                              {segment.visualPrompt && (
                                <div className="space-y-1 pt-1.5 border-t border-border/40">
                                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                    <Video className="h-3 w-3 text-indigo-500" />
                                    <span>Visual Cue (Góc quay & Prompt hình ảnh)</span>
                                  </div>
                                  <p className="text-[11px] text-muted-foreground leading-relaxed bg-muted/30 p-2.5 rounded-lg border border-border/40 font-normal">
                                    {segment.visualPrompt}
                                  </p>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Audio Preview Bar */}
                  <div className="mt-6 flex items-center justify-between rounded-xl bg-surface-raised border border-border p-3.5 shadow-xs">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={handleTogglePlay}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 transition-transform active:scale-95 cursor-pointer shrink-0"
                        title={isPlaying ? 'Tạm dừng' : 'Nghe demo'}
                      >
                        {isPlaying ? (
                          <Pause className="h-4 w-4 fill-current" />
                        ) : (
                          <Play className="h-4 w-4 fill-current ml-0.5" />
                        )}
                      </button>
                      <div>
                        <span className="text-xs font-bold text-foreground block">
                          Nghe thử giọng đọc AI
                        </span>
                        <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                          <Volume2 className="h-3 w-3 text-primary" />
                          Giọng Nữ chuẩn Skincare · Tự nhiên & Truyền cảm
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                        00:{String(playbackSeconds).padStart(2, '0')} / 00:{String(selectedScript.durationSeconds).padStart(2, '0')}
                      </span>

                      {/* Soundwave Bars */}
                      <div className="flex items-center gap-0.5 h-4">
                        <span className={cn("w-1 rounded-full bg-primary transition-all", isPlaying ? "h-3.5 animate-pulse" : "h-2")} />
                        <span className={cn("w-1 rounded-full bg-indigo-500 transition-all", isPlaying ? "h-4 animate-bounce" : "h-3")} />
                        <span className={cn("w-1 rounded-full bg-amber-500 transition-all", isPlaying ? "h-2.5 animate-pulse" : "h-1.5")} />
                        <span className={cn("w-1 rounded-full bg-emerald-500 transition-all", isPlaying ? "h-4.5 animate-bounce" : "h-2")} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* ---------------------------------------------------- */}
                {/* SUB-COLUMN 2: WHY REASONING & PACING (lg:col-span-5) */}
                {/* ---------------------------------------------------- */}
                <div className="lg:col-span-5 space-y-4 lg:pl-2">

                  {/* 1. Vì sao ReCut chọn kịch bản này? */}
                  <div className="rounded-xl border border-border/80 bg-surface-raised/40 p-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      Vì sao ReCut chọn kịch bản này?
                    </h4>
                    <div className="space-y-2.5">
                      {selectedScript.whySuitable.map((reason, idx) => (
                        <div key={idx} className="flex items-start gap-2 text-xs leading-relaxed font-medium">
                          <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5 stroke-[2.5]" />
                          <span className="text-foreground/90">{reason}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 2. Nguồn dữ liệu tham chiếu */}
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
                      Nguồn dữ liệu tham chiếu
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedScript.sources.map((src, idx) => (
                        <span
                          key={idx}
                          className="rounded-lg bg-surface-interactive text-foreground/80 border border-border px-2.5 py-1 text-[11px] font-medium"
                        >
                          {src}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* 3. Cấu trúc kịch bản (Segmented timeline bar) */}
                  <div className="rounded-xl border border-border/80 bg-surface-raised/40 p-4">
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Cấu trúc phân bổ thời lượng
                      </h4>
                      <span className="font-mono text-[11px] text-muted-foreground font-semibold">
                        {selectedScript.duration}
                      </span>
                    </div>

                    {/* Visual Segmented Bar */}
                    <div className="flex h-3 w-full overflow-hidden rounded-md bg-muted gap-0.5">
                      {selectedScript.timelineStructure.map((seg, idx) => {
                        const barColors: Record<string, string> = {
                          HOOK: 'bg-rose-500',
                          REVEAL: 'bg-indigo-500',
                          DEMO: 'bg-amber-500',
                          CTA: 'bg-emerald-500',
                        };
                        const barBg = barColors[seg.role] || seg.color;

                        return (
                          <div
                            key={idx}
                            style={{ width: `${seg.percentage}%` }}
                            className={cn('h-full transition-all', barBg)}
                            title={`${seg.label} (${seg.range})`}
                          />
                        );
                      })}
                    </div>

                    {/* Timeline tick labels */}
                    <div className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground font-medium">
                      <span>0s</span>
                      <span>3s</span>
                      <span>6s</span>
                      <span>11s</span>
                      <span>{selectedScript.durationSeconds}s</span>
                    </div>

                    {/* Color Legend */}
                    <div className="mt-3 grid grid-cols-2 gap-y-1.5 gap-x-2 text-[11px] font-medium text-muted-foreground">
                      {selectedScript.timelineStructure.map((seg, idx) => {
                        const legendDots: Record<string, string> = {
                          HOOK: 'bg-rose-500',
                          REVEAL: 'bg-indigo-500',
                          DEMO: 'bg-amber-500',
                          CTA: 'bg-emerald-500',
                        };
                        const dotBg = legendDots[seg.role] || seg.legendColor;

                        return (
                          <div key={idx} className="flex items-center gap-1.5">
                            <span className={cn('h-2 w-2 rounded-full shrink-0', dotBg)} />
                            <span className="text-foreground/80 font-medium">{seg.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* 4. Gợi ý từ ReCut */}
                  <div className="rounded-xl bg-gradient-to-br from-primary/[0.05] via-primary/[0.02] to-transparent border border-primary/20 p-3.5 shadow-xs">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
                      <Sparkles className="h-4 w-4 text-primary shrink-0" />
                      <span>Gợi ý chiến lược từ ReCut AI</span>
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed font-medium">
                      {selectedScript.recutInsight}
                    </p>
                  </div>

                </div>

              </div>

            </div>
          </div>

        </div>

        {/* ======================================================== */}
        {/* BOTTOM WORKFLOW ACTIONS / FOOTER                         */}
        {/* ======================================================== */}
        <div className="mt-6 flex items-center justify-between">
          <Button
            variant="outline"
            onClick={() => navigate(isDemo ? '/app/projects/demo/angles' : `/app/projects/${projectId}/angles`)}
            className="h-10 gap-2 rounded-xl border-border bg-surface px-5 text-xs font-semibold text-foreground shadow-sm hover:bg-surface-hover"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại
          </Button>

          <div className="flex items-center gap-3 text-xs text-muted-foreground font-medium">
            <div className="flex items-center gap-1.5 text-emerald-500">
              <CheckCircle2 className="h-4 w-4" />
              <span>Đã lưu 1 phút trước</span>
            </div>
            <span className="hidden sm:inline text-border">|</span>
            <div className="hidden sm:flex items-center gap-1 text-muted-foreground">
              <span>Tự động lưu</span>
              <Info className="h-3.5 w-3.5" />
            </div>
          </div>

          <Button
            onClick={handleApproveAndContinue}
            className="h-10 gap-2 rounded-xl bg-primary hover:bg-primary/90 px-6 text-xs font-bold text-primary-foreground shadow-md shadow-primary/20 transition-all active:scale-95 cursor-pointer"
          >
            Duyệt kịch bản & tạo biến thể
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>

      </div>

      {/* ======================================================== */}
      {/* MODAL 1: STORYBOARD CHI TIẾT                             */}
      {/* ======================================================== */}
      <Dialog open={isStoryboardOpen} onOpenChange={setIsStoryboardOpen}>
        <DialogContent className="sm:max-w-3xl bg-surface border-border rounded-2xl p-6 max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center justify-between">
              <div>
                <DialogTitle className="text-lg font-bold text-foreground">
                  Storyboard chi tiết · {selectedScript.title}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-1">
                  Mô phỏng phân cảnh hình ảnh, prompt visual và lời thoại voice-over theo dòng thời gian {selectedScript.duration}.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="mt-4 space-y-4">
            {selectedScript.segments.map((seg, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 md:grid-cols-12 gap-4 rounded-xl border border-border bg-surface-raised p-4"
              >
                <div className="md:col-span-4 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-surface-interactive border border-border text-foreground px-2 py-0.5 text-[10px] font-bold">
                      Scene {idx + 1}
                    </span>
                    <span className="text-xs font-bold text-foreground">
                      {seg.role} ({seg.timeRange})
                    </span>
                  </div>
                  <div className="relative h-24 w-full overflow-hidden rounded-lg bg-surface border border-border">
                    <img
                      src={
                        idx === 0
                          ? '/mock-media/generation/nuvia-cream.jpg'
                          : idx === 1
                            ? '/mock-media/projects/nuvia-cream-creator.jpg'
                            : idx === 2
                              ? '/mock/mock-15.jpg'
                              : '/mock/mock-22.jpg'
                      }
                      alt={seg.role}
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {seg.durationSeconds}s
                    </div>
                  </div>
                </div>

                <div className="md:col-span-8 space-y-2.5">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Lời thoại Voice-over:
                    </span>
                    <p className="text-xs font-semibold text-foreground mt-0.5 bg-surface p-2.5 rounded-lg border border-border">
                      “{seg.text}”
                    </p>
                  </div>

                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Visual Direction & Prompt:
                    </span>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {seg.visualPrompt}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <DialogFooter className="mt-4 gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setIsStoryboardOpen(false)}
              className="rounded-xl text-xs font-semibold"
            >
              Đóng
            </Button>
            <Button
              onClick={() => {
                setIsStoryboardOpen(false);
                toast.success('Đã lưu cấu trúc storyboard');
              }}
              className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-xs font-bold shadow-md shadow-primary/20 cursor-pointer"
            >
              Áp dụng storyboard này
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 2: TẠO THÊM KỊCH BẢN MỚI                           */}
      {/* ======================================================== */}
      <Dialog open={isCreateScriptOpen} onOpenChange={setIsCreateScriptOpen}>
        <DialogContent className="sm:max-w-md bg-surface border-border rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">
              Tạo thêm kịch bản mới
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              Nhập ý tưởng hoặc định hướng hook mới để ReCut sinh thêm kịch bản thay thế.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <label className="text-xs font-bold text-foreground">Tên kịch bản</label>
              <Input
                placeholder="Ví dụ: UGC Testimonial Hook, Pain-first Hook..."
                value={newScriptTitle}
                onChange={(e) => setNewScriptTitle(e.target.value)}
                className="mt-1.5 rounded-xl text-xs"
                autoFocus
              />
            </div>

            <div>
              <label className="text-xs font-bold text-foreground">Gợi ý mở đầu / Hook mong muốn</label>
              <Textarea
                placeholder="Ví dụ: Mở đầu bằng câu hỏi da khô rát, so sánh 2 nửa mặt trước và sau thoa kem..."
                value={newScriptHookPrompt}
                onChange={(e) => setNewScriptHookPrompt(e.target.value)}
                className="mt-1.5 rounded-xl text-xs min-h-[80px]"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setIsCreateScriptOpen(false)}
              className="rounded-xl text-xs font-semibold"
            >
              Hủy
            </Button>
            <Button
              onClick={handleCreateNewScript}
              className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-xs font-bold shadow-md shadow-primary/20 cursor-pointer"
            >
              Sinh kịch bản
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
