import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileVideo, FileSpreadsheet, Play, Loader2, CheckCircle2 } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useReCutStore } from '@/store/useReCutStore';
import { demoProject, demoCreativeMetadata } from '@/data/demoProject';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const analysisSteps = [
  'Đang đọc video',
  'Đang nhận diện phân cảnh',
  'Đang trích xuất lời thoại',
  'Đang đọc chữ trên màn hình',
  'Đang nhận diện sản phẩm',
  'Đang phân loại chức năng creative',
  'Đang căn chỉnh dữ liệu hiệu suất',
];

export function UploadPage() {
  const navigate = useNavigate();
  const store = useReCutStore();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    name: store.project?.name || demoProject.name,
    brand: store.project?.brand || demoProject.brand,
    market: store.project?.market || demoProject.market,
    category: store.project?.category || demoProject.category,
  });
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [analysisStep, setAnalysisStep] = useState(0);

  const handleVideoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setVideoFile(file);
  };

  const handleCsvSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setCsvFile(file);
  };

  const handleUseDemoData = () => {
    store.loadDemo();
    setForm({
      name: demoProject.name,
      brand: demoProject.brand,
      market: demoProject.market,
      category: demoProject.category,
    });
  };

  const startAnalysis = () => {
    store.setProject({
      id: 'demo-lumina',
      name: form.name,
      brand: form.brand,
      market: form.market,
      category: form.category,
      status: 'Đang phân tích',
      createdAt: new Date().toISOString().split('T')[0],
    });
    store.setCreativeMetadata(demoCreativeMetadata);
    store.startAnalysis();
    setShowAnalysis(true);
    setAnalysisStep(0);

    // Animate through steps
    analysisSteps.forEach((_, i) => {
      setTimeout(() => setAnalysisStep(i), (i + 1) * 350);
    });

    // Navigate after completion
    setTimeout(() => {
      store.completeAnalysis();
      setShowAnalysis(false);
      navigate('/projects/demo/decompose');
    }, analysisSteps.length * 350 + 400);
  };

  const canStart = form.name && form.brand;

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-8">
      <PageHeader
        title="Tải lên & Thiết lập dự án"
        subtitle="Tải creative và dữ liệu quảng cáo để ReCut bắt đầu phân tích."
      />

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main upload area */}
        <div className="space-y-6 lg:col-span-2">
          {/* Video upload card */}
          <div className="rounded-xl border border-border bg-surface p-6">
            <h2 className="text-base font-semibold text-ink">Tải video creative</h2>
            <p className="mt-1 text-sm text-muted-foreground">Định dạng MP4, tỷ lệ 9:16 cho TikTok</p>

            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) setVideoFile(file);
              }}
              className={cn(
                'mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed py-12 transition-colors',
                videoFile ? 'border-teal-500/40 bg-teal-50/50' : 'border-border hover:border-scarlet-500/40 hover:bg-surface-alt'
              )}
            >
              {videoFile ? (
                <>
                  <CheckCircle2 className="h-10 w-10 text-teal-500" />
                  <p className="mt-2 text-sm font-medium text-ink">{videoFile.name}</p>
                  <p className="text-xs text-muted-foreground">Đã chọn video</p>
                </>
              ) : (
                <>
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-alt">
                    <FileVideo className="h-6 w-6 text-muted-foreground" />
                  </div>
                  <p className="mt-3 text-sm font-medium text-ink">Kéo thả video vào đây</p>
                  <p className="text-xs text-muted-foreground">hoặc bấm "Chọn tệp"</p>
                  <button className="mt-4 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-alt">
                    Chọn tệp
                  </button>
                </>
              )}
            </div>
            <input ref={fileInputRef} type="file" accept="video/mp4" className="hidden" onChange={handleVideoSelect} />
          </div>

          {/* Demo data card */}
          <div className="rounded-xl border border-scarlet-500/20 bg-scarlet-50/50 p-6">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-scarlet-500">
                <Play className="h-5 w-5 text-white" />
              </div>
              <div className="flex-1">
                <h3 className="text-sm font-semibold text-ink">Dùng dữ liệu demo</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Tự động tải creative demo Lumina Vitamin C Serum với đầy đủ dữ liệu phân tích, hiệu suất và giả thuyết.
                </p>
                <button
                  onClick={handleUseDemoData}
                  className="mt-3 rounded-lg bg-scarlet-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-scarlet-600"
                >
                  Tải dữ liệu demo
                </button>
              </div>
            </div>
          </div>

          {/* Project form */}
          <div className="rounded-xl border border-border bg-surface p-6">
            <h2 className="text-base font-semibold text-ink">Thông tin dự án</h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="name">Tên dự án</Label>
                <Input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="VD: Lumina Vitamin C Serum" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="brand">Thương hiệu</Label>
                <Input id="brand" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="VD: Lumina" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="market">Thị trường</Label>
                <Input id="market" value={form.market} onChange={(e) => setForm({ ...form, market: e.target.value })} placeholder="VD: Việt Nam" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category">Danh mục</Label>
                <Input id="category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="VD: Skincare" />
              </div>
            </div>

            {/* CSV upload */}
            <div className="mt-4">
              <Label>Tệp CSV quảng cáo</Label>
              <div
                onClick={() => csvInputRef.current?.click()}
                className={cn(
                  'mt-2 flex cursor-pointer items-center gap-3 rounded-lg border border-dashed px-4 py-3 transition-colors',
                  csvFile ? 'border-teal-500/40 bg-teal-50/50' : 'border-border hover:bg-surface-alt'
                )}
              >
                <FileSpreadsheet className="h-5 w-5 text-muted-foreground" />
                {csvFile ? (
                  <span className="text-sm font-medium text-ink">{csvFile.name}</span>
                ) : (
                  <span className="text-sm text-muted-foreground">Chọn tệp CSV dữ liệu quảng cáo (tùy chọn)</span>
                )}
              </div>
              <input ref={csvInputRef} type="file" accept=".csv" className="hidden" onChange={handleCsvSelect} />
            </div>
          </div>
        </div>

        {/* Right panel - Summary */}
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-surface p-5">
            <h3 className="text-sm font-semibold text-ink">Tóm tắt dự án</h3>
            <dl className="mt-4 space-y-3">
              <SummaryRow label="Tên dự án" value={form.name || '—'} />
              <SummaryRow label="Thương hiệu" value={form.brand || '—'} />
              <SummaryRow label="Thị trường" value={form.market || '—'} />
              <SummaryRow label="Danh mục" value={form.category || '—'} />
              <SummaryRow label="Video" value={videoFile ? videoFile.name : 'Chưa chọn'} />
              <SummaryRow label="CSV" value={csvFile ? csvFile.name : 'Chưa chọn'} />
              <div className="flex items-center justify-between border-t border-border pt-3">
                <dt className="text-sm text-muted-foreground">Trạng thái</dt>
                <dd>
                  <StatusBadge variant={store.demoMode ? 'amber' : 'muted'}>
                    {store.demoMode ? 'Demo sẵn sàng' : 'Chưa phân tích'}
                  </StatusBadge>
                </dd>
              </div>
            </dl>
          </div>

          <div className="space-y-2">
            <Button variant="outline" className="w-full">Lưu nháp</Button>
            <Button
              onClick={startAnalysis}
              disabled={!canStart}
              className="w-full bg-scarlet-500 text-white hover:bg-scarlet-600"
            >
              Bắt đầu phân tích
            </Button>
          </div>
        </div>
      </div>

      {/* Analysis Dialog */}
      <Dialog open={showAnalysis} onOpenChange={setShowAnalysis}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Đang phân tích creative</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-4">
            {analysisSteps.map((step, i) => (
              <div key={i} className="flex items-center gap-3">
                {i < analysisStep ? (
                  <CheckCircle2 className="h-5 w-5 text-teal-500" />
                ) : i === analysisStep ? (
                  <Loader2 className="h-5 w-5 animate-spin text-scarlet-500" />
                ) : (
                  <div className="h-5 w-5 rounded-full border-2 border-border" />
                )}
                <span className={cn('text-sm', i <= analysisStep ? 'text-ink' : 'text-muted-foreground')}>
                  {step}
                </span>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm font-medium text-ink">{value}</dd>
    </div>
  );
}
