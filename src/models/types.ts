export const categories = {
  documentary: 'Документальное',
  animation: 'Анимация',
  short: 'Короткий метр',
}
export type Category = keyof typeof categories
export interface Item {
  id: string
  title: string
  category: Category
  description: string
  feature: string
  capacity: number
  remaining: number
}
export interface Input {
  itemId: string
  name: string
  email: string
  quantity: number
  comment: string
}
export interface Booking extends Input {
  id: string
  status: 'active' | 'cancelled'
  createdAt: string
}
export function record(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}
export function isCategory(x: unknown): x is Category {
  return typeof x === 'string' && Object.hasOwn(categories, x)
}
