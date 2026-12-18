export const designSteps = {
  product_understanding: { title: 'Phân tích sản phẩm', description: 'Đọc ảnh, nhãn và bao bì. Cần model hỗ trợ hình ảnh.', type: 'VLM' },
  campaign_planner: { title: 'Lập kế hoạch bộ ảnh', description: 'Lên bố cục và ánh sáng cho từng ảnh theo phong cách đã chọn.', type: 'LLM' },
  marketing_content: { title: 'Viết nội dung quảng cáo', description: 'Tạo tiêu đề, chú thích, lời kêu gọi hành động và hashtag bằng tiếng Việt.', type: 'LLM' },
} as const;
type DesignStep = keyof typeof designSteps;

export const designKeys = Object.keys(designSteps) as DesignStep[];
export const isDesignStep = (step: string): step is DesignStep => Object.prototype.hasOwnProperty.call(designSteps, step);

interface DesignObservation {
  selectionId: string;
  capability: string;
  adapterVersion: string;
  result: string;
  testedAt: string;
}

export function designVerified(checks: Record<DesignStep, DesignObservation | null> | undefined, step: DesignStep, selection: string) {
  const test = checks?.[step];
  return test?.selectionId === selection && test.capability === step && test.adapterVersion === 'managed-design-v1'
    && test.result === 'ok' && Date.parse(test.testedAt) + 86_400_000 > Date.now();
}

export type Capability='product_profile'|'creative_angle'|'control_script';
export const stepLabels:Record<Capability,string>={product_profile:'Sản phẩm',creative_angle:'Creative Angle',control_script:'Control Script'};
export function outcomeLabel(result:string) {
  return ({ok:'Thành công',auth_rejected:'Key bị từ chối',quota_limited:'Hết quota hoặc bị giới hạn',upstream_unavailable:'Nhà cung cấp chưa phản hồi',upstream_invalid:'Danh sách model không hợp lệ',timeout:'Quá thời gian chờ',endpoint_blocked:'Base URL bị chặn',protocol_unsupported:'Giao thức/model chưa phù hợp',output_invalid:'Đầu ra chưa phù hợp với bước'} as Record<string,string>)[result]??'Chưa kiểm tra';
}
export function canBind(model:{capabilityTests:Record<Capability,{result:string;adapterVersion:string;testedAt:string}|null>},capability:Capability) {
  const test=model.capabilityTests[capability];
  return test?.result==='ok' && test.adapterVersion==='managed-openai-v1' && Date.parse(test.testedAt)+86400000>Date.now();
}
export function connectionError(error:unknown) {
  const code=error && typeof error==='object' && 'code' in error?String(error.code):'';
  return ({AI_DEFAULTS_UNAVAILABLE:'Máy chủ chưa cài đặt cấu hình mặc định. Cần kiểm tra migration 0013.',DESIGN_CONFIG_UNAVAILABLE:'Máy chủ chưa cài đặt cấu hình AI cho Thiết kế quảng cáo. Cần kiểm tra migration 0012 và chế độ chạy.',NOT_FOUND:'Tính năng chưa bật trên máy chủ hoặc dữ liệu không còn tồn tại.',REVISION_CONFLICT:'Cấu hình đã được thay đổi. Tải lại để xem revision mới trước khi áp dụng.',CREDENTIAL_STORE_DISABLED:'Kho key chưa sẵn sàng trên máy chủ.',AI_ENDPOINT_BLOCKED:'Base URL không hợp lệ hoặc trỏ tới địa chỉ không được phép.',AI_CAPABILITY_NOT_VERIFIED:'Model cần kiểm tra thành công cho đúng bước trong 24 giờ gần nhất.',AI_REQUEST_IN_DOUBT:'Chưa xác định kết quả request trước. Không tự chạy lại để tránh gửi trùng.',AI_REQUEST_IN_PROGRESS:'Request trước đang được xử lý.',RATE_LIMITED:'Đã đạt giới hạn chạy thử. Vui lòng chờ rồi thử lại.',FORBIDDEN:'Bạn không còn quyền quản trị.'} as Record<string,string>)[code]??'Không thể hoàn tất thao tác. Kiểm tra kết nối và thử lại có chủ đích.';
}
