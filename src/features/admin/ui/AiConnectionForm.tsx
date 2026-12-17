import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Eye, EyeOff, PlugZap, ShieldCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { aiConnectionsApi as api, type ConnectionDto } from '../api/ai-connections-api';
import { connectionError } from '../model/ai-connections';
import { useAdminAuthErrorHandler } from '../queries/use-admin-auth-effect';
import { AdminSelect, type AdminSelectOption } from './AdminSelect';

const PROTOCOL_OPTIONS: readonly AdminSelectOption[] = [
  {
    value: 'openai_chat_completions',
    label: 'OpenAI Chat Completions',
    description: 'Tương thích chuẩn /v1/chat/completions phổ biến nhất',
    badge: 'Khuyên dùng',
  },
  {
    value: 'openai_responses',
    label: 'OpenAI Responses',
    description: 'Giao thức /v1/responses thế hệ mới cho gateway hỗ trợ',
    badge: 'Responses',
  },
];

export function AiConnectionForm({
  connection,
  onClose,
  onSaved,
}: {
  connection?: ConnectionDto;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState(connection?.latestVersion.baseUrl ?? '');
  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [protocol, setProtocol] = useState<'openai_chat_completions' | 'openai_responses'>(
    connection?.latestVersion.protocol ?? 'openai_chat_completions',
  );
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const controller = useRef<AbortController>();
  const key = useRef(crypto.randomUUID());
  const inflight = useRef(false);
  const authError = useAdminAuthErrorHandler();

  useEffect(() => () => controller.current?.abort(), []);

  const markDirty = () => {
    key.current = crypto.randomUUID();
    setError('');
  };

  const fieldClass = 'min-h-[44px] w-full rounded-xl border-border bg-surface-interactive text-sm sm:min-h-10';

  return (
    <form
      className="space-y-4 rounded-2xl border border-border-strong bg-card p-5"
      onChange={markDirty}
      onSubmit={async (event) => {
        event.preventDefault();
        if (inflight.current) return;
        inflight.current = true;
        setBusy(true);
        setError('');
        controller.current = new AbortController();
        try {
          const common = { baseUrl: url, apiKey: secret, protocol, reason };
          if (connection) {
            await api.version(
              connection.id,
              { ...common, expectedRevision: connection.latestVersion.revision },
              key.current,
              controller.current.signal,
            );
          } else {
            await api.create({ ...common, name }, key.current, controller.current.signal);
          }
          if (controller.current.signal.aborted) return;
          setSecret('');
          onSaved();
          onClose();
        } catch (e) {
          if (!controller.current.signal.aborted) {
            if (authError(e) !== 'other') {
              setSecret('');
              onClose();
            } else {
              setError(connectionError(e));
            }
          }
        } finally {
          inflight.current = false;
          if (!controller.current.signal.aborted) setBusy(false);
        }
      }}
    >
      <div className="flex items-start justify-between gap-3 border-b border-border pb-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-raised text-primary">
            <PlugZap className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-heading text-base font-bold text-foreground">
              {connection ? 'Tạo phiên bản kết nối mới' : 'Thêm kết nối AI'}
            </h2>
            {connection ? (
              <p className="text-xs text-muted-foreground">
                {connection.name} · Phiên bản hiện tại: v{connection.latestVersion.revision}
              </p>
            ) : null}
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Đóng biểu mẫu kết nối"
          onClick={() => {
            controller.current?.abort();
            setSecret('');
            onClose();
          }}
          className="h-8 w-8 rounded-lg"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      <fieldset disabled={busy} className="grid gap-4 md:grid-cols-2">
        {!connection ? (
          <div className="space-y-1.5">
            <label htmlFor="ai-conn-name" className="text-xs font-semibold text-text-secondary">
              Tên kết nối
            </label>
            <Input
              id="ai-conn-name"
              className={fieldClass}
              aria-label="Tên kết nối"
              placeholder="Ví dụ: Gateway Production"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label htmlFor="ai-conn-url" className="text-xs font-semibold text-text-secondary">
            Base URL
          </label>
          <Input
            id="ai-conn-url"
            className={`${fieldClass} font-mono text-xs`}
            aria-label="Base URL"
            type="url"
            required
            maxLength={2048}
            placeholder="https://gateway.example/v1"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="ai-conn-secret" className="text-xs font-semibold text-text-secondary">
            API key
          </label>
          <div className="relative">
            <Input
              id="ai-conn-secret"
              className={`${fieldClass} pr-10 font-mono text-xs`}
              aria-label="API key"
              type={showSecret ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="sk-••••••••••••••••"
              required
              minLength={8}
              maxLength={512}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setShowSecret((prev) => !prev)}
              aria-label={showSecret ? 'Ẩn API key' : 'Hiện API key'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
            >
              {showSecret ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="ai-conn-protocol" className="text-xs font-semibold text-text-secondary">
            Giao thức
          </label>
          <AdminSelect
            id="ai-conn-protocol"
            ariaLabel="Giao thức"
            value={protocol}
            disabled={busy}
            options={PROTOCOL_OPTIONS}
            onChange={(next) => {
              setProtocol(next as typeof protocol);
              markDirty();
            }}
          />
        </div>

        <div className="space-y-1.5 md:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="ai-conn-reason" className="text-xs font-semibold text-text-secondary">
              Lý do (bắt buộc, 10–500 ký tự)
            </label>
            <span className="text-[11px] tabular-nums text-muted-foreground">{reason.length} / 500</span>
          </div>
          <Input
            id="ai-conn-reason"
            className={fieldClass}
            aria-label="Lý do"
            placeholder="Ghi rõ lý do thêm mới hoặc xoay vòng key/Base URL…"
            required
            minLength={10}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </fieldset>

      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-surface-raised/70 px-3.5 py-2.5 text-xs text-text-secondary">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <p className="leading-relaxed">
          Key được mã hóa trên máy chủ. Lưu kết nối chưa gọi model và chưa thay cấu hình dự án.
          {connection ? ' Job cũ giữ nguyên phiên bản đang dùng; hãy nhập lại key cho phiên bản mới.' : ''}
        </p>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
        <Button
          type="submit"
          disabled={busy}
          className="min-h-[44px] bg-primary text-primary-foreground hover:bg-primary-hover sm:min-h-10"
        >
          {busy ? 'Đang lưu…' : 'Lưu kết nối'}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            controller.current?.abort();
            setSecret('');
            onClose();
          }}
          className="min-h-[44px] sm:min-h-10"
        >
          Hủy
        </Button>
      </div>
    </form>
  );
}
