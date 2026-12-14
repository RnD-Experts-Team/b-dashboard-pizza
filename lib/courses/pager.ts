import type { Paginator } from "@/types/courses.types";

/**
 * The Laravel paginator → the shape the shared pager (`TicketsPagination`)
 * wants. Generic, so every Courses list can use it.
 */
export function toPagerPage<T>(page: Paginator<T>) {
  // Some paginators (the report's) leave `from` / `to` out: derive them.
  const from = page.from ?? (page.data.length > 0 ? (page.current_page - 1) * page.per_page + 1 : null);
  const to = page.to ?? (from !== null ? from + page.data.length - 1 : null);
  return {
    items: page.data,
    currentPage: page.current_page,
    lastPage: page.last_page,
    perPage: page.per_page,
    from,
    to,
    total: page.total,
  };
}
