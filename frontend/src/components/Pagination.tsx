import { translate } from '../i18n'
export function Pagination({
  page,
  total,
  size,
  onPage,
}: {
  page: number
  total: number
  size: number
  onPage: (page: number) => void
}) {
  if (total <= size) return null
  return (
    <nav className="pagination" aria-label={translate('Halaman')}>
      <button disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {translate('Sebelumnya')}
      </button>
      <span>
        {translate('Halaman')} {page} {translate('dari')}{' '}
        {Math.ceil(total / size)}
      </span>
      <button disabled={page * size >= total} onClick={() => onPage(page + 1)}>
        {translate('Selanjutnya')}
      </button>
    </nav>
  )
}
export function ResultPages({
  meta,
  onPage,
}: {
  meta?: { page: number; total: number; per_page: number }
  onPage: (n: number) => void
}) {
  return meta ? (
    <Pagination
      page={meta.page}
      total={meta.total}
      size={meta.per_page}
      onPage={onPage}
    />
  ) : null
}
