import { isCategory, record } from '../models/types'
import type { Category } from '../models/types'
const key = 'cinemaclub:filters'
export interface Filters {
  query: string
  category: Category | ''
}
export function readFilters(): Filters | null {
  const raw = sessionStorage.getItem(key)
  if (raw === null) return null
  const x: unknown = JSON.parse(raw)
  if (!record(x) || typeof x.query !== 'string' || (x.category !== '' && !isCategory(x.category)))
    throw new Error('Некорректные фильтры')
  return { query: x.query, category: x.category }
}
export function saveFilters(filters: Filters) {
  sessionStorage.setItem(key, JSON.stringify(filters))
}
