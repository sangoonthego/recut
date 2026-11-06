import { normalizeUnknownError } from '@/api/errors';

const messages: Record<string, string> = {
  PROFILE_NOT_CONFIRMED: 'Hồ sơ sản phẩm chưa được xác nhận.',
  CREATIVE_SETUP_NOT_CONFIRMED: 'Thiết lập creative chưa được xác nhận.',
  CREATIVE_ANGLE_NOT_CONFIRMED: 'Hãy xác nhận một hướng sáng tạo trước khi tạo Script.',
  SCRIPT_GENERATION_ACTIVE: 'Đang có công việc tạo Script. Hãy chờ công việc hiện tại hoàn tất.',
  SCRIPT_CONTEXT_STALE: 'Hồ sơ, thiết lập hoặc hướng sáng tạo đã thay đổi. Hãy tải lại trạng thái hiện tại.',
  SCRIPT_REVISION_CONFLICT: 'Bản Script đã thay đổi ở nơi khác. Nội dung bạn đang sửa vẫn được giữ; hãy kiểm tra bản mới nhất.',
  SCRIPT_NOT_EDITABLE: 'Bản Script này không còn có thể sửa. Hãy tải lại bản hiện tại.',
  SCRIPT_NOT_CONFIRMABLE: 'Bản Script này không còn có thể xác nhận. Hãy tải lại bản hiện tại.',
  JOB_NOT_RETRYABLE: 'Công việc này không còn có thể thử lại.',
  JOB_NOT_CANCELLABLE: 'Công việc này không còn có thể hủy.',
  AI_SCHEMA_INVALID: 'AI chưa tạo được Script đúng cấu trúc. Không có bản nháp mới được lưu.',
  AI_SCRIPT_OUTPUT_INVALID: 'Nội dung AI chưa đáp ứng giới hạn hoặc bằng chứng của Script.',
  AI_PROVENANCE_MISMATCH: 'Thông tin nguồn tạo Script không khớp. Không có bản nháp mới được lưu.',
  AI_PROVIDER_ERROR: 'Dịch vụ tạo Script đang gián đoạn. Kiểm tra trạng thái Job để thử lại.',
  VALIDATION_ERROR: 'Nội dung Script chưa hợp lệ. Hãy kiểm tra cảnh, thời gian, CTA và bằng chứng.',
  NETWORK_ERROR: 'Không thể kết nối máy chủ. Hãy kiểm tra trạng thái đã lưu trước khi gửi lại.',
  TIMEOUT: 'Yêu cầu quá thời gian. Hãy kiểm tra trạng thái đã lưu trước khi gửi lại.',
  BAD_RESPONSE: 'Máy chủ trả dữ liệu không khớp dự án hoặc phiên bản. Hãy tải lại.',
};

export function scriptErrorMessage(error: unknown): string {
  const normalized = normalizeUnknownError(error);
  const message = messages[normalized.code] ?? 'Chưa thể hoàn tất thao tác Script. Hãy tải lại trạng thái và thử lại.';
  return normalized.requestId ? `${message} Mã hỗ trợ: ${normalized.requestId}` : message;
}
