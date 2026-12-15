import { record } from '../models/types'
const key = 'cinemaclub:draft:defense'
export interface Draft {
  itemId: string
  name: string
  email: string
  quantity: string
  comment: string
}
function isDraft(x: unknown): x is Draft {
  return (
    record(x) &&
    typeof x.itemId === 'string' &&
    typeof x.name === 'string' &&
    typeof x.email === 'string' &&
    typeof x.quantity === 'string' &&
    typeof x.comment === 'string'
  )
}
export function readDraft() {
  const raw = localStorage.getItem(key)
  if (raw === null) return null
  const draft: unknown = JSON.parse(raw)
  if (!isDraft(draft)) throw new Error('Некорректный черновик')
  return draft
}
export function saveDraft(draft: Draft) {
  localStorage.setItem(key, JSON.stringify(draft))
}
export function clearDraft() {
  localStorage.removeItem(key)
}
