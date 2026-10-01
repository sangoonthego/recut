import type { components } from '../../contracts/generated/public';

export type ApiErrorDto = components['schemas']['Error'];

export type TransportErrorCode =
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'REQUEST_ABORTED'
  | 'BAD_RESPONSE'
  | 'INVALID_JSON_RESPONSE'
  | 'EMPTY_ERROR_RESPONSE'
  | 'SERVER_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export interface PublicApiErrorInit {
  code: string;
  status?: number;
  message?: string;
  retryable?: boolean;
  requestId?: string;
  details?: unknown;
  cause?: unknown;
}

/** Normalized application failure. Its message is diagnostic only and is never UI copy. */
export class PublicApiError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly retryable: boolean;
  readonly requestId?: string;
  readonly details?: unknown;
  readonly cause?: unknown;

  constructor({
    code,
    status,
    message = 'The request could not be completed.',
    retryable = false,
    requestId,
    details,
    cause,
  }: PublicApiErrorInit) {
    super(message);
    this.name = 'PublicApiError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.requestId = requestId;
    this.details = details;
    this.cause = cause;
  }
}

const retryableStatus = (status: number | undefined) =>
  status === 408 || status === 429 || (typeof status === 'number' && status >= 500);

export function isApiErrorDto(value: unknown): value is ApiErrorDto {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.code === 'string' && candidate.code.length > 0
    && typeof candidate.message === 'string' && candidate.message.length > 0
    && typeof candidate.requestId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(candidate.requestId)
    && Boolean(candidate.details)
    && typeof candidate.details === 'object'
    && !Array.isArray(candidate.details)
    && (candidate.retryable === undefined || typeof candidate.retryable === 'boolean');
}

export function publicApiErrorFromDto(status: number, payload: ApiErrorDto, requestId?: string) {
  return new PublicApiError({
    code: payload.code,
    status,
    message: payload.message,
    retryable: payload.retryable ?? retryableStatus(status),
    requestId: payload.requestId || requestId,
    details: payload.details,
  });
}

function errorLike(value: unknown): value is { name?: unknown; code?: unknown; message?: unknown; requestId?: unknown; retryable?: unknown; details?: unknown } {
  return Boolean(value) && typeof value === 'object';
}

export function normalizeUnknownError(error: unknown): PublicApiError {
  if (error instanceof PublicApiError) return error;
  if (isApiErrorDto(error)) return publicApiErrorFromDto(500, error);
  if (errorLike(error) && typeof error.code === 'string') {
    return new PublicApiError({
      code: error.code,
      message: typeof error.message === 'string' ? error.message : undefined,
      retryable: error.retryable === true,
      requestId: typeof error.requestId === 'string' ? error.requestId : undefined,
      details: error.details,
      cause: error,
    });
  }
  return new PublicApiError({ code: 'INTERNAL_ERROR', cause: error });
}

export type UserErrorContext =
  | 'create-product-profile'
  | 'load-product-profile'
  | 'update-product'
  | 'regenerate-product-profile'
  | 'regenerate-product-profile-after-save'
  | 'confirm-product-profile'
  | 'retry-product-profile'
  | 'load-creative-setup'
  | 'save-creative-setup'
  | 'confirm-creative-setup'
  | 'load-creative-angles'
  | 'generate-creative-angles'
  | 'confirm-creative-angle'
  | 'unexpected-ui';

export interface UserFacingError {
  title: string;
  message: string;
  retryable: boolean;
  requestId?: string;
  actionLabel?: string;
}

const genericMessages: Record<string, string> = {
  ANGLE_GENERATION_ACTIVE: 'Đã có công việc tạo góc nội dung đang hoạt động. Vui lòng chờ hoặc thử lại cùng công việc.',
  CREATIVE_SETUP_NOT_CONFIRMED: 'Thiết lập creative chưa được xác nhận. Vui lòng xác nhận ở Bước 3 trước khi tạo góc nội dung.',
  ANGLE_NOT_CONFIRMABLE: 'Góc nội dung này không còn có thể xác nhận. Vui lòng tải lại bộ đề xuất mới nhất.',
  ANGLE_CONTEXT_STALE: 'Hồ sơ hoặc thiết lập đã thay đổi. Vui lòng tạo bộ góc nội dung mới từ dữ liệu đã xác nhận.',
  AI_ANGLE_GROUNDING_INVALID: 'Đề xuất chưa đáp ứng yêu cầu bằng chứng và an toàn. Vui lòng kiểm tra hồ sơ sản phẩm và thử lại.',
  NETWORK_ERROR: 'Không thể kết nối tới máy chủ. Vui lòng kiểm tra kết nối và thử lại.',
  SERVER_UNAVAILABLE: 'Máy chủ hiện chưa phản hồi. Vui lòng thử lại sau.',
  TIMEOUT: 'Yêu cầu mất quá nhiều thời gian. Vui lòng thử lại.',
  REQUEST_ABORTED: 'Yêu cầu đã được hủy. Bạn có thể thử lại.',
  BAD_RESPONSE: 'Máy chủ trả về dữ liệu không hợp lệ. Vui lòng thử lại.',
  INVALID_JSON_RESPONSE: 'Máy chủ trả về dữ liệu không hợp lệ. Vui lòng thử lại.',
  EMPTY_ERROR_RESPONSE: 'Máy chủ chưa thể hoàn tất yêu cầu. Vui lòng thử lại.',
  VALIDATION_ERROR: 'Một số thông tin chưa hợp lệ. Vui lòng kiểm tra lại.',
  INVALID_JSON: 'Dữ liệu gửi lên chưa đúng định dạng. Vui lòng kiểm tra lại.',
  JSON_REQUIRED: 'Dữ liệu gửi lên chưa đúng định dạng. Vui lòng thử lại.',
  BODY_TOO_LARGE: 'Dữ liệu gửi lên quá lớn. Vui lòng rút gọn và thử lại.',
  UNAUTHORIZED: 'Phiên làm việc không còn hợp lệ. Vui lòng tải lại trang.',
  NOT_FOUND: 'Không tìm thấy dữ liệu bạn cần. Vui lòng tải lại trang.',
  PROFILE_NOT_CONFIRMED: 'Hồ sơ sản phẩm chưa được xác nhận. Vui lòng xác nhận Hồ sơ sản phẩm ở Bước 2 trước khi thiết lập creative.',
  SETUP_NOT_CONFIRMABLE: 'Bản thiết lập này không còn là bản nháp mới nhất. Vui lòng tải lại trang trước khi xác nhận.',
  IDEMPOTENCY_KEY_REQUIRED: 'Yêu cầu chưa hợp lệ. Vui lòng thử lại.',
  IDEMPOTENCY_CONFLICT: 'Yêu cầu này đã được xử lý với dữ liệu khác. Vui lòng tải lại trang.',
  JOB_NOT_RETRYABLE: 'Công việc này không còn có thể thử lại.',
  JOB_NOT_CANCELLABLE: 'Công việc này không còn có thể hủy.',
  AI_SCHEMA_INVALID: 'Chưa thể phân tích sản phẩm. Vui lòng kiểm tra thông tin và thử lại.',
  AI_OUTPUT_MALFORMED: 'Chưa thể phân tích sản phẩm. Vui lòng thử lại.',
  AI_PROVIDER_ERROR: 'Dịch vụ phân tích đang gián đoạn. Vui lòng thử lại sau.',
  AI_PROVIDER_CONFIGURATION: 'Dịch vụ phân tích hiện chưa sẵn sàng. Vui lòng thử lại sau.',
  AI_TEMPORARY_FAILURE: 'Dịch vụ phân tích đang gián đoạn. Vui lòng thử lại.',
  PRODUCT_PROFILE_GENERATION_FAILED: 'Chưa thể phân tích sản phẩm. Vui lòng thử lại.',
};

const contextFallbacks: Record<UserErrorContext, { title: string; message: string }> = {
  'load-creative-angles': { title: 'Chưa thể tải góc nội dung', message: 'Chưa thể tải dữ liệu góc nội dung. Vui lòng thử lại.' },
  'generate-creative-angles': { title: 'Chưa thể tạo góc nội dung', message: 'Chưa thể tạo bộ đề xuất. Vui lòng kiểm tra hồ sơ và thiết lập, rồi thử lại.' },
  'confirm-creative-angle': { title: 'Chưa thể xác nhận góc nội dung', message: 'Góc nội dung chưa được xác nhận. Vui lòng tải lại dữ liệu và thử lại.' },
  'create-product-profile': { title: 'Chưa thể tạo hồ sơ', message: 'Chưa thể lưu sản phẩm và bắt đầu phân tích. Vui lòng thử lại.' },
  'load-product-profile': { title: 'Chưa thể tải hồ sơ', message: 'Chưa thể tải Hồ sơ sản phẩm. Vui lòng thử lại.' },
  'update-product': { title: 'Chưa thể cập nhật', message: 'Chưa thể cập nhật thông tin sản phẩm. Vui lòng thử lại.' },
  'regenerate-product-profile': { title: 'Chưa thể tạo lại hồ sơ', message: 'Thông tin chưa được dùng để tạo Hồ sơ sản phẩm mới. Vui lòng thử lại.' },
  'regenerate-product-profile-after-save': { title: 'Đã lưu một phần', message: 'Thông tin sản phẩm đã được lưu, nhưng chưa thể tạo Hồ sơ sản phẩm mới. Vui lòng thử lại.' },
  'confirm-product-profile': { title: 'Chưa thể xác nhận', message: 'Chưa thể xác nhận Hồ sơ sản phẩm. Vui lòng thử lại.' },
  'retry-product-profile': { title: 'Chưa thể thử lại', message: 'Chưa thể khởi động lại quá trình phân tích. Vui lòng thử lại sau.' },
  'load-creative-setup': { title: 'Chưa thể tải thiết lập creative', message: 'Chưa thể tải dữ liệu thiết lập creative. Vui lòng thử lại.' },
  'save-creative-setup': { title: 'Chưa thể lưu thiết lập', message: 'Chưa thể lưu thiết lập creative. Vui lòng thử lại.' },
  'confirm-creative-setup': { title: 'Chưa thể xác nhận thiết lập', message: 'Chưa thể xác nhận thiết lập creative. Vui lòng thử lại.' },
  'unexpected-ui': { title: 'ReCut gặp sự cố', message: 'Màn hình chưa thể hiển thị. Vui lòng tải lại trang.' },
};

export function toUserFacingError(error: unknown, context: UserErrorContext): UserFacingError {
  const normalized = normalizeUnknownError(error);
  const fallback = contextFallbacks[context];
  const angleAiError = context === 'generate-creative-angles' && normalized.code.startsWith('AI_');
  const contextMessage = angleAiError
    ? normalized.code === 'AI_PROVIDER_ERROR' ? 'Dịch vụ tạo góc nội dung đang gián đoạn. Bạn có thể thử lại cùng công việc.'
      : 'Đề xuất chưa đáp ứng yêu cầu cấu trúc hoặc bằng chứng. Vui lòng kiểm tra hồ sơ và tạo lại.'
    : context === 'regenerate-product-profile-after-save'
    ? fallback.message
    : genericMessages[normalized.code] ?? fallback.message;
  return {
    title: fallback.title,
    message: contextMessage,
    retryable: normalized.retryable,
    ...(normalized.requestId ? { requestId: normalized.requestId } : {}),
    ...(normalized.retryable ? { actionLabel: 'Thử lại' } : {}),
  };
}

export function supportReference(error: UserFacingError): string | undefined {
  return error.requestId ? `Mã hỗ trợ: ${error.requestId}` : undefined;
}
