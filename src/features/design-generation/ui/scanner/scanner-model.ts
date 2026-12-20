import type { DesignJobDto } from '@/api/design-generation';

export type ScannerLifecycleMode = 'PREPARING' | 'QUEUED' | 'RUNNING' | 'CANCEL_PENDING';

export interface ScannerPresentationState {
  readonly mode: ScannerLifecycleMode;
  readonly statusTitle: string;
  readonly statusBarText: string;
  readonly subNotice: string | null;
  readonly animateScan: boolean;
  readonly canCancel: boolean;
  readonly isSimulated: boolean;
}

export interface AnalysisScopeItem {
  readonly id: string;
  readonly label: string;
}

/**
 * Scope items strictly aligned with verified ReCut VLM Product Understanding capabilities.
 * Never marked individually completed via frontend timers.
 */
export const ANALYSIS_SCOPE_ITEMS: readonly AnalysisScopeItem[] = [
  { id: 'brand-product', label: 'Nhận diện thương hiệu và sản phẩm' },
  { id: 'label-reading', label: 'Đọc thông tin trên nhãn' },
  { id: 'visual-traits', label: 'Nhận diện đặc điểm hình ảnh' },
  { id: 'shape-packaging', label: 'Phân tích hình dáng và bao bì' },
  { id: 'profile-synthesis', label: 'Tổng hợp hồ sơ sản phẩm' },
];

export type ScannerJobView = Pick<DesignJobDto, 'id' | 'state' | 'simulated' | 'updatedAt'>;

export function deriveScannerPresentation(input: {
  readonly job?: ScannerJobView | null;
  readonly referenceCount: number;
  readonly isPollingError?: boolean;
}): ScannerPresentationState {
  const count = Math.max(0, input.referenceCount);
  const countLabel = count > 0 ? `${count} ảnh tham chiếu` : 'ảnh tham chiếu';
  const state = input.job?.state;
  const isSimulated = Boolean(input.job?.simulated);

  if (state === 'CANCEL_PENDING') {
    return {
      mode: 'CANCEL_PENDING',
      statusTitle: 'Đang hủy phân tích…',
      statusBarText: 'Đang chờ xác nhận hủy phân tích từ máy chủ…',
      subNotice: input.isPollingError
        ? 'Tạm mất kết nối cập nhật — đang tiếp tục kiểm tra trạng thái hủy.'
        : null,
      animateScan: false,
      canCancel: false,
      isSimulated,
    };
  }

  if (state === 'QUEUED') {
    return {
      mode: 'QUEUED',
      statusTitle: 'Đang chờ xử lý…',
      statusBarText: count > 2
        ? `Đang xếp hàng phân tích ảnh đại diện từ ${countLabel}…`
        : `Đang xếp hàng phân tích ${countLabel}…`,
      subNotice: input.isPollingError
        ? 'Tạm mất kết nối cập nhật — yêu cầu của bạn vẫn đang chờ trên máy chủ.'
        : 'Yêu cầu đã được tiếp nhận và đang chờ hệ thống bắt đầu phân tích.',
      animateScan: false,
      canCancel: true,
      isSimulated,
    };
  }

  if (state === 'RUNNING') {
    return {
      mode: 'RUNNING',
      statusTitle: 'Đang phân tích ảnh đại diện…',
      statusBarText: count > 2
        ? `Đang phân tích ảnh đại diện từ ${countLabel}…`
        : `Đang phân tích ${countLabel}…`,
      subNotice: input.isPollingError
        ? 'Tạm mất kết nối cập nhật — tác vụ trên máy chủ không bị hủy.'
        : null,
      animateScan: true,
      canCancel: true,
      isSimulated,
    };
  }

  // Preparing / initial submission before first job status arrives
  return {
    mode: 'PREPARING',
    statusTitle: 'Đang chuẩn bị…',
    statusBarText: count > 2
      ? `Đang chọn ảnh đại diện từ ${countLabel}…`
      : `Đang gửi ${countLabel} tới ReCut AI…`,
    subNotice: null,
    animateScan: false,
    canCancel: false,
    isSimulated,
  };
}
