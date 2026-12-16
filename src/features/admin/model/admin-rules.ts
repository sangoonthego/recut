import type {
  AdminAiRunStatus,
  AdminJobStatus,
  AdminJobType,
  AdminOverviewData,
  AiProviderHealthState,
  AiProviderKeyTestOutcome,
  AiProviderStep,
  AuditAction,
  MeProfile,
  TimeseriesPoint,
  UserRole,
  UserStatus,
} from './admin-types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRINTABLE_ASCII_REGEX = /^[\x21-\x7E]+$/;
const UTC7_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function isActiveAdminMe(me: MeProfile | null | undefined): boolean {
  return Boolean(me && me.role === 'admin' && me.status === 'active');
}

export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export function clampPageSize(pageSize: number | undefined, fallback = 20): number {
  if (!pageSize || !Number.isFinite(pageSize) || pageSize < 1) return fallback;
  return Math.min(100, Math.floor(pageSize));
}

export function clampPage(page: number | undefined): number {
  if (!page || !Number.isFinite(page) || page < 1) return 1;
  return Math.floor(page);
}

/** Strict query helper: removes empty strings and undefined values so backend strict parsers never see `key=`. */
export function buildStrictQuery(
  params: Record<string, string | number | undefined | null>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const text = typeof value === 'number' ? String(value) : value.trim();
    if (text.length === 0) continue;
    result[key] = text;
  }
  return result;
}

export function validateAdminReason(reason: string): string | null {
  if (reason.includes('\u0000')) return 'Lý do chứa ký tự không hợp lệ.';
  const length = reason.trim().length;
  if (length < 10) return 'Lý do bắt buộc từ 10 đến 500 ký tự.';
  if (reason.length > 500) return 'Lý do không vượt quá 500 ký tự.';
  return null;
}

export function canConfirmRolePromotion(targetEmail: string, typedEmail: string): boolean {
  return typedEmail.trim().length > 0 && typedEmail.trim() === targetEmail.trim();
}

export function validateApiKeyInput(apiKey: string): string | null {
  if (apiKey.length < 8) return 'API key phải có ít nhất 8 ký tự.';
  if (apiKey.length > 512) return 'API key không vượt quá 512 ký tự.';
  if (!PRINTABLE_ASCII_REGEX.test(apiKey)) {
    return 'API key chỉ gồm ký tự ASCII in được và không chứa khoảng trắng.';
  }
  return null;
}

export function validateOptionalKeyReason(reason: string): string | null {
  if (reason.length === 0) return null;
  if (reason.includes('\u0000')) return 'Ghi chú chứa ký tự không hợp lệ.';
  if (reason.trim().length === 0) return null;
  if (reason.length > 500) return 'Ghi chú không vượt quá 500 ký tự.';
  return null;
}

/** Never coerces null to 0 (D10). */
export function formatRate(rate: number | null | undefined): string {
  if (rate === null || rate === undefined) return 'Chưa có dữ liệu';
  const pct = Math.round(rate * 1000) / 10;
  return `${pct}%`;
}

export function formatLatencyMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return 'Chưa có dữ liệu';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.round(ms)} ms`;
}

export function formatDateTimeVi(iso: string | null | undefined): string {
  if (!iso) return 'Chưa có dữ liệu';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Chưa có dữ liệu';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed);
}

/** Converts YYYY-MM-DD in Asia/Ho_Chi_Minh to strict ISO-8601 UTC ending in Z (never +07:00). */
export function localDateInputToUtcIso(dateStr: string, boundary: 'start' | 'end'): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const baseUtcMs = Date.UTC(year, month, day, 0, 0, 0, 0) - UTC7_OFFSET_MS;
  const targetMs = boundary === 'end' ? baseUtcMs + DAY_MS : baseUtcMs;
  return new Date(targetMs).toISOString();
}

function toUtc7DateString(utcMs: number): string {
  const shifted = new Date(utcMs + UTC7_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Fills missing UTC+7 daily dates in sparse timeseries points with 0.
 * Never re-shifts `point.date` (already YYYY-MM-DD in Asia/Ho_Chi_Minh).
 */
export function fillTimeseriesGaps(
  points: readonly TimeseriesPoint[],
  fromIso?: string,
  toIso?: string,
): TimeseriesPoint[] {
  const valueByDate = new Map<string, number>();
  for (const point of points) {
    valueByDate.set(point.date, point.value);
  }
  if (!fromIso || !toIso) {
    return [...points].sort((a, b) => a.date.localeCompare(b.date));
  }
  const fromMs = Date.parse(fromIso);
  const toMs = Date.parse(toIso);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs) || fromMs > toMs) {
    return [...points].sort((a, b) => a.date.localeCompare(b.date));
  }

  const startDay = toUtc7DateString(fromMs);
  const endDay = toUtc7DateString(toMs);
  const startUtc = Date.parse(`${startDay}T00:00:00Z`);
  const endUtc = Date.parse(`${endDay}T00:00:00Z`);
  const filled: TimeseriesPoint[] = [];
  for (let cursor = startUtc; cursor <= endUtc && filled.length < 36; cursor += DAY_MS) {
    const date = new Date(cursor).toISOString().slice(0, 10);
    filled.push({ date, value: valueByDate.get(date) ?? 0 });
  }
  return filled;
}

export function summarizeAiProvenance(aiRuns: AdminOverviewData['aiRuns']): {
  real: number;
  simulated: number;
  unknown: number;
} {
  let real = 0;
  let simulated = 0;
  let unknown = 0;
  for (const row of aiRuns) {
    if (row.provenance === 'real') real += row.count;
    else if (row.provenance === 'simulated') simulated += row.count;
    else unknown += row.count;
  }
  return { real, simulated, unknown };
}

export const ADMIN_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  FORBIDDEN: 'Bạn không còn quyền quản trị để thực hiện thao tác này.',
  UNAUTHORIZED: 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.',
  NOT_FOUND: 'Không tìm thấy bản ghi yêu cầu.',
  VALIDATION_ERROR: 'Dữ liệu nhập hoặc bộ lọc chưa hợp lệ. Vui lòng kiểm tra lại.',
  SELF_MODIFICATION_FORBIDDEN: 'Bạn không thể tự khóa hoặc tự đổi quyền tài khoản của chính mình.',
  LAST_ADMIN_PROTECTED: 'Hệ thống phải luôn giữ lại ít nhất một quản trị viên đang hoạt động.',
  ROLE_UNCHANGED: 'Tài khoản này đã ở vai trò bạn vừa chọn.',
  STATUS_UNCHANGED: 'Tài khoản này đã ở trạng thái này rồi.',
  AI_KEY_REJECTED: 'Nhà cung cấp đã từ chối API key này (401/403). Key chưa được lưu.',
  AI_KEY_VERIFY_UNAVAILABLE: 'Không thể kết nối tới nhà cung cấp để kiểm tra key lúc này. Key chưa được lưu (bạn có thể chọn bỏ qua kiểm tra nếu cần).',
  CREDENTIAL_STORE_DISABLED: 'Kho khóa mã hóa đang tắt trên máy chủ (thiếu RECUT_CREDENTIAL_KEY).',
  AI_PROVIDER_NOT_CONFIGURED: 'Nhà cung cấp này chưa có API key hiệu lực (DB hoặc .env) để kiểm tra.',
  RATE_LIMITED: 'Bạn đã vượt giới hạn kiểm tra kết nối (tối đa 5 lần / 60 giây). Vui lòng đợi một lát rồi thử lại.',
  NETWORK_ERROR: 'Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng và thử lại.',
  TIMEOUT: 'Yêu cầu quá thời gian chờ. Vui lòng thử lại.',
  SERVER_UNAVAILABLE: 'Máy chủ tạm thời không khả dụng. Vui lòng thử lại sau.',
  INTERNAL_ERROR: 'Máy chủ gặp sự cố khi xử lý yêu cầu. Vui lòng thử lại.',
};

export function getAdminErrorMessage(code: string | undefined, fallback: string): string {
  if (!code) return fallback;
  return ADMIN_ERROR_MESSAGES[code] ?? fallback;
}

export function getRoleLabel(role: UserRole): string {
  if (role === 'admin') return 'Quản trị (admin)';
  if (role === 'reviewer') return 'Reviewer';
  return 'Marketer';
}

export function getUserStatusLabel(status: UserStatus): string {
  return status === 'active' ? 'Đang hoạt động' : 'Đã khóa';
}

export function getJobTypeLabel(jobType: AdminJobType): string {
  if (jobType === 'PRODUCT_PROFILE') return 'Hồ sơ sản phẩm';
  if (jobType === 'CREATIVE_ANGLE') return 'Creative Angle';
  return 'Control Script';
}

export function getJobStatusLabel(status: AdminJobStatus): string {
  switch (status) {
    case 'QUEUED': return 'Đang chờ';
    case 'RUNNING': return 'Đang chạy';
    case 'SUCCEEDED': return 'Thành công';
    case 'FAILED_RETRYABLE': return 'Lỗi (có thể thử lại)';
    case 'FAILED_FINAL': return 'Lỗi cuối';
    case 'CANCELLED': return 'Đã hủy';
  }
}

export function getAiRunStatusLabel(status: AdminAiRunStatus | null): string {
  if (status === 'succeeded') return 'Thành công';
  if (status === 'failed') return 'Thất bại';
  if (status === 'running') return 'Đang chạy';
  return 'Không rõ';
}

export function getAuditActionLabel(action: AuditAction): string {
  return action === 'user.role_changed' ? 'Đổi vai trò' : 'Đổi trạng thái';
}

export function getProviderStepLabel(step: AiProviderStep): string {
  if (step === 'product_profile') return 'Hồ sơ sản phẩm';
  if (step === 'creative_angle') return 'Creative Angle';
  return 'Control Script';
}

export function getProviderHealthMeta(state: AiProviderHealthState | null): {
  label: string;
  tone: 'neutral' | 'success' | 'warning' | 'destructive';
} {
  if (!state) return { label: 'Chưa có quan sát', tone: 'neutral' };
  switch (state) {
    case 'ok':
      return { label: 'Hoạt động bình thường', tone: 'success' };
    case 'quota_limited':
      return { label: 'Hết quota / giới hạn tần suất (429)', tone: 'warning' };
    case 'auth_rejected':
      return { label: 'Key bị từ chối (401/403)', tone: 'destructive' };
    case 'upstream_unavailable':
      return { label: 'Nhà cung cấp gián đoạn (5xx/timeout)', tone: 'warning' };
    case 'not_configured':
      return { label: 'Chưa cấu hình', tone: 'neutral' };
  }
}

export function getTestOutcomeMeta(result: AiProviderKeyTestOutcome): {
  label: string;
  tone: 'success' | 'warning' | 'destructive';
} {
  switch (result) {
    case 'ok':
      return { label: 'Kết nối hợp lệ (GET /models thành công)', tone: 'success' };
    case 'auth_rejected':
      return { label: 'Key bị từ chối (401/403)', tone: 'destructive' };
    case 'quota_limited':
      return { label: 'Key hợp lệ nhưng đang bị giới hạn quota (429)', tone: 'warning' };
    case 'upstream_unavailable':
      return { label: 'Nhà cung cấp tạm gián đoạn hoặc timeout', tone: 'warning' };
  }
}

export function getProjectStatusLabel(status: string): string {
  switch (status) {
    case 'DRAFT': return 'Bản nháp';
    case 'PRODUCT_READY': return 'Đã có sản phẩm';
    case 'PROFILE_CONFIRMED': return 'Đã xác nhận hồ sơ';
    case 'SETUP_READY': return 'Đã thiết lập creative';
    case 'ANGLE_SELECTED': return 'Đã chọn Creative Angle';
    case 'SCRIPT_CONFIRMED': return 'Đã xác nhận Script';
    case 'UNKNOWN': return 'Không xác định';
    default: return status;
  }
}
