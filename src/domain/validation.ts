import { validEmail, validQuantity } from './rules.mjs'
import type { Input } from '../models/types'

export type Field = 'itemId' | 'name' | 'email' | 'quantity' | 'comment'
export function parseForm(
  data: FormData,
  itemId: string,
): { value: Input } | { field: Field; message: string } {
  if (!itemId) return { field: 'itemId', message: 'Сначала выберите показ.' }
  const name = data.get('name')
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60)
    return { field: 'name', message: 'Введите имя: от 2 до 60 символов.' }
  const email = data.get('email')
  if (typeof email !== 'string' || !validEmail(email.trim()))
    return { field: 'email', message: 'Введите адрес в формате имя@почта.ру.' }
  const raw = data.get('quantity')
  const quantity = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : NaN
  if (!validQuantity(quantity))
    return { field: 'quantity', message: 'Введите целое число от 1 до 5.' }
  const comment = data.get('comment')
  if (typeof comment !== 'string' || comment.length > 200)
    return { field: 'comment', message: 'Комментарий должен быть не длиннее 200 символов.' }
  return { value: { itemId, name: name.trim(), email: email.trim(), quantity, comment } }
}
