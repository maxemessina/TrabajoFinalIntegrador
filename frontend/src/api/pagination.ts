import { ApiError } from './client.ts'

type Page<T> = {
  data: T[]
  meta: { page: number; limit: number; total: number; totalPages: number }
}

export async function collectPages<T extends { id: string }>(
  getPage: (page: number, limit: number) => Promise<Page<T>>,
): Promise<T[]> {
  const items: T[] = []
  const ids = new Set<string>()
  const limit = 100
  let total: number | undefined
  let totalPages = 1

  for (let page = 1; page <= totalPages; page++) {
    const result = await getPage(page, limit)
    if (total === undefined) total = result.meta.total
    const expected = Math.min(limit, Math.max(0, total - (page - 1) * limit))
    if (result.meta.page !== page || result.meta.limit !== limit ||
      result.meta.total !== total || result.meta.totalPages !== Math.ceil(total / limit) ||
      result.data.length !== expected) {
      throw new ApiError('Los resultados cambiaron o son inválidos. Intentá nuevamente.', 'INVALID_RESPONSE')
    }
    for (const item of result.data) {
      if (ids.has(item.id)) throw new ApiError('La API devolvió registros repetidos.', 'INVALID_RESPONSE')
      ids.add(item.id)
      items.push(item)
    }
    totalPages = result.meta.totalPages
  }
  return items
}
