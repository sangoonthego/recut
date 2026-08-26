import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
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
  Film,
  Layers,
  FileText,
  Volume2,
  X,
  ChevronRight,
  CheckCheck,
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
  type ScriptSegment,
} from '@/data/demoGeneration';
import { useReCutStore } from '@/store/useReCutStore';

export function ScriptPage() {
  const navigate = useNavigate();
  const setProjectMode = useReCutStore((state) => state.setProjectMode);
  const setCurrentStep = useReCutStore((state) => state.setCurrentStep);
  const creativeSettings = useReCutStore((state) => state.creativeSettings);
  const selectedContentAngle = useReCutStore((state) => state.selectedContentAngle);
  const selectedScriptId = useReCutStore((state) => state.selectedScriptId);
  const setSelectedScriptId = useReCutStore((state) => state.setSelectedScriptId);
  const setApprovedScript = useReCutStore((state) => state.setApprovedScript);

  // Set mode to generation & step 5
  useEffect(() => {
    setProjectMode('Generation');
    setCurrentStep(5);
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
        { role: 'HOOK', range: '0–3s', startSec: 0, endSec: 3, color: 'bg-[#FF7A7A]', legendColor: 'bg-[#FF7A7A]', label: 'Hook (0–3s)', percentage: 20 },
        { role: 'REVEAL', range: '3–6s', startSec: 3, endSec: 6, color: 'bg-[#D199FF]', legendColor: 'bg-[#D199FF]', label: 'Reveal (3–6s)', percentage: 20 },
        { role: 'DEMO', range: '6–11s', startSec: 6, endSec: 11, color: 'bg-[#54B8FF]', legendColor: 'bg-[#54B8FF]', label: 'Demo (6–11s)', percentage: 33.33 },
        { role: 'CTA', range: '11–15s', startSec: 11, endSec: 15, color: 'bg-[#5CD6C5]', legendColor: 'bg-[#5CD6C5]', label: 'CTA (11–15s)', percentage: 26.67 },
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
    navigate('/app/projects/demo/variants');
  };

  return (
    <div className="min-h-screen bg-canvas pb-16">
      <div className="mx-auto max-w-[1440px] px-4 pt-4 sm:px-6 lg:px-8">
        
        {/* ======================================================== */}
        {/* TOP HEADER & INFO BANNER                                 */}
        {/* ======================================================== */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-100/70 text-purple-700 mt-1">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-rose-500">
                Bước 5 / 7 · Generation
              </span>
              <h1 className="mt-0.5 text-2xl font-bold text-ink sm:text-3xl">
                Kịch bản đề xuất
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-muted-foreground max-w-2xl">
                ReCut đã tạo một kịch bản chính và một số lựa chọn thay thế dựa trên góc nội dung bạn đã chọn.
              </p>
            </div>
          </div>

          {/* Top-right Purple Info Card */}
          <div className="flex items-start gap-2.5 rounded-2xl bg-purple-50/70 border border-purple-100/90 p-3 max-w-xs md:max-w-sm shrink-0">
            <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-purple-200/80 text-purple-800 mt-0.5">
              <Info className="h-3 w-3" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-purple-900">Về kịch bản</h4>
              <p className="text-[11px] text-purple-800/80 leading-relaxed mt-0.5">
                ReCut tạo kịch bản dựa trên Product DNA và dữ liệu tham chiếu.
              </p>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* CONTEXT STRIP                                            */}
        {/* ======================================================== */}
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl bg-purple-50/40 px-3.5 py-2 border border-purple-100/90 text-xs shadow-sm">
          <div className="flex h-4 w-4 items-center justify-center rounded-full bg-purple-200 text-purple-900 font-bold text-[10px]">
            !
          </div>
          <span className="font-bold text-purple-900">Bạn đang tạo video</span>
          <span className="text-purple-300">·</span>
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
                <h2 className="text-xs font-bold uppercase tracking-wider text-ink/70">
                  Kịch bản đang dùng
                </h2>
              </div>

              <div
                onClick={() => handleSelectScript(recommendedScript.id)}
                className={cn(
                  'relative rounded-2xl border p-4 transition-all cursor-pointer shadow-sm',
                  activeScriptId === recommendedScript.id
                    ? 'border-2 border-scarlet-500 bg-scarlet-50/20 shadow-md ring-2 ring-scarlet-500/10'
                    : 'border-border bg-surface hover:border-border/80 hover:bg-surface-alt/40'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={cn(
                      "flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold shadow-sm",
                      activeScriptId === recommendedScript.id ? "bg-scarlet-500 text-white" : "bg-surface-alt text-muted-foreground border border-border"
                    )}>
                      {recommendedScript.number}
                    </span>

                    <div className="flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200/80 px-2 py-0.5 text-[10px] font-bold text-scarlet-600">
                      <span className="h-1.5 w-1.5 rounded-full bg-scarlet-500"></span>
                      AI đề xuất
                    </div>
                  </div>

                  {activeScriptId === recommendedScript.id ? (
                    <div className="flex h-5 w-5 items-center justify-center rounded-full bg-scarlet-500 text-white shadow-sm shrink-0">
                      <Check className="h-3 w-3 stroke-[3]" />
                    </div>
                  ) : (
                    <div className="h-5 w-5 rounded-full border-2 border-border shrink-0" />
                  )}
                </div>

                <h3 className="mt-2.5 text-sm font-bold text-ink">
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
                <span className="text-[11px] text-muted-foreground">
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
                          ? 'border-2 border-scarlet-500 bg-white shadow-sm ring-2 ring-scarlet-500/10'
                          : 'border-border/80 bg-surface/90 hover:border-border hover:bg-surface-alt/50'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className={cn(
                            "flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold",
                            isSelected ? "bg-scarlet-500 text-white" : "border border-border bg-surface-alt text-muted-foreground"
                          )}>
                            {script.number}
                          </span>
                          <h4 className="text-xs font-bold text-ink">
                            {script.title}
                          </h4>
                        </div>

                        {isSelected ? (
                          <div className="flex h-4 w-4 items-center justify-center rounded-full bg-scarlet-500 text-white shadow-sm shrink-0">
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
                  className="w-full flex items-center gap-2.5 rounded-2xl border border-dashed border-border bg-surface-alt/30 p-3 text-left transition-all hover:bg-surface-alt hover:border-border/90"
                >
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg border border-border bg-white text-ink shadow-xs shrink-0">
                    <Plus className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-ink">Tạo thêm kịch bản mới</h4>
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
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-4 border-b border-border/80">
                <div>
                  {selectedScript.isAiRecommended && (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200/80 px-2.5 py-0.5 text-xs font-bold text-scarlet-600 mb-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-scarlet-500 animate-pulse"></span>
                      AI đề xuất
                    </div>
                  )}
                  <h2 className="text-xl sm:text-2xl font-bold text-ink">
                    {selectedScript.title}
                  </h2>

                  {/* Metadata Chips Row */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-alt px-2.5 py-1 text-xs font-semibold text-ink">
                      <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{selectedScript.duration}</span>
                    </div>

                    <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-alt px-2.5 py-1 text-xs font-semibold text-ink">
                      <Tag className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{selectedScript.hookType}</span>
                    </div>

                    <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-alt px-2.5 py-1 text-xs font-semibold text-ink">
                      <Globe className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{creativeSettings.language}</span>
                    </div>

                    <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-alt px-2.5 py-1 text-xs font-semibold text-ink">
                      <Smartphone className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{creativeSettings.format}</span>
                    </div>

                    <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-alt px-2.5 py-1 text-xs font-semibold text-ink">
                      <Target className="h-3.5 w-3.5 text-scarlet-500" />
                      <span>{creativeSettings.objective}</span>
                    </div>
                  </div>
                </div>

                {/* Top-Right Action: Storyboard */}
                <Button
                  variant="outline"
                  onClick={() => setIsStoryboardOpen(true)}
                  className="h-9 gap-2 rounded-xl border-border bg-surface px-3.5 text-xs font-bold text-ink shadow-sm hover:bg-surface-alt shrink-0"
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
                      <h4 className="text-xs font-bold uppercase tracking-wider text-ink/70">
                        Nội dung voice-over
                      </h4>
                      <span className="text-[11px] text-muted-foreground font-medium">
                        Lời thoại được đọc theo phân đoạn
                      </span>
                    </div>

                    {/* Voice Timeline Flow */}
                    <div className="relative pl-5 space-y-5 before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-[2px] before:bg-border/80">
                      {selectedScript.segments.map((segment, idx) => (
                        <div key={idx} className="relative">
                          {/* Marker */}
                          <div className="absolute -left-5 top-1 h-3 w-3 rounded-full border-2 border-white bg-scarlet-500 ring-2 ring-scarlet-500/20 shadow-sm" />

                          {/* Header */}
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-muted-foreground">
                              {segment.timeRange}
                            </span>
                            <span className="text-xs font-bold text-scarlet-600 tracking-wide uppercase">
                              {segment.role}
                            </span>
                          </div>

                          {/* Spoken Text */}
                          <p className="mt-1 text-xs sm:text-sm font-medium text-ink/90 leading-relaxed bg-surface-alt/40 p-2.5 rounded-xl border border-border/50">
                            “{segment.text}”
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Audio Preview Bar */}
                  <div className="mt-6 flex items-center justify-between rounded-xl bg-surface-alt/70 border border-border/80 p-3 shadow-xs">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={handleTogglePlay}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-white shadow-sm hover:bg-ink/90 transition-transform active:scale-95"
                      >
                        {isPlaying ? (
                          <Pause className="h-3.5 w-3.5 fill-current" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                        )}
                      </button>
                      <span className="text-xs font-bold text-ink">
                        Nghe demo giọng đọc
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-medium text-muted-foreground tabular-nums">
                        00:{String(playbackSeconds).padStart(2, '0')} / 00:{String(selectedScript.durationSeconds).padStart(2, '0')}
                      </span>

                      {/* Soundwave Bars */}
                      <div className="flex items-center gap-0.5 h-4">
                        <span className={cn("w-1 rounded-full bg-purple-500 transition-all", isPlaying ? "h-3.5 animate-pulse" : "h-2")} />
                        <span className={cn("w-1 rounded-full bg-purple-600 transition-all", isPlaying ? "h-4 animate-bounce" : "h-3")} />
                        <span className={cn("w-1 rounded-full bg-purple-500 transition-all", isPlaying ? "h-2.5 animate-pulse" : "h-1.5")} />
                        <span className={cn("w-1 rounded-full bg-purple-700 transition-all", isPlaying ? "h-4.5 animate-bounce" : "h-2")} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* ---------------------------------------------------- */}
                {/* SUB-COLUMN 2: WHY REASONING & PACING (lg:col-span-5) */}
                {/* ---------------------------------------------------- */}
                <div className="lg:col-span-5 space-y-5 lg:pl-2">
                  
                  {/* 1. Vì sao ReCut chọn kịch bản này? */}
                  <div>
                    <h4 className="text-xs font-bold text-ink mb-2.5">
                      Vì sao ReCut chọn kịch bản này?
                    </h4>
                    <div className="space-y-2">
                      {selectedScript.whySuitable.map((reason, idx) => (
                        <div key={idx} className="flex items-start gap-2 text-xs text-ink/90 font-medium">
                          <Check className="h-4 w-4 text-teal-600 shrink-0 mt-0.5 stroke-[2.5]" />
                          <span>{reason}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 2. Nguồn dữ liệu tham chiếu */}
                  <div>
                    <h4 className="text-xs font-bold text-ink mb-2.5">
                      Nguồn dữ liệu tham chiếu
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedScript.sources.map((src, idx) => (
                        <span
                          key={idx}
                          className="rounded-lg bg-sky-50 text-sky-700 border border-sky-200/80 px-2.5 py-1 text-[11px] font-semibold"
                        >
                          {src}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* 3. Cấu trúc kịch bản (Segmented timeline bar) */}
                  <div>
                    <h4 className="text-xs font-bold text-ink mb-2.5">
                      Cấu trúc kịch bản
                    </h4>
                    
                    {/* Visual Segmented Bar */}
                    <div className="flex h-3 w-full overflow-hidden rounded-md bg-surface-alt gap-0.5">
                      {selectedScript.timelineStructure.map((seg, idx) => (
                        <div
                          key={idx}
                          style={{ width: `${seg.percentage}%` }}
                          className={cn('h-full transition-all', seg.color)}
                          title={`${seg.label} (${seg.range})`}
                        />
                      ))}
                    </div>

                    {/* Timeline tick labels */}
                    <div className="mt-1 flex justify-between text-[10px] text-muted-foreground font-medium">
                      <span>0s</span>
                      <span>3s</span>
                      <span>6s</span>
                      <span>11s</span>
                      <span>{selectedScript.durationSeconds}s</span>
                    </div>

                    {/* Color Legend */}
                    <div className="mt-2.5 grid grid-cols-2 gap-y-1.5 gap-x-2 text-[11px] font-medium text-muted-foreground">
                      {selectedScript.timelineStructure.map((seg, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <span className={cn('h-2.5 w-2.5 rounded-xs shrink-0', seg.legendColor)} />
                          <span>{seg.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 4. Gợi ý từ ReCut */}
                  <div className="rounded-xl bg-purple-50/70 border border-purple-100/90 p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-purple-900">
                      <Sparkles className="h-4 w-4 text-purple-600 shrink-0" />
                      <span>Gợi ý từ ReCut</span>
                    </div>
                    <p className="mt-1 text-xs text-purple-900/80 leading-relaxed font-medium">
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
            onClick={() => navigate('/app/projects/demo/angles')}
            className="h-10 gap-2 rounded-xl border-border bg-surface px-5 text-xs font-semibold text-ink shadow-sm hover:bg-surface-alt"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại
          </Button>

          <div className="flex items-center gap-3 text-xs text-muted-foreground font-medium">
            <div className="flex items-center gap-1.5 text-teal-600">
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
            className="h-10 gap-2 rounded-xl bg-scarlet-500 px-6 text-xs font-bold text-white shadow-md shadow-scarlet-500/20 hover:bg-scarlet-600 transition-all active:scale-95"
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
        <DialogContent className="sm:max-w-3xl bg-white rounded-2xl p-6 max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center justify-between">
              <div>
                <DialogTitle className="text-lg font-bold text-ink">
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
                className="grid grid-cols-1 md:grid-cols-12 gap-4 rounded-xl border border-border bg-surface-alt/30 p-4"
              >
                <div className="md:col-span-4 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-ink text-white px-2 py-0.5 text-[10px] font-bold">
                      Scene {idx + 1}
                    </span>
                    <span className="text-xs font-bold text-scarlet-600">
                      {seg.role} ({seg.timeRange})
                    </span>
                  </div>
                  <div className="relative h-24 w-full overflow-hidden rounded-lg bg-surface-alt border border-border">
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
                    <p className="text-xs font-bold text-ink mt-0.5 bg-white p-2.5 rounded-lg border border-border/80">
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
              className="rounded-xl text-xs font-bold"
            >
              Đóng
            </Button>
            <Button
              onClick={() => {
                setIsStoryboardOpen(false);
                toast.success('Đã lưu cấu trúc storyboard');
              }}
              className="bg-scarlet-500 hover:bg-scarlet-600 text-white rounded-xl text-xs font-bold"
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
        <DialogContent className="sm:max-w-md bg-white rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-ink">
              Tạo thêm kịch bản mới
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              Nhập ý tưởng hoặc định hướng hook mới để ReCut sinh thêm kịch bản thay thế.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <label className="text-xs font-bold text-ink">Tên kịch bản</label>
              <Input
                placeholder="Ví dụ: UGC Testimonial Hook, Pain-first Hook..."
                value={newScriptTitle}
                onChange={(e) => setNewScriptTitle(e.target.value)}
                className="mt-1.5 rounded-xl text-xs"
                autoFocus
              />
            </div>

            <div>
              <label className="text-xs font-bold text-ink">Gợi ý mở đầu / Hook mong muốn</label>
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
              className="rounded-xl text-xs font-bold"
            >
              Hủy
            </Button>
            <Button
              onClick={handleCreateNewScript}
              className="bg-scarlet-500 hover:bg-scarlet-600 text-white rounded-xl text-xs font-bold"
            >
              Sinh kịch bản
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
