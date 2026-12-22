import { isCategory, record } from '../models/types'
import type { Booking, Input, Item } from '../models/types'

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
export class NetworkError extends Error {}
function isItem(x: unknown): x is Item {
  return (
    record(x) &&
    typeof x.id === 'string' &&
    typeof x.title === 'string' &&
    isCategory(x.category) &&
    typeof x.description === 'string' &&
    typeof x.feature === 'string' &&
    typeof x.capacity === 'number' &&
    Number.isInteger(x.capacity) &&
    typeof x.remaining === 'number' &&
    Number.isInteger(x.remaining)
  )
}
function isBooking(x: unknown): x is Booking {
  return (
    record(x) &&
    typeof x.id === 'string' &&
    typeof x.itemId === 'string' &&
    typeof x.name === 'string' &&
    typeof x.email === 'string' &&
    typeof x.comment === 'string' &&
    typeof x.quantity === 'number' &&
    Number.isInteger(x.quantity) &&
    (x.status === 'active' || x.status === 'cancelled') &&
    typeof x.createdAt === 'string' &&
    Number.isFinite(Date.parse(x.createdAt))
  )
}
function arrayOf<T>(check: (value: unknown) => value is T) {
  return (value: unknown): value is T[] => Array.isArray(value) && value.every(check)
}
async function request<T>(
  path: string,
  check: (value: unknown) => value is T,
  options?: RequestInit,
): Promise<T> {
  let response
  try {
    response = await fetch('/api' + path, options)
  } catch {
    throw new NetworkError('Нет связи с сервером.')
  }
  const value: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = record(value) && record(value.error) ? value.error : {}
    throw new HttpError(
      response.status,
      typeof error.code === 'string' ? error.code : '',
      typeof error.message === 'string' ? error.message : 'Ошибка HTTP ' + response.status,
    )
  }
  if (!check(value)) throw new Error('Сервер вернул данные в неожиданном формате.')
  return value
}
function write(method: string, body: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}
export const getItems = () => request('/items-defense-missing', arrayOf(isItem))
export const getBookings = () => request('/bookings', arrayOf(isBooking))
export const createBooking = (input: Input) => request('/bookings', isBooking, write('POST', input))
export const cancelBooking = (id: string) =>
  request('/bookings/' + encodeURIComponent(id), isBooking, write('PATCH', { status: 'cancelled' }))
