import type { DesignCampaignDto } from '../../../../api/design-generation';

export type LiveCoverageTier = 'BASIC' | 'ENHANCED' | 'RICH';

export interface LiveQualityAdvisory {
  readonly id: string;
  readonly message: string;
}

export interface LiveHardConstraint {
  readonly role: string;
  readonly reason: string;
  readonly message: string;
}

export interface LiveReferenceGuidance {
  readonly coverageTier: LiveCoverageTier;
  readonly coverageLabel: string;
  readonly coverageDescription: string;
  readonly hardConstraints: readonly LiveHardConstraint[];
  readonly advisories: readonly LiveQualityAdvisory[];
  readonly hasPackagingFallback: boolean;
  readonly hasTextureBlocker: boolean;
}

const ROLE_LABELS: Readonly<Record<string, string>> = {
  hero: 'Ảnh chủ đạo',
  packaging: 'Ảnh bao bì',
  lifestyle: 'Ảnh đời sống',
  artistic: 'Ảnh nghệ thuật',
  texture: 'Ảnh kết cấu',
};

function describeIneligibleReason(role: string, reason: string): string {
  const roleLabel = ROLE_LABELS[role] ?? role;
  if (reason === 'MISSING_TEXTURE') {
    return `${roleLabel}: cần bổ sung ít nhất 1 ảnh chụp cận kết cấu sản phẩm, hoặc chọn gói ảnh không bao gồm mục kết cấu.`;
  }
  if (reason === 'NO_IDENTITY_REFERENCE') {
    return `${roleLabel}: cần ít nhất 1 ảnh sản phẩm chính rõ nét đã được xác nhận.`;
  }
  if (reason === 'MISSING_PACKAGING') {
    return `${roleLabel}: chưa có ảnh hộp/bao bì được xác minh trong bộ ảnh sản phẩm.`;
  }
  if (reason === 'MISSING_SCALE') {
    return `${roleLabel}: cần bổ sung ảnh có tỉ lệ cầm tay để tạo bố cục này.`;
  }
  if (reason === 'PREVIEW_PENDING') {
    return `${roleLabel}: cần hoàn tất xác nhận thông tin sản phẩm ở bước 01 trước.`;
  }
  if (reason === 'WORKER_CAPABILITY') {
    return `${roleLabel}: bộ ảnh hiện tại vượt giới hạn kích thước hoặc dung lượng của dịch vụ tạo ảnh.`;
  }
  return `${roleLabel}: chưa đủ điều kiện tạo ảnh với bộ ảnh hiện tại.`;
}

function buildLiveAdvisories(
  uploadedCount: number,
  coverageTier: LiveCoverageTier,
  hasPackagingFallback: boolean,
): LiveQualityAdvisory[] {
  const advisories: LiveQualityAdvisory[] = [];
  if (uploadedCount <= 1) {
    advisories.push({
      id: 'single-image-ready',
      message:
        'Bạn có thể bắt đầu tạo ảnh ngay với 1 ảnh sản phẩm hiện tại. Thêm các góc chụp khác là tùy chọn và có thể giúp cải thiện độ nhất quán dáng chai và nhãn.',
    });
  } else if (coverageTier === 'BASIC') {
    advisories.push({
      id: 'unclassified-secondary',
      message:
        'Các ảnh phụ chưa được phân loại tự động bằng VLM; hệ thống không tự động coi số lượng ảnh là bằng chứng bao bì hay kết cấu.',
    });
  }
  advisories.push({
    id: 'hand-free-lifestyle',
    message:
      'Chưa có ảnh tham chiếu tỉ lệ bàn tay — ảnh Lifestyle sẽ sử dụng bố cục đặt bàn không tay (hand-free).',
  });
  if (hasPackagingFallback) {
    advisories.push({
      id: 'packaging-fallback-note',
      message:
        'Chưa có ảnh bao bì được xác minh — hệ thống không tự tạo hộp bán lẻ và sẽ thay bằng Ảnh chủ đạo thay thế (Alternate Hero) khi bạn xác nhận.',
    });
  }
  return advisories;
}

/**
 * Derives qualitative reference coverage, non-blocking quality advisories,
 * and server-authoritative hard constraints from `DesignCampaignDto` without
 * fabricating confidence percentages or inferring semantic certainty from raw image counts.
 */
export function deriveLiveReferenceGuidance(
  campaign: DesignCampaignDto | null,
  uploadedCount: number,
): LiveReferenceGuidance {
  const assignments = campaign?.eligibility.assignments ?? [];
  const packagingAssignment = assignments.find(item => item.requestedRole === 'packaging');
  const textureAssignment = assignments.find(item => item.requestedRole === 'texture');

  const hasVerifiedPackaging = packagingAssignment?.status === 'ELIGIBLE';
  const hasVerifiedTexture = textureAssignment?.status === 'ELIGIBLE';
  const hasPackagingFallback = packagingAssignment?.status === 'FALLBACK';
  const hasTextureBlocker = textureAssignment?.status === 'INELIGIBLE';

  const coverageTier: LiveCoverageTier = hasVerifiedPackaging && hasVerifiedTexture
    ? 'RICH'
    : hasVerifiedPackaging || hasVerifiedTexture
      ? 'ENHANCED'
      : 'BASIC';

  const coverageLabel = coverageTier === 'RICH'
    ? 'Độ phủ tham chiếu: Phong phú'
    : coverageTier === 'ENHANCED'
      ? 'Độ phủ tham chiếu: Mở rộng'
      : 'Độ phủ tham chiếu: Cơ bản';

  const coverageDescription = coverageTier === 'RICH'
    ? 'Đã có bằng chứng xác minh cho sản phẩm, bao bì và kết cấu.'
    : coverageTier === 'ENHANCED'
      ? 'Đã có ảnh danh tính chính cùng một số bằng chứng vai trò chuyên biệt.'
      : 'Đã có ảnh danh tính sản phẩm chính để tạo ảnh; các góc chụp và ảnh chuyên biệt bổ sung là tùy chọn.';

  const hardConstraints: LiveHardConstraint[] = assignments
    .filter((item): item is Extract<typeof item, { status: 'INELIGIBLE' }> => item.status === 'INELIGIBLE')
    .map(item => ({
      role: item.requestedRole,
      reason: item.reason,
      message: describeIneligibleReason(item.requestedRole, item.reason),
    }));

  return {
    coverageTier,
    coverageLabel,
    coverageDescription,
    hardConstraints,
    advisories: buildLiveAdvisories(uploadedCount, coverageTier, hasPackagingFallback),
    hasPackagingFallback,
    hasTextureBlocker,
  };
}
