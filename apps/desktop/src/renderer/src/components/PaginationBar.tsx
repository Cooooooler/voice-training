import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import type { ReactNode } from 'react';

export interface PaginationBarProps {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
}

interface PageSlot {
  key: string;
  page: number | null;
}

/** 首页、末页、当前页 ±1；页数多时在断档处插入省略号 */
function pageSlots(current: number, total: number): PageSlot[] {
  const pages = new Set<number>();
  if (total <= 7) {
    for (let p = 1; p <= total; p++) pages.add(p);
  } else {
    pages.add(1);
    pages.add(total);
    pages.add(current - 1);
    pages.add(current);
    pages.add(current + 1);
    if (current <= 3) {
      [2, 3, 4].forEach((p) => pages.add(p));
    }
    if (current >= total - 2) {
      [total - 3, total - 2, total - 1].forEach((p) => pages.add(p));
    }
  }
  const sorted = [...pages]
    .filter((p) => p >= 1 && p <= total)
    .sort((a, b) => a - b);
  const slots: PageSlot[] = [];
  let prev = 0;
  for (const p of sorted) {
    if (p - prev > 1) slots.push({ key: 'gap-' + prev, page: null });
    slots.push({ key: 'p-' + p, page: p });
    prev = p;
  }
  return slots;
}

/** 标准 shadcn Pagination：上一页/下一页 + 页码按钮（当前页 aria-current） */
export function PaginationBar({
  page,
  pageCount,
  onPageChange,
}: Readonly<PaginationBarProps>): ReactNode {
  if (pageCount <= 1) return null;
  const current = Math.min(Math.max(page, 1), pageCount);
  const disabledLink =
    'aria-disabled:pointer-events-none aria-disabled:opacity-50';

  return (
    <Pagination className="justify-end">
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious
            href="#"
            size="sm"
            aria-disabled={current <= 1 ? 'true' : undefined}
            tabIndex={current <= 1 ? -1 : undefined}
            className={disabledLink}
            onClick={(event) => {
              event.preventDefault();
              if (current > 1) onPageChange(current - 1);
            }}
          />
        </PaginationItem>
        {pageSlots(current, pageCount).map((slot) =>
          slot.page === null ? (
            <PaginationItem key={slot.key}>
              <PaginationEllipsis />
            </PaginationItem>
          ) : (
            <PaginationItem key={slot.key}>
              <PaginationLink
                href="#"
                size="icon-sm"
                isActive={slot.page === current}
                className="vt-num"
                onClick={(event) => {
                  event.preventDefault();
                  onPageChange(slot.page as number);
                }}
              >
                {slot.page}
              </PaginationLink>
            </PaginationItem>
          ),
        )}
        <PaginationItem>
          <PaginationNext
            href="#"
            size="sm"
            aria-disabled={current >= pageCount ? 'true' : undefined}
            tabIndex={current >= pageCount ? -1 : undefined}
            className={disabledLink}
            onClick={(event) => {
              event.preventDefault();
              if (current < pageCount) onPageChange(current + 1);
            }}
          />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}
