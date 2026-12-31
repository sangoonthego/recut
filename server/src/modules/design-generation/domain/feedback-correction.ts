/**
 * Pure domain module for RECUT-DG-FEEDBACK-GUIDED-REGEN-01:
 * Deterministic Vietnamese & English Structured Feedback Interpreter for
 * Controlled Image Regeneration.
 *
 * Strictly pure functions: zero DB, HTTP, provider, filesystem, or generated-transport imports.
 * Never concatenates raw user text into generation prompts.
 */

import type { AdaptiveSubjectType } from './adaptive-planning';
import {
  buildProductAttributeAnchorSpec,
  type EvidenceAttributeInput,
} from './evidence-conditioned-compiler';

export const FEEDBACK_CORRECTION_SPEC_VERSION = 'feedback-correction.v1' as const;

export const SUPPORTED_FEEDBACK_DEFECT_CATEGORIES = [
  'EXTRA_OR_DUPLICATE_PART',
  'WRONG_OBJECT_COUNT',
  'COLOR_OR_MATERIAL_DRIFT',
  'UNNATURAL_HAND_POSE',
  'LABEL_OCCLUSION_OR_DISTORTION',
  'UNWANTED_BACKGROUND_PROP',
] as const;

export type FeedbackDefectCategory = (typeof SUPPORTED_FEEDBACK_DEFECT_CATEGORIES)[number];

export type FeedbackPackagingState = 'OPEN_DISPENSING' | 'CLOSED_INTACT' | 'UNSPECIFIED';

export type FeedbackRejectionCode =
  | 'EMPTY_OR_TOO_VAGUE'
  | 'MULTIPLE_INTERVENTIONS_REQUESTED'
  | 'CONFLICTS_WITH_LOCKED_IDENTITY'
  | 'CONFLICTS_WITH_CONCEPT'
  | 'INSUFFICIENT_EVIDENCE'
  | 'UNSUPPORTED_FEEDBACK';

export interface StructuredFeedbackCorrection {
  readonly schemaVersion: typeof FEEDBACK_CORRECTION_SPEC_VERSION;
  readonly category: FeedbackDefectCategory;
  readonly normalizedInput: string;
  readonly targetPart: string;
  readonly packagingStatePreserved: FeedbackPackagingState;
  readonly summaryVi: string;
  readonly correctiveClauseEn: string;
  readonly anchorParagraph0En: string | null;
  readonly conflictPatternsToResolve: readonly string[];
  readonly sourceObservationIds: readonly string[];
  readonly sourceFactIds: readonly string[];
}

export interface FeedbackInterpretationSuccess {
  readonly ok: true;
  readonly correction: StructuredFeedbackCorrection;
}

export interface FeedbackInterpretationFailure {
  readonly ok: false;
  readonly code: FeedbackRejectionCode;
  readonly messageVi: string;
  readonly matchedCategories: readonly FeedbackDefectCategory[];
}

export type FeedbackInterpretationResult =
  | FeedbackInterpretationSuccess
  | FeedbackInterpretationFailure;

export const FEEDBACK_CATEGORY_LABELS_VI: Record<FeedbackDefectCategory, string> = {
  EXTRA_OR_DUPLICATE_PART: 'Dư hoặc lặp bộ phận sản phẩm',
  WRONG_OBJECT_COUNT: 'Sai số lượng sản phẩm',
  COLOR_OR_MATERIAL_DRIFT: 'Sai lệch màu sắc hoặc chất liệu sản phẩm',
  UNNATURAL_HAND_POSE: 'Tư thế bàn tay hoặc ngón tay chưa tự nhiên',
  LABEL_OCCLUSION_OR_DISTORTION: 'Nhãn hoặc logo bị che khuất / biến dạng',
  UNWANTED_BACKGROUND_PROP: 'Đạo cụ hoặc vật thể thừa ở bối cảnh',
};

export const FEEDBACK_EXECUTION_DISCLOSURE_VI =
  'Hệ thống sẽ tạo lại ảnh từ cùng seed và ảnh sản phẩm gốc với hướng dẫn prompt có kiểm soát (không phải chỉnh sửa trực tiếp từng điểm ảnh trên ảnh cũ).';

/**
 * Strips Vietnamese diacritics and normalizes whitespace/case for deterministic matching.
 */
export function normalizeFeedbackText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

interface DefectRule {
  readonly category: FeedbackDefectCategory;
  readonly patterns: readonly RegExp[];
}

const DEFECT_RULES: readonly DefectRule[] = [
  {
    category: 'EXTRA_OR_DUPLICATE_PART',
    patterns: [
      /\b(?:du|thua|lap|trung|2|hai|nhieu|them|bay|lo lung)\s+(?:cai\s+)?(?:nap|ong nho giot|ong hut|dropper|pipette|voi|dau bom|dau xit)\b/i,
      /\b(?:nap|ong nho giot|dropper|pipette|voi|dau bom)\b[^.,;]{0,28}\b(?:du|thua|bi lap|bi trung|roi thua|lo lung|bay|xuat hien 2|co 2|hai cai)\b/i,
      /\b(?:extra|duplicate|redundant|floating|detached|double|two|second|multiple|unwanted)\s+(?:serum\s+)?(?:cap|caps|lid|lids|dropper|droppers|pipette|pipettes|nozzle|pump|applicator|top)\b/i,
      /\b(?:cap|dropper|pipette|lid|nozzle|pump)\b[^.,;]{0,24}\b(?:duplicated|doubled|extra|floating|repeated)\b/i,
    ],
  },
  {
    category: 'WRONG_OBJECT_COUNT',
    patterns: [
      /\b(?:du|thua|lap|trung|2|hai|3|ba|nhieu|nhan doi|nhan ban)\s+(?:cai\s+)?(?:chai|lo|san pham|hop|tuyp|hu|bo san pham|chai serum|lo serum)\b/i,
      /\b(?:chai|lo|san pham|hop|tuyp|hu)\b[^.,;]{0,28}\b(?:bi du|bi thua|bi lap|bi trung|nhan doi|xuat hien 2|co 2|hai chai|hai lo)\b/i,
      /\b(?:extra|duplicate|double|two|multiple|second|redundant|wrong\s+count|wrong\s+number)\s+(?:serum\s+)?(?:bottle|bottles|product|products|container|containers|jar|jars|tube|tubes|box|boxes|packaging)\b/i,
      /\b(?:bottle|product|container|jar|tube)\b[^.,;]{0,24}\b(?:duplicated|doubled|repeated|cloned)\b/i,
      /\bwrong\s+object\s+count\b/i,
    ],
  },
  {
    category: 'COLOR_OR_MATERIAL_DRIFT',
    patterns: [
      /\b(?:sai|lech|khong dung|bi sai|nga|nhiem|doi|khac)\s+(?:mau|mau sac|chat lieu|be mat|anh kim|kim loai)\b/i,
      /\b(?:mau|mau sac|chat lieu)\s+(?:cua\s+)?(?:chai|than chai|nap|nhan|san pham|hop|tuyp|tinh chat)\b[^.,;]{0,28}\b(?:sai|lech|khong dung|bi sai|nga|nhiem|khac|toi|sang|duc|anh kim|kim loai)\b/i,
      /\b(?:nap|than chai|chai|vo chai|san pham)\b[^.,;]{0,24}\b(?:bi nga mau|nhiem mau|nhiem anh kim|bi anh kim|bi kim loai|sai mau|lech mau|sai chat lieu)\b/i,
      /\b(?:wrong|incorrect|inaccurate|drifted|mismatched|off|shifted)\s+(?:product\s+|bottle\s+|cap\s+|label\s+)?(?:color|colour|tone|tint|shade|material|finish|texture)\b/i,
      /\b(?:color|colour|material)\s+(?:drift|mismatch|cast|tint|error|wrong|incorrect)\b/i,
      /\b(?:metallic\s+tint|metallic\s+cast|wrong\s+metallic)\b/i,
    ],
  },
  {
    category: 'UNNATURAL_HAND_POSE',
    patterns: [
      /\b(?:ngon tay|ban tay|co tay|tu the tay|cach cam)\b[^.,;]{0,30}\b(?:chua tu nhien|khong tu nhien|bi meo|bi loi|di dang|ky la|du|thua|thieu|xau|cung|lech)\b/i,
      /\b(?:du|thua|thieu|loi|meo)\s+(?:ngon tay|ban tay)\b/i,
      /\b(?:cam chai|cam nap|cam ong nho giot|cam san pham)\b[^.,;]{0,24}\b(?:chua tu nhien|khong tu nhien|bi loi|ky la|sai)\b/i,
      /\b(?:unnatural|weird|distorted|awkward|deformed|malformed|broken|bad)\s+(?:hand|hands|finger|fingers|grip|hand\s+pose|anatomy)\b/i,
      /\b(?:extra|missing|too\s+many|six)\s+fingers?\b/i,
      /\b(?:hand|finger)\s+(?:distortion|anatomy|defect|error|pose\s+issue)\b/i,
    ],
  },
  {
    category: 'LABEL_OCCLUSION_OR_DISTORTION',
    patterns: [
      /\b(?:nhan|logo|chu tren nhan|ten thuong hieu|ten san pham|chu in)\b[^.,;]{0,30}\b(?:bi che|che mat|che khuat|bi meo|bi mo|mo nhoe|sai chu|loi chu|bien dang|bi lech|khong ro|bi nguoc|mat chu|nhoe|cat mat)\b/i,
      /\b(?:che|che mat|che khuat|lam mo|bien dang|sai|loi)\s+(?:mat\s+)?(?:nhan|logo|chu tren nhan|ten san pham|ten thuong hieu)\b/i,
      /\b(?:label|logo|typography|text\s+on\s+(?:the\s+)?(?:label|bottle)|brand\s+name)\b[^.,;]{0,28}\b(?:occluded|covered|obscured|blocked|distorted|warped|blurry|unreadable|garbled|cut\s+off|misspelled|wrong|corrupted)\b/i,
      /\b(?:finger|hand|prop)\s+(?:covering|blocking|occluding)\s+(?:the\s+)?(?:label|logo)\b/i,
    ],
  },
  {
    category: 'UNWANTED_BACKGROUND_PROP',
    patterns: [
      /\b(?:dao cu|vat the|do vat|chi tiet|vat la|phu kien)\b[^.,;]{0,24}\b(?:thua|du|la|khong mong muon|roi|gay nhieu|o nen|trong nen|hau canh)\b/i,
      /\b(?:du|thua|bo|xoa|loai bo)\s+(?:dao cu|vat the|do vat|chi tiet thua|vat la)\b/i,
      /\b(?:nen|hau canh|boi canh)\b[^.,;]{0,24}\b(?:bi roi|nhieu vat thua|co vat la|co do thua|nhieu dao cu thua)\b/i,
      /\b(?:unwanted|extra|stray|distracting|random|cluttered)\s+(?:background\s+)?(?:prop|props|object|objects|item|items|element|elements|clutter|debris)\b/i,
      /\b(?:cluttered|messy|distracting)\s+background\b/i,
      /\bremove\s+(?:background\s+)?(?:clutter|extra\s+props?|unwanted\s+props?)\b/i,
    ],
  },
];

// Requests attempting to mutate locked product identity or inject promotional overlays / unsupported redesigns
const LOCKED_IDENTITY_CONFLICT_PATTERNS: readonly RegExp[] = [
  /\b(?:doi|chuyen|sua|bien|thay|to)\s+(?:mau\s+)?(?:chai|than chai|vo chai|nap|san pham|nhan)\s+(?:sang|thanh)\s+(?:mau\s+)?(?:xanh|do|vang|tim|hong|den|trang|cam|bac|xam|nau|luc|lam)\b/i,
  /\b(?:change|turn|make|recolor|recolour|paint)\s+(?:the\s+)?(?:bottle|cap|dropper|label|packaging|product)\s+(?:color\s+|colour\s+)?(?:to|into)\s+(?:blue|red|green|pink|purple|black|white|gold|silver|yellow|orange|brown)\b/i,
  /\b(?:doi|thay|xoa|bo)\s+(?:logo|ten thuong hieu|nhan hieu|dang chai|hinh dang chai)\b/i,
  /\b(?:change|replace|remove)\s+(?:the\s+)?(?:brand|logo|bottle\s+shape|packaging\s+design)\b/i,
  /\b(?:them|chen|viet)\s+(?:chu|text|gia|khuyen mai|giam gia|sale|voucher|banner|cta)\b/i,
  /\b(?:add|insert|put)\s+(?:promo|promotional|discount|sale|price|marketing)\s+(?:text|overlay|badge|banner)\b/i,
];

const OUT_OF_SCOPE_REDESIGN_PATTERNS: readonly RegExp[] = [
  /\b(?:doi|chuyen|thay)\s+(?:phong cach|theme|concept|y tuong|mau nen khac han|nguoi mau khac)\b/i,
  /\b(?:change|switch)\s+(?:the\s+)?(?:theme|art\s+direction|entire\s+concept|style)\b/i,
];

const VAGUE_ONLY_PATTERNS: readonly RegExp[] = [
  /^(?:lam\s+)?(?:dep|tot|net|sang|chuyen nghiep|xin|khac|toi uu|chinh|sua|fix|improve|better|nicer|prettier|cleaner|more\s+aesthetic|make\s+it\s+better|try\s+again|regenerate)(?:\s+(?:hon|lai|chut|nhe|di|nua|please|pls|again)){0,3}[.!?]*$/i,
];

const OPEN_BOTTLE_PROMPT_PATTERN =
  /\b(?:open\s+neck|detached\s+(?:white\s+)?dropper|dispens(?:e|ing)\s+(?:serum|drops?|liquid)|poised\s+(?:directly\s+)?above\s+(?:the\s+)?(?:open\s+)?(?:bottle|neck)|dropper\s+ready|holding\s+(?:the\s+)?(?:detached\s+)?(?:white\s+)?dropper|two\s+hands?\s+(?:perform|holding|dispensing))\b/i;

const CLOSED_BOTTLE_PROMPT_PATTERN =
  /\b(?:closed\s+bottle|sealed\s+bottle|cap\s+closed|upright\s+(?:closed\s+)?(?:serum\s+)?bottle|standing\s+upright|still\s+life|hero\s+product\s+shot|centered\s+hero)\b/i;

const ENVIRONMENTAL_METAL_CUE_PATTERN =
  /\b(brushed\s+champagne\s+metal|champagne\s+metal|brushed\s+gold\s+metal|chrome\s+accent|silver\s+metal)\b/i;

function detectPackagingState(input: {
  readonly basePrompt: string;
  readonly concept: string;
  readonly creativeIntent: string;
  readonly subjectType: AdaptiveSubjectType;
}): FeedbackPackagingState {
  const corpus = `${input.concept} ${input.creativeIntent} ${input.basePrompt}`;
  if (OPEN_BOTTLE_PROMPT_PATTERN.test(corpus)) {
    return 'OPEN_DISPENSING';
  }
  if (input.subjectType === 'PRODUCT_ONLY' || CLOSED_BOTTLE_PROMPT_PATTERN.test(corpus)) {
    return 'CLOSED_INTACT';
  }
  return 'UNSPECIFIED';
}

function detectExtraPartType(normalized: string): {
  readonly targetPart: string;
  readonly labelVi: string;
  readonly isDropperOrCap: boolean;
} {
  if (/\b(?:dropper|pipette|ong nho giot|ong hut)\b/i.test(normalized)) {
    return { targetPart: 'DROPPER_ASSEMBLY', labelVi: 'nắp / ống nhỏ giọt (dropper)', isDropperOrCap: true };
  }
  if (/\b(?:pump|voi|dau bom|dau xit|nozzle)\b/i.test(normalized)) {
    return { targetPart: 'PUMP_OR_NOZZLE', labelVi: 'đầu bơm / vòi xịt', isDropperOrCap: false };
  }
  return { targetPart: 'CAP_ASSEMBLY', labelVi: 'nắp sản phẩm', isDropperOrCap: true };
}

function detectCountObjectType(normalized: string): { readonly targetPart: string; readonly enNoun: string } {
  if (/\b(?:hop|box)\b/i.test(normalized)) {
    return { targetPart: 'PACKAGING_BOX', enNoun: 'product box' };
  }
  if (/\b(?:hu|jar)\b/i.test(normalized)) {
    return { targetPart: 'PRODUCT_JAR', enNoun: 'product jar' };
  }
  if (/\b(?:tuyp|tube)\b/i.test(normalized)) {
    return { targetPart: 'PRODUCT_TUBE', enNoun: 'product tube' };
  }
  return { targetPart: 'PRODUCT_BOTTLE', enNoun: 'product bottle' };
}

/**
 * Deterministically interprets Vietnamese or English user defect feedback into a bounded
 * `StructuredFeedbackCorrection` validated against confirmed CELR evidence and the
 * source concept. Fails closed for vague, unsupported, multi-intervention, or conflicting input.
 */
export function interpretUserFeedbackForRegeneration(input: {
  readonly userReportedIssue: string | null | undefined;
  readonly basePrompt: string;
  readonly subjectType: AdaptiveSubjectType;
  readonly concept: string;
  readonly creativeIntent: string;
  readonly evidenceAttributes?: readonly EvidenceAttributeInput[];
  /** When true, skips requiring backend CELR attributes (used only for instant client-side preview). */
  readonly previewWithoutEvidence?: boolean;
}): FeedbackInterpretationResult {
  const raw = (input.userReportedIssue ?? '').trim();
  const normalized = normalizeFeedbackText(raw);

  if (!normalized || normalized.length < 4 || VAGUE_ONLY_PATTERNS.some((re) => re.test(normalized))) {
    return {
      ok: false,
      code: 'EMPTY_OR_TOO_VAGUE',
      messageVi:
        'Mô tả vấn đề còn quá chung chung. Hãy nêu rõ một lỗi cụ thể (ví dụ: dư nắp/ống dropper, dư chai sản phẩm, sai màu/chất liệu sản phẩm, tư thế tay chưa tự nhiên, nhãn bị che/méo, hoặc vật thể thừa ở nền).',
      matchedCategories: [],
    };
  }

  // 1) Block requests that conflict with locked product identity or try to inject promo text
  if (LOCKED_IDENTITY_CONFLICT_PATTERNS.some((re) => re.test(normalized))) {
    return {
      ok: false,
      code: 'CONFLICTS_WITH_LOCKED_IDENTITY',
      messageVi:
        'Yêu cầu này xung đột với đặc trưng nhận diện sản phẩm đã khóa (không thể đổi màu gốc, đổi logo/dáng chai hoặc chèn chữ quảng cáo). Nếu muốn báo ảnh bị lệch so với sản phẩm thật, hãy mô tả lỗi sai lệch (ví dụ: "màu thân chai bị lệch so với sản phẩm gốc").',
      matchedCategories: [],
    };
  }

  // 2) Block broad concept/theme redesigns that belong in Step 2
  if (OUT_OF_SCOPE_REDESIGN_PATTERNS.some((re) => re.test(normalized))) {
    return {
      ok: false,
      code: 'CONFLICTS_WITH_CONCEPT',
      messageVi:
        'Yêu cầu thay đổi phong cách hoặc bố cục toàn ảnh vượt ngoài phạm vi hiệu chỉnh có kiểm soát của Bước 3. Hãy quay lại Bước 2 để đổi phong cách hoặc định hướng.',
      matchedCategories: [],
    };
  }

  // 3) Match against the 6 allowlisted defect categories
  const matchedCategories: FeedbackDefectCategory[] = [];
  for (const rule of DEFECT_RULES) {
    if (rule.patterns.some((re) => re.test(normalized))) {
      matchedCategories.push(rule.category);
    }
  }

  if (matchedCategories.length === 0) {
    return {
      ok: false,
      code: 'UNSUPPORTED_FEEDBACK',
      messageVi:
        'Hệ thống chưa hỗ trợ hiệu chỉnh tự động cho mô tả này. Các nhóm vấn đề được hỗ trợ: dư nắp/ống dropper, sai số lượng sản phẩm, sai màu/chất liệu sản phẩm, tư thế tay chưa tự nhiên, nhãn bị che/méo, hoặc đạo cụ thừa ở nền.',
      matchedCategories: [],
    };
  }

  // 4) Enforce ReCut ONE-intervention-per-regeneration invariant
  if (matchedCategories.length > 1) {
    const labels = matchedCategories.map((cat) => FEEDBACK_CATEGORY_LABELS_VI[cat]).join(' + ');
    return {
      ok: false,
      code: 'MULTIPLE_INTERVENTIONS_REQUESTED',
      messageVi: `Mỗi lần tạo lại chỉ áp dụng một điều chỉnh duy nhất để kiểm soát chất lượng. Mô tả hiện chứa nhiều vấn đề cùng lúc (${labels}). Vui lòng chọn một vấn đề cần xử lý trước.`,
      matchedCategories,
    };
  }

  const category = matchedCategories[0]!;
  const packagingState = detectPackagingState({
    basePrompt: input.basePrompt,
    concept: input.concept,
    creativeIntent: input.creativeIntent,
    subjectType: input.subjectType,
  });

  switch (category) {
    case 'EXTRA_OR_DUPLICATE_PART': {
      const part = detectExtraPartType(normalized);
      if (part.isDropperOrCap) {
        if (packagingState === 'OPEN_DISPENSING') {
          return {
            ok: true,
            correction: {
              schemaVersion: FEEDBACK_CORRECTION_SPEC_VERSION,
              category,
              normalizedInput: normalized,
              targetPart: part.targetPart,
              packagingStatePreserved: packagingState,
              summaryVi:
                `Loại bỏ ${part.labelVi} bị dư: giữ đúng bố cục mở nắp/nhỏ giọt gốc với duy nhất một ống nhỏ giọt đang sử dụng, không có nắp thứ hai gắn trên cổ chai hay nắp rơi/lơ lửng thừa.`,
              correctiveClauseEn:
                'Single-assembly integrity: Depict strictly one serum bottle with exactly one dropper assembly in active open-bottle use (the single detached dropper poised above the open neck, with the bottle neck open and no second cap, no closed cap left on the bottle, and no extra or floating dropper anywhere in the frame).',
              anchorParagraph0En:
                'Strictly one bottle with exactly one dropper assembly in open use; no second cap or extra dropper anywhere.',
              conflictPatternsToResolve: ['CLOSED_CAP_CONFLICT'],
              sourceObservationIds: [],
              sourceFactIds: [],
            },
          };
        }
        if (packagingState === 'CLOSED_INTACT') {
          return {
            ok: true,
            correction: {
              schemaVersion: FEEDBACK_CORRECTION_SPEC_VERSION,
              category,
              normalizedInput: normalized,
              targetPart: part.targetPart,
              packagingStatePreserved: packagingState,
              summaryVi:
                `Loại bỏ ${part.labelVi} bị dư: giữ đúng 1 chai sản phẩm với duy nhất một bộ nắp/ống nhỏ giọt nguyên vẹn gắn gọn trên chai, không có nắp hoặc ống dropper thừa tách rời trong khung hình.`,
              correctiveClauseEn:
                'Single-assembly integrity: Depict strictly one intact product bottle with exactly one integrated dropper cap assembly properly fitted on the bottle; eliminate any extra, detached, floating, or duplicate dropper caps or pipettes anywhere in the scene.',
              anchorParagraph0En:
                'Strictly one intact bottle with exactly one dropper cap assembly; no detached, floating, or duplicate cap/dropper anywhere.',
              conflictPatternsToResolve: ['DETACHED_DROPPER_CONFLICT'],
              sourceObservationIds: [],
              sourceFactIds: [],
            },
          };
        }
        return {
          ok: true,
          correction: {
            schemaVersion: FEEDBACK_CORRECTION_SPEC_VERSION,
            category,
            normalizedInput: normalized,
            targetPart: part.targetPart,
            packagingStatePreserved: packagingState,
            summaryVi:
              `Loại bỏ ${part.labelVi} bị dư: đảm bảo duy nhất một bộ nắp/ống nhỏ giọt thuộc về sản phẩm trong khung hình, giữ nguyên trạng thái đóng/mở theo ý tưởng gốc.`,
            correctiveClauseEn:
              'Single-assembly integrity: Depict strictly one complete dropper cap assembly belonging to the single product bottle, preserving the intended packaging state with zero extra, duplicate, or stray caps or droppers anywhere in the frame.',
            anchorParagraph0En:
              'Strictly one complete dropper cap assembly for the single bottle; zero duplicate or extra caps/droppers anywhere.',
            conflictPatternsToResolve: [],
            sourceObservationIds: [],
            sourceFactIds: [],
          },
        };
      }
      return {
        ok: true,
        correction: {
          schemaVersion: FEEDBACK_CORRECTION_SPEC_VERSION,
          category,
          normalizedInput: normalized,
          targetPart: part.targetPart,
          packagingStatePreserved: packagingState,
          summaryVi:
            `Loại bỏ ${part.labelVi} bị dư: chỉ giữ duy nhất một đầu bơm/vòi hoàn chỉnh gắn đúng cấu trúc sản phẩm gốc.`,
          correctiveClauseEn:
            'Single-assembly integrity: Depict strictly one complete dispenser/nozzle assembly fitted naturally on the single product container, with no extra, detached, or duplicate parts anywhere in the scene.',
          anchorParagraph0En:
            'Strictly one complete dispenser assembly on the single container; no duplicate or extra parts anywhere.',
          conflictPatternsToResolve: [],
          sourceObservationIds: [],
          sourceFactIds: [],
        },
      };
    }

    case 'WRONG_OBJECT_COUNT': {
      const obj = detectCountObjectType(normalized);
      return {
        ok: true,
        correction: {
          schemaVersion: FEEDBACK_CORRECTION_SPEC_VERSION,
          category,
          normalizedInput: normalized,
          targetPart: obj.targetPart,
          packagingStatePreserved: packagingState,
          summaryVi:
            'Khóa số lượng sản phẩm: chỉ hiển thị duy nhất 1 đơn vị sản phẩm khớp ảnh tham chiếu, loại bỏ mọi chai/hộp bị nhân đôi hoặc dư thừa.',
          correctiveClauseEn:
            `Strict object count: Depict strictly one single ${obj.enNoun} matching the product references; eliminate any duplicate, cloned, secondary, or extra product units anywhere in the scene.`,
          anchorParagraph0En:
            `Strictly one single ${obj.enNoun} in the entire frame; zero duplicate or extra product units.`,
          conflictPatternsToResolve: [],
          sourceObservationIds: [],
          sourceFactIds: [],
        },
      };
    }

    case 'COLOR_OR_MATERIAL_DRIFT': {
      if (input.previewWithoutEvidence) {
        return {
          ok: true,
          correction: {
            schemaVersion: FEEDBACK_CORRECTION_SPEC_VERSION,
            category,
            normalizedInput: normalized,
            targetPart: 'PRODUCT_COLOR_MATERIAL',
            packagingStatePreserved: packagingState,
            summaryVi:
              'Neo chặt màu sắc và chất liệu sản phẩm đã xác minh từ hồ sơ sản phẩm vào đầu prompt, ngăn nhiễm màu/ánh kim từ bối cảnh.',
            correctiveClauseEn:
              'Color and material fidelity: Preserve the exact verified bottle, cap, and label colors and surface finishes from the product references without color cast or material bleed from the surrounding environment.',
            anchorParagraph0En:
              'Preserve the exact original product colors and surface materials shown in the product references without environmental color cast.',
            conflictPatternsToResolve: [],
            sourceObservationIds: [],
            sourceFactIds: [],
          },
        };
      }

      const colorMaterialAttrs = (input.evidenceAttributes ?? []).filter(
        (a) =>
          a.group === 'color_identity'
          || a.group === 'material_appearance'
          || a.group === 'packaging_anatomy',
      );
      const epaa = buildProductAttributeAnchorSpec({
        evidenceAttributes: colorMaterialAttrs.length > 0 ? colorMaterialAttrs : input.evidenceAttributes,
        basePrompt: input.basePrompt,
      });

      if (epaa.applicability.status !== 'APPLICABLE' || !epaa.spec || !epaa.spec.anchorText) {
        return {
          ok: false,
          code: 'INSUFFICIENT_EVIDENCE',
          messageVi:
            'Chưa có thuộc tính màu sắc hoặc chất liệu sản phẩm đã xác minh trong hồ sơ sản phẩm để hiệu chỉnh màu chính xác. Hãy kiểm tra lại Hồ sơ sản phẩm ở Bước 1.',
          matchedCategories: [category],
        };
      }

      const envMatch = input.basePrompt.match(ENVIRONMENTAL_METAL_CUE_PATTERN);
      const envSeparation = envMatch
        ? ` Keep ${envMatch[1]!.toLowerCase()} strictly confined to background styling props, never transferring onto the product cap or body.`
        : '';

      return {
        ok: true,
        correction: {
          schemaVersion: FEEDBACK_CORRECTION_SPEC_VERSION,
          category,
          normalizedInput: normalized,
          targetPart: 'PRODUCT_COLOR_MATERIAL',
          packagingStatePreserved: packagingState,
          summaryVi:
            `Neo chặt ${epaa.spec.anchoredAttributes.length} đặc điểm màu sắc/chất liệu đã xác minh từ hồ sơ sản phẩm lên đầu prompt để loại bỏ sai lệch màu hoặc nhiễm ánh nền.`,
          correctiveClauseEn:
            `Color and material fidelity: ${epaa.spec.anchorText}${envSeparation}`,
          anchorParagraph0En: epaa.spec.anchorText,
          conflictPatternsToResolve: [],
          sourceObservationIds: epaa.spec.anchoredAttributes.map((a) => a.sourceObservationId),
          sourceFactIds: epaa.spec.anchoredAttributes
            .map((a) => a.sourceFactId)
            .filter((id): id is string => Boolean(id)),
        },
      };
    }

    case 'UNNATURAL_HAND_POSE': {
      if (input.subjectType === 'PRODUCT_ONLY') {
        return {
          ok: false,
          code: 'CONFLICTS_WITH_CONCEPT',
          messageVi:
            'Ý tưởng ảnh này là bố cục chỉ có sản phẩm (không có người mẫu hoặc bàn tay), nên không thể áp dụng điều chỉnh tư thế tay.',
          matchedCategories: [category],
        };
      }

      return {
        ok: true,
        correction: {
          schemaVersion: FEEDBACK_CORRECTION_SPEC_VERSION,
          category,
          normalizedInput: normalized,
          targetPart: 'HUMAN_HAND_ANATOMY',
          packagingStatePreserved: packagingState,
          summaryVi:
            'Chuẩn hóa giải phẫu bàn tay và tư thế cầm sản phẩm tự nhiên (đủ 5 ngón cân đối, điểm tiếp xúc vật lý hợp lý, không che nhãn chính).',
          correctiveClauseEn:
            'Hand anatomy refinement: Render anatomically natural human hands with five properly proportioned fingers and physically plausible, relaxed grip contact on the product; keep the front label unobstructed and preserve the intended packaging state.',
          anchorParagraph0En:
            'Natural, anatomically accurate hands with five well-proportioned fingers and realistic grip contact.',
          conflictPatternsToResolve: [],
          sourceObservationIds: [],
          sourceFactIds: [],
        },
      };
    }

    case 'LABEL_OCCLUSION_OR_DISTORTION': {
      const labelAttrs = (input.evidenceAttributes ?? []).filter(
        (a) =>
          a.group === 'label_anatomy'
          && a.status === 'OBSERVED'
          && a.decision !== 'REJECT'
          && !a.stale
          && a.visible !== false
          && a.evidenceCount > 0,
      );
      const labelDetails = labelAttrs
        .slice(0, 2)
        .map((a) => a.value.trim())
        .filter(Boolean)
        .join('; ');
      const detailSuffix = labelDetails ? ` Faithfully preserve ${labelDetails}.` : '';

      return {
        ok: true,
        correction: {
          schemaVersion: FEEDBACK_CORRECTION_SPEC_VERSION,
          category,
          normalizedInput: normalized,
          targetPart: 'FRONT_LABEL_AND_LOGO',
          packagingStatePreserved: packagingState,
          summaryVi:
            'Ưu tiên độ sắc nét và góc nhìn trực diện của nhãn chính/logo, không để ngón tay hay đạo cụ che khuất hoặc làm biến dạng chữ in.',
          correctiveClauseEn:
            `Label clarity and unobstructed framing: Keep the product front label and brand logo completely unobstructed by fingers or props, sharply focused, straight, and faithful to the product references without garbled or distorted lettering.${detailSuffix}`,
          anchorParagraph0En:
            'Front product label and logo must remain completely unobstructed, sharp, and faithful to the product references.',
          conflictPatternsToResolve: [],
          sourceObservationIds: labelAttrs.slice(0, 2).map((a) => a.id),
          sourceFactIds: labelAttrs
            .slice(0, 2)
            .map((a) => a.factId)
            .filter((id): id is string => Boolean(id)),
        },
      };
    }

    case 'UNWANTED_BACKGROUND_PROP': {
      return {
        ok: true,
        correction: {
          schemaVersion: FEEDBACK_CORRECTION_SPEC_VERSION,
          category,
          normalizedInput: normalized,
          targetPart: 'BACKGROUND_PROPS',
          packagingStatePreserved: packagingState,
          summaryVi:
            'Tinh giản bối cảnh: loại bỏ đạo cụ và vật thể thừa gây rối nền, giữ bố cục sạch sẽ để làm nổi bật duy nhất sản phẩm chính.',
          correctiveClauseEn:
            'Background restraint: Keep the surrounding backdrop and surface clean, uncluttered, and free of extraneous, stray, or unintended background props so the hero product remains the sole visual focus.',
          anchorParagraph0En:
            'Clean, uncluttered background free of stray or unintended props; keep full focus on the single hero product.',
          conflictPatternsToResolve: [],
          sourceObservationIds: [],
          sourceFactIds: [],
        },
      };
    }
  }
}
