import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { DesignCampaignDto, DesignDecisionDto } from '@/api/design-generation';
import { LiveFactReview } from '@/features/design-generation/ui/LiveFactReview';
import {
  computeReviewProgress,
  groupProductReviewItems,
} from '@/features/design-generation/ui/review/product-review-model';
import type { LiveArtifactViewState } from '@/features/design-generation/services/live/response-mapper';

type Analysis = NonNullable<DesignCampaignDto['analysis']>;

const SAMPLE_REFS: DesignCampaignDto['references'] = [
  {
    id: 'med-front',
    role: 'hero',
    productId: 'prod-1',
    projectId: 'proj-1',
    mediaType: 'image/jpeg',
    width: 1150,
    height: 1150,
    sizeBytes: 57889,
    originalFilename: 'serum031.jpg',
    sha256: 'a'.repeat(64),
    createdAt: '2026-12-19T08:00:00Z',
  },
  {
    id: 'med-pack',
    role: 'gallery',
    productId: 'prod-1',
    projectId: 'proj-1',
    mediaType: 'image/jpeg',
    width: 800,
    height: 800,
    sizeBytes: 32902,
    originalFilename: 'serum036.jpg',
    sha256: 'b'.repeat(64),
    createdAt: '2026-12-19T08:00:01Z',
  },
];

const SAMPLE_MEDIA_STATES: Record<string, LiveArtifactViewState> = {
  'med-front': { loading: false, objectUrl: 'blob:mock-front' },
  'med-pack': { loading: false, objectUrl: 'blob:mock-pack' },
};

const SAMPLE_ANALYSIS: Analysis = {
  id: 'analysis-1',
  sourceDraftRevision: 5,
  identityDigest: 'c'.repeat(64),
  missingFields: ['materials', 'summary', 'name'], // 'name' duplicates fact f1 and must be deduplicated
  facts: [
    {
      factId: 'f1',
      field: 'name',
      value: 'DISCOLORATION CORRECTING SERUM',
      origin: 'OBSERVED',
      evidence: [
        { mediaId: 'med-front', observation: 'Dòng chữ DISCOLORATION CORRECTING SERUM màu xanh dương trên nhãn vàng.' },
      ],
    },
    {
      factId: 'f2',
      field: 'brand',
      value: 'Good Molecules',
      origin: 'OBSERVED',
      evidence: [
        { mediaId: 'med-front', observation: 'Logo GOOD MOLECULES kèm biểu tượng phân tử ở phía trên nhãn.' },
        { mediaId: 'med-pack', observation: 'Tên thương hiệu GOOD MOLECULES in trên hộp giấy vàng.' },
      ],
    },
    {
      factId: 'f3',
      field: 'category',
      value: 'Skincare',
      origin: 'INFERRED',
      evidence: [],
    },
    {
      factId: 'f4',
      field: 'productType',
      value: 'Serum dưỡng da',
      origin: 'OBSERVED',
      evidence: [
        { mediaId: 'med-front', observation: 'Từ SERUM nổi bật trên thân chai thủy tinh.' },
      ],
    },
    {
      factId: 'f5',
      field: 'container',
      value: 'Chai thủy tinh màu hổ phách',
      origin: 'OBSERVED',
      evidence: [
        { mediaId: 'med-front', observation: 'Chai trụ tròn thủy tinh nâu hổ phách.' },
      ],
    },
    {
      factId: 'f6',
      field: 'colors',
      value: 'Vàng, Trắng, Nâu hổ phách',
      origin: 'OBSERVED',
      evidence: [
        { mediaId: 'med-front', observation: 'Nắp trắng, chai hổ phách, nhãn vàng.' },
      ],
    },
  ],
};

function StatefulReviewHarness({
  analysis = SAMPLE_ANALYSIS,
  mediaStates = SAMPLE_MEDIA_STATES,
  onChangeSpy,
}: {
  analysis?: Analysis;
  mediaStates?: Record<string, LiveArtifactViewState>;
  onChangeSpy?: (next: DesignDecisionDto[]) => void;
}) {
  const [decisions, setDecisions] = useState<DesignDecisionDto[]>([]);
  return (
    <LiveFactReview
      analysis={analysis}
      references={SAMPLE_REFS}
      decisions={decisions}
      change={(next) => {
        onChangeSpy?.(next);
        setDecisions(next);
      }}
      busy={false}
      mediaStates={mediaStates}
    />
  );
}

describe('RECUT-DG-UX-01 Product Intelligence Review', () => {
  afterEach(() => {
    cleanup();
  });
  it('groups facts without duplication or omission and deduplicates missingFields against present facts', () => {
    const groups = groupProductReviewItems(SAMPLE_ANALYSIS);
    expect(groups.map((g) => g.id)).toEqual(['identity', 'visual', 'missing']);
    expect(groups[0].facts.map((f) => f.factId)).toEqual(['f1', 'f2', 'f3', 'f4']);
    expect(groups[1].facts.map((f) => f.factId)).toEqual(['f5', 'f6']);
    // 'name' was in missingFields AND in facts -> must be deduplicated
    expect(groups[2].missingFields).toEqual(['materials', 'summary']);
  });

  it('derives progress exclusively from complete confirmation decisions and never counts missing fields', () => {
    expect(computeReviewProgress(SAMPLE_ANALYSIS, [])).toEqual({
      reviewed: 0,
      total: 6,
      percent: 0,
      complete: false,
    });
    expect(
      computeReviewProgress(SAMPLE_ANALYSIS, [
        { factId: 'f1', action: 'ACCEPT' },
        { factId: 'f2', action: 'CORRECT', value: '   ' }, // empty correction is incomplete
        { factId: 'f3', action: 'REJECT' },
      ]),
    ).toEqual({
      reviewed: 2,
      total: 6,
      percent: 33,
      complete: false,
    });
  });

  it('removes repetitive row provenance labels, has no bulk-accept or upload controls, and distinguishes inferred facts', () => {
    render(<StatefulReviewHarness />);
    const groupsEl = screen.getByTestId('product-review-groups');

    // No repetitive "Quan sát từ ảnh" or source-count column inside attribute rows
    expect(within(groupsEl).queryByText('Quan sát từ ảnh')).toBeNull();
    expect(within(groupsEl).queryByText(/nguồn ảnh/i)).toBeNull();

    // No bulk acceptance button and no file upload input inside review workspace
    const reviewEl = screen.getByTestId('design-fact-review');
    expect(within(reviewEl).queryByText(/Chọn đúng tất cả/i)).toBeNull();
    expect(reviewEl.querySelector('input[type="file"]')).toBeNull();

    // Inferred fact retains concise 'Suy luận' badge while observed facts do not
    const inferredRow = screen.getByTestId('fact-row-f3');
    expect(within(inferredRow).getByText('Suy luận')).toBeTruthy();
    expect(within(screen.getByTestId('fact-row-f1')).queryByText('Suy luận')).toBeNull();

    // Non-editable productType hides edit button while editable brand shows it
    expect(screen.queryByTestId('fact-edit-f4')).toBeNull();
    expect(screen.getByTestId('fact-edit-f2')).toBeTruthy();
  });

  it('selecting a row updates the evidence inspector without mutating confirmation decisions', () => {
    const spy = vi.fn();
    render(<StatefulReviewHarness onChangeSpy={spy} />);

    // Default selection is first fact (f1)
    expect(screen.getByTestId('inspector-selected-value').textContent).toBe('DISCOLORATION CORRECTING SERUM');
    expect(screen.getByTestId('product-review-progress').textContent).toContain('0/6 mục');

    // Select multi-evidence brand fact f2
    fireEvent.click(screen.getByTestId('fact-select-f2'));

    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByTestId('inspector-selected-value').textContent).toBe('Good Molecules');
    expect(screen.getByTestId('inspector-evidence-image').getAttribute('src')).toBe('blob:mock-front');

    // Switch to second supporting image thumbnail
    fireEvent.click(screen.getByTestId('inspector-thumb-1'));
    expect(screen.getByTestId('inspector-evidence-image').getAttribute('src')).toBe('blob:mock-pack');
    expect(screen.getByText(/in trên hộp giấy vàng/i)).toBeTruthy();

    // Select missing attribute 'materials' -> truthful empty evidence state
    fireEvent.click(screen.getByTestId('missing-row-materials'));
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByTestId('inspector-missing-state')).toBeTruthy();
    expect(screen.getByText('Chưa có đủ bằng chứng từ ảnh tham chiếu.')).toBeTruthy();

    // Select inferred attribute f3 without image evidence -> truthful inferred state
    fireEvent.click(screen.getByTestId('fact-select-f3'));
    expect(screen.getByTestId('inspector-no-image-evidence')).toBeTruthy();
    expect(screen.getByText(/Thông tin được suy luận từ ngữ cảnh/i)).toBeTruthy();
  });

  it('preserves exact ACCEPT, CORRECT, and REJECT (skip) payloads without unintended row selection changes', () => {
    const history: DesignDecisionDto[][] = [];
    render(<StatefulReviewHarness onChangeSpy={(next) => history.push(next)} />);

    // Accept f1 -> emits { factId: 'f1', action: 'ACCEPT' }
    fireEvent.click(screen.getByTestId('fact-accept-f1'));
    expect(history[history.length - 1]).toEqual([{ factId: 'f1', action: 'ACCEPT' }]);
    expect(screen.getByTestId('product-review-progress').textContent).toContain('1/6 mục');

    // Edit f2 -> opens inline editor and emits CORRECT payload
    fireEvent.click(screen.getByTestId('fact-edit-f2'));
    const input = screen.getByLabelText('Chỉnh sửa Thương hiệu') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Good Molecules Official' } });
    fireEvent.click(within(screen.getByTestId('fact-editor-f2')).getByRole('button', { name: 'Lưu' }));
    expect(history[history.length - 1]).toEqual([
      { factId: 'f1', action: 'ACCEPT' },
      { factId: 'f2', action: 'CORRECT', value: 'Good Molecules Official' },
    ]);
    // Selection remained on f1 (stopPropagation prevented row selection side effect)
    expect(screen.getByTestId('fact-row-f1').getAttribute('data-selected')).toBe('true');

    // Skip f4 via overflow menu -> emits REJECT payload
    fireEvent.pointerDown(screen.getByTestId('fact-more-f4'));
    fireEvent.click(screen.getByTestId('fact-more-f4'));
    const skipItem = screen.getByTestId('fact-skip-f4');
    fireEvent.click(skipItem);
    expect(history[history.length - 1]).toContainEqual({ factId: 'f4', action: 'REJECT' });
    expect(screen.getByTestId('product-review-progress').textContent).toContain('3/6 mục');
  });

  it('renders graceful image-unavailable fallback and empty-analysis state', () => {
    const { rerender } = render(
      <LiveFactReview
        analysis={SAMPLE_ANALYSIS}
        references={SAMPLE_REFS}
        decisions={[]}
        change={vi.fn()}
        busy={false}
        mediaStates={{ 'med-front': { loading: false, error: 'Không thể tải ảnh.' } }}
      />,
    );
    expect(screen.getByTestId('inspector-image-unavailable')).toBeTruthy();

    rerender(
      <LiveFactReview
        analysis={{ ...SAMPLE_ANALYSIS, facts: [], missingFields: [] }}
        references={SAMPLE_REFS}
        decisions={[]}
        change={vi.fn()}
        busy={false}
        mediaStates={SAMPLE_MEDIA_STATES}
      />,
    );
    expect(screen.getByTestId('product-review-empty-state')).toBeTruthy();
  });
});
