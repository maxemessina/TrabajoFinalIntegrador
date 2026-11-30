import assert from 'node:assert/strict'
import { test } from 'node:test'
import { collectPages } from '../src/api/pagination.ts'

test('recorre todas las páginas sin perder registros', async () => {
  const items = Array.from({ length: 103 }, (_, id) => ({ id: String(id) }))
  const result = await collectPages(async (page, limit) => ({
    data: items.slice((page - 1) * limit, page * limit),
    meta: { page, limit, total: items.length, totalPages: 2 },
  }))
  assert.deepEqual(result, items)
})

test('rechaza resultados cambiados o duplicados entre páginas', async () => {
  await assert.rejects(collectPages(async (page, limit) => ({
    data: Array.from({ length: page === 1 ? 100 : 1 }, (_, index) => ({ id: page === 1 ? String(index) : '0' })),
    meta: { page, limit, total: 101, totalPages: 2 },
  })), /repetidos/)
  await assert.rejects(collectPages(async (page, limit) => ({
    data: Array.from({ length: page === 1 ? 100 : 1 }, (_, index) => ({ id: `${page}-${index}` })),
    meta: { page, limit, total: page === 1 ? 101 : 102, totalPages: 2 },
  })), /cambiaron/)
})
