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
  return ({NOT_FOUND:'Tính năng chưa bật trên máy chủ hoặc dữ liệu không còn tồn tại.',REVISION_CONFLICT:'Cấu hình đã được thay đổi. Tải lại để xem revision mới trước khi áp dụng.',CREDENTIAL_STORE_DISABLED:'Kho key chưa sẵn sàng trên máy chủ.',AI_ENDPOINT_BLOCKED:'Base URL không hợp lệ hoặc trỏ tới địa chỉ không được phép.',AI_CAPABILITY_NOT_VERIFIED:'Model cần kiểm tra thành công cho đúng bước trong 24 giờ gần nhất.',AI_REQUEST_IN_DOUBT:'Chưa xác định kết quả request trước. Không tự chạy lại để tránh gửi trùng.',AI_REQUEST_IN_PROGRESS:'Request trước đang được xử lý.',RATE_LIMITED:'Đã đạt giới hạn chạy thử. Vui lòng chờ rồi thử lại.',FORBIDDEN:'Bạn không còn quyền quản trị.'} as Record<string,string>)[code]??'Không thể hoàn tất thao tác. Kiểm tra kết nối và thử lại có chủ đích.';
}
