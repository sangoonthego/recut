import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, Clock3, FolderOpen, ImageIcon, LayoutGrid, List, MoreHorizontal, Plus, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/app/providers/AppProviders';
import { PublicApiError } from '@/api/client';
import { fetchDesignArtifactBlob } from '@/api/design-generation';
import { fetchProductMediaBlob } from '@/api/product-media';
import {
  createWorkspaceCampaign, listWorkspaceCampaigns, removeWorkspaceCampaign, updateWorkspaceCampaign,
  type WorkspaceCampaign, type WorkspaceQuery,
} from '@/api/design-campaign-workspace';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

const statusLabels = {
  draft: 'Bản nháp', 'in-progress': 'Đang thực hiện', completed: 'Hoàn thành', archived: 'Đã lưu trữ', trashed: 'Thùng rác',
} as const;

const statusDots: Record<NonNullable<WorkspaceQuery['status']>, string> = {
  active: 'bg-muted-foreground/60',
  draft: 'bg-muted-foreground',
  'in-progress': 'bg-foreground',
  completed: 'bg-success',
  archived: 'bg-text-disabled',
  trashed: 'bg-destructive',
};

const sortOptions: readonly { value: NonNullable<WorkspaceQuery['sort']>; label: string }[] = [
  { value: 'recent', label: 'Gần đây nhất' },
  { value: 'oldest', label: 'Cũ nhất' },
  { value: 'name-asc', label: 'Tên A–Z' },
  { value: 'name-desc', label: 'Tên Z–A' },
];

const statusColors = {
  draft: 'border border-foreground/15 bg-card/90 text-foreground backdrop-blur-md shadow-xs',
  'in-progress': 'border border-foreground/30 bg-card/90 text-foreground backdrop-blur-md shadow-xs',
  completed: 'border border-foreground/20 bg-card/90 text-foreground backdrop-blur-md shadow-xs',
  archived: 'border border-foreground/15 bg-surface-raised/90 text-muted-foreground backdrop-blur-md shadow-xs',
  trashed: 'border border-destructive/30 bg-card/90 text-destructive backdrop-blur-md shadow-xs',
} as const;

const updatedFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' });

function resumeHref(campaign: WorkspaceCampaign) {
  const query = new URLSearchParams({ projectId: campaign.projectId });
  if (campaign.generationId && campaign.resumeStep === 'campaign') query.set('generationId', campaign.generationId);
  return '/app/design-generation/' + campaign.resumeStep + '?' + query.toString();
}

function CampaignThumbnail({ thumbnail, name, eager }: Pick<WorkspaceCampaign, 'thumbnail' | 'name'> & { eager?: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(Boolean(eager));
  const [rendered, setRendered] = useState<{ id: string; url: string }>();
  const id = thumbnail?.id;
  const kind = thumbnail?.kind;

  useEffect(() => {
    if (visible || !container.current) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '600px' });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible || !id || !kind) return;
    const controller = new AbortController();
    let url: string | undefined;
    const fetchImage = kind === 'artifact' ? fetchDesignArtifactBlob : fetchProductMediaBlob;
    void fetchImage(id, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setRendered({ id, url });
    }).catch(() => {});
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, kind, visible]);

  return (
    <div
      ref={container}
      className="absolute inset-0 flex items-center justify-center overflow-hidden bg-surface-raised dark:bg-[#171717]"
    >
      {rendered && rendered.id === id
        ? <img
            className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
            src={rendered.url}
            alt={'Ảnh đại diện của ' + name}
          />
        : <ImageIcon className="size-8 text-muted-foreground/70" aria-hidden="true" />}
    </div>
  );
}

type CampaignAction = { kind: 'create' } | {
  kind: 'edit' | 'archive' | 'restore' | 'delete' | 'restore-trash'; campaign: WorkspaceCampaign;
};
const actionLabels = {
  create: 'Tạo chiến dịch',
  edit: 'Chỉnh sửa chiến dịch',
  archive: 'Lưu trữ chiến dịch',
  restore: 'Khôi phục chiến dịch',
  delete: 'Xóa chiến dịch?',
  'restore-trash': 'Khôi phục chiến dịch',
} as const;
const actionSubmitLabels = {
  create: 'Tạo chiến dịch',
  edit: 'Lưu thay đổi',
  archive: 'Lưu trữ chiến dịch',
  restore: 'Khôi phục chiến dịch',
  delete: 'Xóa chiến dịch',
  'restore-trash': 'Khôi phục chiến dịch',
} as const;
const actionDescriptions = {
  create: 'Đặt tên để bắt đầu. Bạn có thể bổ sung thông tin sản phẩm ở bước tiếp theo.',
  edit: 'Cập nhật tên và mô tả của chiến dịch.',
  archive: 'Chuyển chiến dịch sang mục Đã lưu trữ. Ảnh tham chiếu, hồ sơ sản phẩm và lịch sử được giữ nguyên để bạn có thể khôi phục sau.',
  restore: 'Đưa chiến dịch trở về danh sách đang hoạt động.',
  delete: 'Chiến dịch sẽ được chuyển vào thùng rác. Bạn có thể khôi phục lại khi cần.',
  'restore-trash': 'Khôi phục chiến dịch từ thùng rác về trạng thái trước đó.',
} as const;
const actionNotices = {
  edit: 'Đã lưu thay đổi chiến dịch.',
  archive: 'Đã chuyển chiến dịch sang mục Đã lưu trữ.',
  restore: 'Đã khôi phục chiến dịch về danh sách đang hoạt động.',
  delete: 'Đã chuyển chiến dịch vào thùng rác.',
  'restore-trash': 'Đã khôi phục chiến dịch từ thùng rác.',
} as const;

function campaignError(error: unknown) {
  if (error instanceof PublicApiError) {
    if (error.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    if (error.status === 404) return 'Không tìm thấy chiến dịch hoặc không gian chiến dịch chưa khả dụng.';
    if (error.status === 501 || error.code === 'DESIGN_NOT_IMPLEMENTED') {
      return 'Chức năng thùng rác cần cập nhật cơ sở dữ liệu trước khi sử dụng.';
    }
    if (error.code === 'DESIGN_REVISION_CONFLICT') return 'Chiến dịch vừa thay đổi. Đóng cửa sổ này và mở lại để tiếp tục.';
    if (error.code === 'DESIGN_JOB_ACTIVE') return 'Chiến dịch đang xử lý. Vui lòng thử lại khi hoàn tất.';
  }
  return 'Không thể hoàn tất yêu cầu. Vui lòng thử lại.';
}

function CampaignDialog({ action, onClose, onSaved }: {
  action: CampaignAction;
  onClose: () => void;
  onSaved: (campaign: WorkspaceCampaign, kind: CampaignAction['kind']) => void;
}) {
  const campaign = 'campaign' in action ? action.campaign : undefined;
  const showFields = action.kind === 'create' || action.kind === 'edit';
  const [name, setName] = useState(campaign?.name ?? '');
  const [description, setDescription] = useState(campaign?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<{ key: string; body: string }>();
  const submitting = useRef(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting.current) return;
    if (showFields && !name.trim()) {
      setError('Vui lòng nhập tên chiến dịch.');
      return;
    }
    setBusy(true);
    setError('');
    submitting.current = true;
    try {
      const input = { name: name.trim(), description: description.trim() };
      let saved: WorkspaceCampaign;
      if (action.kind === 'create') {
        const body = JSON.stringify(input);
        if (request.current?.body !== body) request.current = { body, key: crypto.randomUUID() };
        saved = await createWorkspaceCampaign(input, request.current.key);
      } else {
        const { id, revision } = action.campaign;
        saved = action.kind === 'delete'
          ? await removeWorkspaceCampaign(id, revision)
          : action.kind === 'restore-trash'
            ? await updateWorkspaceCampaign(id, { expectedRevision: revision, deleted: false })
            : await updateWorkspaceCampaign(id, action.kind === 'edit'
              ? { expectedRevision: revision, ...input }
              : { expectedRevision: revision, archived: action.kind === 'archive' });
      }
      onSaved(saved, action.kind);
    } catch (cause) {
      setError(campaignError(cause));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{actionLabels[action.kind]}</DialogTitle>
          <DialogDescription>{actionDescriptions[action.kind]}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          {showFields && <>
            <label className="block space-y-1.5 text-sm font-medium">
              <span>Tên chiến dịch</span>
              <Input required maxLength={120} disabled={busy} value={name} onChange={event => setName(event.target.value)} />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              <span>Mô tả <span className="font-normal text-muted-foreground">· Không bắt buộc</span></span>
              <Textarea maxLength={2000} rows={3} disabled={busy} value={description}
                onChange={event => setDescription(event.target.value)} />
            </label>
          </>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Hủy</Button>
            <Button type="submit" variant={action.kind === 'delete' ? 'destructive' : 'default'} disabled={busy}>
              {busy ? 'Đang lưu…' : actionSubmitLabels[action.kind]}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CampaignCard({ campaign, list, eager, onAction }: {
  campaign: WorkspaceCampaign;
  list: boolean;
  eager?: boolean;
  onAction: (action: CampaignAction) => void;
}) {
  const archived = campaign.status === 'archived';
  const trashed = campaign.status === 'trashed';
  return (
    <article className={'group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-foreground/45 '
      + (list ? 'sm:grid sm:grid-cols-[8rem_minmax(0,1fr)]' : '')}>
      <div className={'relative shrink-0 overflow-hidden ' + (list ? 'aspect-[4/5] sm:aspect-auto sm:min-h-36' : 'aspect-[4/5]')}>
        <CampaignThumbnail thumbnail={campaign.thumbnail} name={campaign.name} eager={eager} />
        <span className={'absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ' + statusColors[campaign.status]}>
          <span className={'size-1.5 shrink-0 rounded-full ' + statusDots[campaign.status]} aria-hidden="true" />
          <span>{statusLabels[campaign.status]}</span>
        </span>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" className="absolute right-3 top-3 size-8 rounded-full bg-card/90 backdrop-blur-md"
            aria-label={'Tùy chọn cho ' + campaign.name}><MoreHorizontal className="size-4" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {trashed ? (
            <DropdownMenuItem onSelect={() => onAction({ kind: 'restore-trash', campaign })}>
              Khôi phục
            </DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuItem onSelect={() => onAction({ kind: 'edit', campaign })}>Chỉnh sửa</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onAction({ kind: archived ? 'restore' : 'archive', campaign })}>
                {archived ? 'Khôi phục' : 'Lưu trữ'}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => onAction({ kind: 'delete', campaign })}
              >
                Xóa chiến dịch
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <div className={'flex min-w-0 flex-1 flex-col px-4 pb-4 pt-3 ' + (list ? 'sm:pr-14' : '')}>
        <h2 className="line-clamp-2 break-words text-base font-semibold leading-snug">{campaign.name}</h2>
        {campaign.brand || campaign.productName
          ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{campaign.brand || campaign.productName}</p>
          : null}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-2 pt-3">
          <time className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" dateTime={campaign.updatedAt}>
            <Clock3 className="size-3.5 shrink-0" aria-hidden="true" /> {updatedFormat.format(new Date(campaign.updatedAt))}
          </time>
          {trashed
            ? <Button size="sm" variant="outline" onClick={() => onAction({ kind: 'restore-trash', campaign })}>Khôi phục</Button>
            : archived
              ? <Button size="sm" variant="outline" onClick={() => onAction({ kind: 'restore', campaign })}>Khôi phục</Button>
              : <Button asChild size="sm" className="rounded-full" variant={campaign.status === 'completed' ? 'outline' : 'default'}>
                <Link to={resumeHref(campaign)} aria-label={(campaign.status === 'completed' ? 'Xem kết quả ' : 'Tiếp tục ') + campaign.name}>
                  {campaign.status === 'completed' ? 'Xem kết quả' : 'Tiếp tục'} <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>}
        </div>
      </div>
    </article>
  );
}

export function CampaignWorkspacePage() {
  const { subject } = useAuth();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<NonNullable<WorkspaceQuery['status']>>('active');
  const [sort, setSort] = useState<NonNullable<WorkspaceQuery['sort']>>('recent');
  const [list, setList] = useState(false);
  const [action, setAction] = useState<CampaignAction>();
  const [notice, setNotice] = useState('');
  const [pages, setPages] = useState<{ criteria: string; cursors: string[] }>({ criteria: '', cursors: [] });

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(input.trim().replace(/\s+/gu, ' ')), 275);
    return () => window.clearTimeout(timer);
  }, [input]);

  const criteria = JSON.stringify([subject, search, status, sort]);
  const cursors = pages.criteria === criteria ? pages.cursors : [];
  const cursor = cursors.at(-1);
  const campaigns = useQuery({
    queryKey: ['design-workspace', subject, search, status, sort, cursor],
    queryFn: ({ signal }) => listWorkspaceCampaigns({ q: search || undefined, status, sort, cursor }, signal),
    enabled: !!subject,
    retry: false,
  });
  const create = () => setAction({ kind: 'create' });
  const items = campaigns.data?.items ?? [];
  const nextCursor = campaigns.data?.nextCursor;

  return (
    <section className="mx-auto w-full max-w-[1680px] px-4 pb-10 pt-6 sm:px-7 md:pt-9 lg:px-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Chiến dịch sáng tạo</h1>
          <p className="mt-2 text-sm text-muted-foreground sm:text-base">Quản lý và tiếp tục các chiến dịch thiết kế hình ảnh quảng cáo cho sản phẩm của bạn.</p>
        </div>
        <Button className="gap-2 rounded-xl px-4" onClick={create}><Plus className="size-5" aria-hidden="true" /> Tạo chiến dịch</Button>
      </div>

      <div className="mb-6 mt-7 flex flex-wrap items-center gap-2.5">
        <label className="relative order-first w-full min-w-0 sm:flex-[1_1_19rem]">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden="true" />
          <Input type="search" aria-label="Tìm chiến dịch" placeholder="Tìm chiến dịch, sản phẩm hoặc thương hiệu…"
            className="h-10 rounded-xl pl-9" maxLength={120} value={input} onChange={event => setInput(event.target.value)} />
        </label>
        <Select
          value={status}
          onValueChange={value => {
            setStatus(value as typeof status);
            setPages({ criteria: '', cursors: [] });
          }}
        >
          <SelectTrigger
            aria-label="Lọc theo trạng thái"
            className="h-10 w-auto min-w-[172px] flex-1 rounded-xl border-border bg-card px-3 text-sm font-medium shadow-2xs sm:flex-initial"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="start">
            <SelectItem value="active">
              <span className="inline-flex items-center gap-2">
                <span className={'size-2 shrink-0 rounded-full ' + statusDots.active} aria-hidden="true" />
                <span>Tất cả trạng thái</span>
              </span>
            </SelectItem>
            {(Object.entries(statusLabels) as [keyof typeof statusLabels, string][]).map(([key, label]) => (
              <SelectItem value={key} key={key}>
                <span className="inline-flex items-center gap-2">
                  <span className={'size-2 shrink-0 rounded-full ' + statusDots[key]} aria-hidden="true" />
                  <span>{label}</span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={sort}
          onValueChange={value => {
            setSort(value as typeof sort);
            setPages({ criteria: '', cursors: [] });
          }}
        >
          <SelectTrigger
            aria-label="Sắp xếp"
            className="h-10 w-auto min-w-[168px] flex-1 rounded-xl border-border bg-card px-3 text-sm font-medium shadow-2xs sm:flex-initial"
          >
            <div className="flex min-w-0 items-center gap-2">
              <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate"><SelectValue /></span>
            </div>
          </SelectTrigger>
          <SelectContent align="start">
            {sortOptions.map(option => (
              <SelectItem value={option.value} key={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="ml-auto flex rounded-xl border border-border p-0.5">
          <Button variant={!list ? 'secondary' : 'ghost'} size="icon" className="size-8 rounded-lg" aria-label="Dạng lưới"
            aria-pressed={!list} onClick={() => setList(false)}><LayoutGrid className="size-4" /></Button>
          <Button variant={list ? 'secondary' : 'ghost'} size="icon" className="size-8 rounded-lg" aria-label="Dạng danh sách"
            aria-pressed={list} onClick={() => setList(true)}><List className="size-4" /></Button>
        </div>
      </div>

      {notice && <p role="status" className="mb-4 text-sm text-muted-foreground">{notice}</p>}
      {campaigns.isPending ? <p role="status" className="py-12 text-center text-sm text-muted-foreground">Đang tải chiến dịch…</p>
        : campaigns.isError ? <div className="rounded-2xl border border-border p-8 text-center">
          <p role="alert">{campaignError(campaigns.error)}</p>
          <Button className="mt-4" variant="outline" onClick={() => void campaigns.refetch()}>Thử lại</Button>
        </div> : items.length === 0 ? <div className="rounded-2xl border border-dashed border-border px-5 py-12 text-center">
          <FolderOpen className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-semibold">{search || status !== 'active' ? 'Không tìm thấy chiến dịch' : 'Chưa có chiến dịch'}</h2>
          {search || status !== 'active'
            ? <>
                <p className="mt-1 text-sm text-muted-foreground">Hãy thử từ khóa khác hoặc đổi bộ lọc.</p>
                <Button className="mt-4" variant="outline" onClick={() => {
                  setInput('');
                  setSearch('');
                  setStatus('active');
                  setPages({ criteria: '', cursors: [] });
                }}>Xóa bộ lọc</Button>
              </>
            : <Button className="mt-4" variant="outline" onClick={create}>Tạo chiến dịch mới</Button>}
        </div> : (
          <div className={'grid gap-4 ' + (list ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4')}>
            {items.map((campaign, index) => (
              <CampaignCard key={campaign.id} campaign={campaign} list={list} eager={index < 4} onAction={setAction} />
            ))}
            {!list && !search && status === 'active' && !cursor && (
              <button type="button" onClick={create}
                className="group flex h-full min-h-[20rem] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border-strong bg-card/40 p-4 text-foreground transition-colors hover:border-foreground/60 hover:bg-card/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="rounded-full border border-foreground/40 p-2.5 transition-colors group-hover:border-foreground"><Plus className="size-6" aria-hidden="true" /></span>
                <span className="font-semibold">Tạo chiến dịch mới</span>
              </button>
            )}
          </div>
        )}
      {(cursors.length > 0 || nextCursor) && (
        <nav aria-label="Trang chiến dịch" className="mt-5 flex justify-end gap-2">
          <Button variant="outline" disabled={!cursors.length} onClick={() => setPages({ criteria, cursors: cursors.slice(0, -1) })}>Trang trước</Button>
          <Button variant="outline" disabled={!nextCursor} onClick={() => {
            if (nextCursor) setPages({ criteria, cursors: [...cursors, nextCursor] });
          }}>Trang sau</Button>
        </nav>
      )}
      {action && <CampaignDialog action={action} onClose={() => setAction(undefined)} onSaved={(campaign, kind) => {
        setAction(undefined);
        void client.invalidateQueries({ queryKey: ['design-workspace', subject] });
        if (kind === 'create') navigate(resumeHref(campaign));
        else setNotice(actionNotices[kind]);
      }} />}
    </section>
  );
}
