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
  DESIGN_REVISION_CONFLICT: 'Dữ liệu chiến dịch đã được cập nhật ở phiên khác. Công việc trước đó vẫn được lưu — hãy tải lại để xem bản mới nhất.',
  DESIGN_ANALYSIS_STALE: 'Thông tin hoặc ảnh sản phẩm đã thay đổi sau lần phân tích trước. Dữ liệu bạn nhập vẫn được giữ — hãy phân tích lại sản phẩm.',
  DESIGN_ELIGIBILITY_CHANGED: 'Điều kiện tạo ảnh đã thay đổi theo bộ ảnh hiện tại. Hãy kiểm tra lại các loại ảnh được chọn.',
  DESIGN_JOB_ACTIVE: 'Một tác vụ của chiến dịch đang được xử lý. Vui lòng chờ hoàn tất trước khi gửi yêu cầu mới.',
  DESIGN_ARTIFACT_NOT_ELIGIBLE: 'Phiên bản ảnh này không còn đủ điều kiện sử dụng. Hãy chọn lại ảnh khác trong bộ kết quả.',
  DESIGN_FACT_NOT_PERMITTED: 'Một mục thông tin chưa hợp lệ hoặc chưa đủ bằng chứng. Hãy chỉnh sửa hoặc bỏ qua mục đó rồi xác nhận lại.',
  DESIGN_CONFIRMATION_INCOMPLETE: 'Cần kiểm tra đủ các mục bắt buộc (danh mục phải là Skincare hoặc Cosmetics) trước khi tiếp tục. Thông tin đã chọn vẫn được giữ.',
  DESIGN_REFERENCE_REQUIRED: 'Cần bổ sung ảnh sản phẩm phù hợp cho loại ảnh đã chọn.',
  MEDIA_LIMIT_REACHED: 'Mỗi sản phẩm có tối đa 10 ảnh. Hãy gỡ bớt ảnh không dùng trước khi tải thêm.',
  MEDIA_IN_USE: 'Ảnh này đang được dùng trong lịch sử phân tích nên được giữ lại để bảo toàn dữ liệu.',
  DESIGN_FALLBACK_NOT_ACKNOWLEDGED: 'Hãy đánh dấu xác nhận phương án ảnh thay thế trước khi tạo bộ ảnh.',
  DESIGN_WORKER_OUTCOME_UNKNOWN: 'Chưa xác định được kết quả xử lý của bộ ảnh. Dữ liệu dự án vẫn an toàn — hãy liên hệ người vận hành kiểm tra trước khi tạo lại.',
  DESIGN_BUDGET_EXHAUSTED: 'Đã hết lượt xử lý AI dành cho tác vụ này. Dữ liệu chiến dịch của bạn vẫn được giữ.',
  RATE_LIMITED: 'Dịch vụ AI đã giới hạn số yêu cầu. Dữ liệu chiến dịch của bạn vẫn được giữ — vui lòng thử lại sau.',
  FORBIDDEN: 'Thao tác này không được phép trong phiên hiện tại.',
  DESIGN_WORKER_UNAVAILABLE: 'Dịch vụ tạo ảnh GPU hiện chưa sẵn sàng. Bạn vẫn có thể xem lại sản phẩm, chỉnh phong cách và dữ liệu đã lưu vẫn an toàn — hãy thử tạo ảnh lại sau.',
  DESIGN_CAPABILITY_INVALID_OUTPUT: 'Kết quả phân tích AI chưa đúng định dạng để hiển thị. Ảnh và thông tin bạn nhập vẫn được giữ — hãy thử phân tích lại.',
  DESIGN_INTEGRITY_FAILED: 'Tệp ảnh không khớp phiên bản đã lưu. Hãy tải lại trang để đồng bộ bản mới nhất.',
  AI_PROVIDER_UNAVAILABLE: 'Dịch vụ AI phân tích hiện tạm gián đoạn. Ảnh và thông tin bạn nhập vẫn được giữ — hãy thử lại sau ít phút.',
  AI_UPSTREAM_UNAVAILABLE: 'Dịch vụ AI phân tích hiện tạm gián đoạn. Ảnh và thông tin bạn nhập vẫn được giữ — hãy thử lại sau ít phút.',
  AI_QUOTA_LIMITED: 'Dịch vụ AI đang tạm quá tải. Thông tin bạn nhập vẫn được giữ — vui lòng thử lại sau ít phút.',
  AI_TIMEOUT: 'Phân tích AI phản hồi chậm hơn dự kiến. Ảnh và thông tin của bạn vẫn được giữ — hãy thử lại sau giây lát.',
  VALIDATION_ERROR: 'Một số thông tin nhập chưa hợp lệ. Hãy kiểm tra lại các trường bắt buộc rồi thử lại.',
  NOT_FOUND: 'Không tìm thấy chiến dịch hoặc bạn không còn quyền truy cập dự án này.',
  UNAUTHORIZED: 'Phiên đăng nhập đã hết hạn hoặc không còn hợp lệ. Hãy đăng nhập lại để tiếp tục.',
  AUTH_UNAVAILABLE: 'Chưa thể xác minh phiên đăng nhập lúc này. Hãy tải lại trang hoặc thử đăng nhập lại.',
  SERVICE_UNAVAILABLE: 'Máy chủ ReCut tạm thời chưa sẵn sàng. Dữ liệu đã lưu vẫn an toàn — hãy bấm Tải lại sau ít giây.',
  SERVER_UNAVAILABLE: 'Không thể kết nối tới máy chủ ReCut. Dữ liệu đã lưu vẫn an toàn — hãy kiểm tra kết nối và bấm Tải lại.',
  NETWORK_ERROR: 'Mất kết nối tới máy chủ. Các thay đổi chưa gửi có thể chưa được lưu — hãy kiểm tra mạng và bấm Tải lại.',
  TIMEOUT: 'Máy chủ phản hồi chậm hơn dự kiến. Hãy bấm Tải lại để kiểm tra trạng thái mới nhất.',
  INTERNAL_ERROR: 'Hệ thống gặp sự cố ngoài dự kiến. Dữ liệu đã lưu trước đó vẫn an toàn — hãy thử lại sau giây lát.',
};

export function designMessage(error: unknown, fallback = 'Không thể hoàn tất yêu cầu lúc này. Dữ liệu đã lưu trước đó vẫn an toàn — vui lòng thử lại.') {
  if (!(error instanceof PublicApiError)) return fallback;
  if (feedback[error.code]) return feedback[error.code];
  if (error.status === 401) return feedback.UNAUTHORIZED;
  if (error.status === 409) return feedback.DESIGN_REVISION_CONFLICT;
  if (error.status === 422) return feedback.VALIDATION_ERROR;
  if (error.status === 503) return feedback.SERVICE_UNAVAILABLE;
  return fallback;
}
