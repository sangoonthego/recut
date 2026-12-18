import { PublicApiError } from '../../../../api/client';

export function makeDesignIdempotencyKey(prefix: string): string {
  return prefix + '_' + crypto.randomUUID().replace(/-/g, '');
}

// Keep a key only for an unresolved intent. A later deliberate action gets a new one.
export function createReplayKeys() {
  const keys = new Map<string, string>();
  return async function execute<T>(intent: unknown, send: (key: string) => Promise<T>): Promise<T> {
    const signature = JSON.stringify(intent);
    const key = keys.get(signature) ?? makeDesignIdempotencyKey('design');
    keys.set(signature, key);
    const result = await send(key);
    keys.delete(signature);
    return result;
  };
}

const feedback: Record<string, string> = {
  DESIGN_REVISION_CONFLICT: 'Dữ liệu đã thay đổi. Kiểm tra bản mới trước khi lưu lại.',
  DESIGN_ANALYSIS_STALE: 'Thông tin hoặc ảnh đã đổi. Hãy phân tích lại sản phẩm.',
  DESIGN_ELIGIBILITY_CHANGED: 'Điều kiện tạo ảnh đã đổi. Kiểm tra lại các vai trò.',
  DESIGN_JOB_ACTIVE: 'Đã có tác vụ đang chạy. Vui lòng chờ cập nhật.',
  DESIGN_ARTIFACT_NOT_ELIGIBLE: 'Phiên bản ảnh không còn đủ điều kiện. Kiểm tra lại ảnh được chọn.',
  DESIGN_FACT_NOT_PERMITTED: 'Thông tin này chưa có đủ bằng chứng để sử dụng.',
  DESIGN_CONFIRMATION_INCOMPLETE: 'Hãy kiểm tra các thông tin bắt buộc và xác nhận từng mục.',
  DESIGN_REFERENCE_REQUIRED: 'Cần bổ sung ảnh tham chiếu phù hợp.',
  DESIGN_FALLBACK_NOT_ACKNOWLEDGED: 'Hãy xác nhận ảnh thay thế trước khi tạo.',
  DESIGN_WORKER_OUTCOME_UNKNOWN: 'Chưa xác định kết quả xử lý. Cần người vận hành kiểm tra trước khi thử lại.',
  DESIGN_BUDGET_EXHAUSTED: 'Đã hết hạn mức xử lý.',
  DESIGN_WORKER_UNAVAILABLE: 'Dịch vụ tạo ảnh tạm thời không khả dụng. Hãy thử lại sau.',
  DESIGN_INTEGRITY_FAILED: 'Tệp không khớp phiên bản đã chọn. Vui lòng tải lại.',
  NOT_FOUND: 'Không tìm thấy dữ liệu hoặc bạn không còn quyền truy cập.',
  UNAUTHORIZED: 'Vui lòng đăng nhập lại.',
  NETWORK_ERROR: 'Mất kết nối. Kiểm tra mạng và thử lại.',
  TIMEOUT: 'Chưa nhận được phản hồi. Hãy thử lại để kiểm tra yêu cầu.',
};

export function designMessage(error: unknown, fallback = 'Không thể hoàn tất yêu cầu. Vui lòng thử lại.') {
  if (!(error instanceof PublicApiError)) return fallback;
  return feedback[error.code] ?? (error.status === 409 ? feedback.DESIGN_REVISION_CONFLICT : fallback);
}
