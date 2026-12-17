import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AdminSelect, type AdminSelectOption } from './AdminSelect';

const PAGE_SIZE_OPTIONS: readonly AdminSelectOption[] = [10, 20, 50, 100].map((size) => ({
  value: String(size),
  label: `${size} / trang`,
}));

export function AdminPagination({
  page,
  pageSize,
  total,
  itemCount,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  itemCount: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextPageSize: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const outOfRange = itemCount === 0 && total > 0 && page > totalPages;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-3 text-text-secondary">
        <span>
          Tổng <strong className="font-semibold text-foreground tabular-nums">{total}</strong> bản ghi · Trang{' '}
          <strong className="font-semibold text-foreground tabular-nums">{page}</strong> /{' '}
          <span className="tabular-nums">{totalPages}</span>
        </span>
        {outOfRange ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onPageChange(totalPages)}
            className="h-8 text-xs"
          >
            Về trang cuối ({totalPages})
          </Button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
        <div className="flex items-center gap-2 text-text-secondary">
          <span>Hiển thị</span>
          <AdminSelect
            ariaLabel="Số dòng mỗi trang"
            size="sm"
            placement="top"
            value={String(pageSize)}
            options={PAGE_SIZE_OPTIONS}
            className="w-[122px]"
            onChange={(next) => {
              const parsed = Math.min(100, Math.max(1, Number(next) || 20));
              onPageSizeChange(parsed);
            }}
          />
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => onPageChange(Math.max(1, page - 1))}
            className="min-h-[44px] gap-1 sm:min-h-9"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Trước
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            className="min-h-[44px] gap-1 sm:min-h-9"
          >
            Sau
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
