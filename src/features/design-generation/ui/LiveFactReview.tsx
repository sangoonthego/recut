import type { DesignCampaignDto, DesignDecisionDto } from '@/api/design-generation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Analysis = NonNullable<DesignCampaignDto['analysis']>;
const labels: Record<Analysis['facts'][number]['field'], string> = {
  name: 'Tên sản phẩm', brand: 'Thương hiệu', category: 'Danh mục', summary: 'Mô tả', productType: 'Loại sản phẩm',
  benefits: 'Công dụng', ingredients: 'Thành phần', claims: 'Công bố', usps: 'Điểm khác biệt', useCases: 'Cách dùng',
  targetAudience: 'Đối tượng', container: 'Vật chứa', label: 'Nhãn', packaging: 'Bao bì', cap: 'Nắp',
  materials: 'Chất liệu', colors: 'Màu sắc',
};
const editable = new Set(['name','brand','category','summary','container','label','packaging','cap','materials','colors']);

export function LiveFactReview({ analysis, decisions, change, references, busy }: {
  analysis: Analysis;
  references: DesignCampaignDto['references'];
  decisions: DesignDecisionDto[];
  change: (decisions: DesignDecisionDto[]) => void;
  busy: boolean;
}) {
  const update = (next: DesignDecisionDto) => change([...decisions.filter(d => d.factId !== next.factId), next]);
  return <section className="space-y-3 rounded-xl border border-border bg-card p-4" data-testid="design-fact-review">
    <h3 className="font-semibold">Kiểm tra kết quả phân tích</h3>
    <p className="text-xs text-muted-foreground">{analysis.facts.length ?
      'Xác nhận, bỏ qua hoặc sửa từng mục trước khi tiếp tục.' : 'Không có đề xuất mới. Kiểm tra thông tin bạn đã nhập trước khi xác nhận.'}</p>
    {analysis.facts.length > 0 && <p className="text-xs font-medium" role="status">
      Đã kiểm tra {decisions.filter(d => d.action !== 'CORRECT' || d.value.trim()).length}/{analysis.facts.length} mục
    </p>}
    {analysis.missingFields.length > 0 && <p className="text-sm">Chưa nhận diện được: {analysis.missingFields.map(field => labels[field]).join(', ')}</p>}
    {analysis.facts.map(fact => {
      const { factId } = fact;
      const choice = decisions.find(d => d.factId === factId);
      return <fieldset key={factId} disabled={busy} className="min-w-0 space-y-2 border-t border-border py-2 text-sm">
        <legend className="font-semibold">{labels[fact.field]} · {fact.origin === 'INFERRED' ? 'Suy luận' : 'Quan sát từ ảnh'}</legend>
        <p className="break-words">{fact.value}</p>
        {fact.evidence.map((e,i) => <p key={i} className="break-words text-xs text-muted-foreground">
          {references.find(ref => ref.id === e.mediaId)?.originalFilename || 'Ảnh tham chiếu'} · {e.observation}
        </p>)}
        <div className="flex flex-wrap gap-2">
          {(['ACCEPT','REJECT','CORRECT'] as const).map(action => action === 'CORRECT' && !editable.has(fact.field) ? null :
            <Button key={action} type="button" size="sm" aria-pressed={choice?.action === action}
              variant={choice?.action === action ? 'default' : 'outline'}
              onClick={() => update(action === 'CORRECT' ? { factId, action, value: fact.value } : { factId, action })}>
              {{ ACCEPT: 'Đúng', REJECT: 'Bỏ qua', CORRECT: 'Chỉnh sửa' }[action]}
            </Button>)}
        </div>
        {choice?.action === 'CORRECT' && fact.field === 'category' &&
          <p className="text-xs text-muted-foreground">Chọn Skincare hoặc Cosmetics.</p>}
        {choice?.action === 'CORRECT' && <Input maxLength={1000} aria-label={'Chỉnh sửa ' + labels[fact.field]}
          value={choice.value} onChange={event => update({ ...choice, value: event.target.value })} />}
      </fieldset>;
    })}
  </section>;
}
