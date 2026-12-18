import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import type { useDesignDelivery } from '../hooks/use-design-delivery';
import { pending, published } from '../services/live/asset-access';
import type { LiveArtifactViewState } from '../services/live/response-mapper';
import type { CampaignAsset } from '../model/types';

export type DeliveryActions = NonNullable<ReturnType<typeof useDesignDelivery>>;

export function LiveImageReview({ actions, slotId, states, busy }: {
  actions: DeliveryActions; slotId: string; states: Record<string, LiveArtifactViewState>; busy: boolean;
}) {
  const slot = actions.delivery.assets.find(item => item.id === slotId);
  if (!slot) return null;
  const version = pending(slot);
  const current = published(slot);
  const url = version && states[version.artifact.id]?.objectUrl;
  return <section className="space-y-2 rounded-xl border border-border bg-surface-raised p-3 text-xs" aria-label="Duyệt ảnh">
    {current && <p className="font-medium text-emerald-700 dark:text-emerald-400">Đã duyệt phiên bản {current.version}</p>}
    {['QUEUED','RUNNING','VERIFYING'].includes(slot.jobState) && <p>Đang xử lý ảnh…</p>}
    {version && <>
      <p className="font-semibold">Chờ duyệt · Phiên bản {version.version}</p>
      {url ? <img className="max-h-72 w-full rounded-lg object-contain" src={url} alt="Ảnh chờ duyệt" />
        : <p role="status">Chưa tải được bản xem trước.</p>}
      <p className="text-muted-foreground">Kiểm tra nhãn, hình dáng và màu sắc trước khi duyệt.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!url || busy} onClick={() => void actions.review(slotId, 'APPROVE')}>Duyệt ảnh</Button>
        <Button size="sm" variant="outline" disabled={!url || busy} onClick={() => void actions.review(slotId, 'REJECT')}>Từ chối</Button>
      </div>
    </>}
    {!version && !current && !['QUEUED','RUNNING','VERIFYING'].includes(slot.jobState) && <p>Chưa có phiên bản được duyệt.</p>}
  </section>;
}

export function LiveExportDialog({ actions, assets, open, onOpenChange, error, busy }: {
  actions: DeliveryActions; assets: CampaignAsset[]; open: boolean; onOpenChange: (open: boolean) => void;
  error: string | null; busy: boolean;
}) {
  const [notice, setNotice] = useState('');
  const { manifest, delivery, copy } = actions;
  const download = async (id: string, kind: 'image' | 'copy') => {
    setNotice('');
    if (await actions.download(id, kind)) setNotice('Đã gửi yêu cầu tải tệp tới trình duyệt.');
  };
  return <Dialog open={open} onOpenChange={next => { setNotice(''); onOpenChange(next); }}>
    <DialogContent className="max-h-[85vh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Xuất chiến dịch</DialogTitle>
        <DialogDescription>Chọn ảnh đã duyệt và nội dung đã lưu. Mỗi tệp được tải riêng.</DialogDescription>
      </DialogHeader>
      {delivery.assets.map(slot => {
        const version = published(slot);
        return version && <label className="flex items-center gap-3 text-sm" key={version.id}>
          <Checkbox checked={!actions.excluded.has(version.id)} disabled={busy}
            onCheckedChange={checked => actions.choose(version.id, checked === true)} />
          {assets.find(a => a.id === slot.id)?.title} · Phiên bản {version.version}
        </label>;
      })}
      {copy && <label className="flex items-center gap-3 text-sm">
        <Checkbox checked={!actions.excluded.has(copy.id)} disabled={busy}
          onCheckedChange={checked => actions.choose(copy.id, checked === true)} />
        Nội dung quảng cáo · Phiên bản {copy.version}
      </label>}
      <Button disabled={!actions.canExport || busy} onClick={() => void actions.prepare()}>Chuẩn bị tệp</Button>
      {manifest?.assets.map(file => <Button key={file.assetVersionId} variant="outline" className="h-auto whitespace-normal break-all"
        disabled={busy} onClick={() => void download(file.assetVersionId,'image')}>Tải {file.filename}</Button>)}
      {manifest?.copy && <Button variant="outline" disabled={busy}
        onClick={() => void download(manifest.copy!.contentVersionId,'copy')}>Tải nội dung TXT</Button>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </DialogContent>
  </Dialog>;
}
