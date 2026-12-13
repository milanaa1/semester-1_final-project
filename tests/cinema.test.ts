import { afterEach, expect, test, vi } from 'vitest'
import { canBook, remaining, validQuantity } from '../src/domain/availability'
import { parseForm } from '../src/domain/validation'
import { getItems, HttpError, NetworkError } from '../src/api/client'

afterEach(() => vi.unstubAllGlobals())

test('U1: учитываются только активные заявки выбранного показа', () => {
  const item = { id: 'item-a', capacity: 8 }
  const bookings = [
    { itemId: 'item-a', status: 'active', quantity: 1 },
    { itemId: 'item-a', status: 'active', quantity: 2 },
    { itemId: 'item-b', status: 'active', quantity: 5 },
    { itemId: 'item-a', status: 'cancelled', quantity: 4 },
  ]
  const copy = structuredClone(bookings)
  expect(remaining(item, [])).toBe(8)
  expect(remaining(item, bookings)).toBe(5)
  expect(bookings).toEqual(copy)
})
test('U2: границы количества и остатка', () => {
  expect([1, 5, 0, 2.5, 6].map(validQuantity)).toEqual([true, true, false, false, false])
  expect(canBook(3, 3)).toBe(true)
  expect(canBook(4, 3)).toBe(false)
  expect(canBook(1, 0)).toBe(false)
})
test('U3: пустой, неизвестный и корректный ввод', () => {
  const form = new FormData()
  expect(parseForm(form, '')).toMatchObject({ field: 'itemId' })
  form.set('name', ' Кира ')
  form.set('email', ' test@example.com ')
  form.set('comment', '<b>текст</b>')
  form.set('quantity', ' ')
  expect(parseForm(form, 'item-a')).toMatchObject({ field: 'quantity' })
  form.set('quantity', new Blob(['2']))
  expect(parseForm(form, 'item-a')).toMatchObject({ field: 'quantity' })
  form.set('quantity', ' 2 ')
  expect(parseForm(form, 'item-a')).toEqual({
    value: {
      itemId: 'item-a',
      name: 'Кира',
      email: 'test@example.com',
      quantity: 2,
      comment: '<b>текст</b>',
    },
  })
})
test('U4: ошибки HTTP и сети не означают успех; полезная нагрузка проверяется', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  fetch.mockResolvedValueOnce(
    Response.json({ error: { code: 'STORAGE_ERROR', message: 'Ошибка записи' } }, { status: 500 }),
  )
  await expect(getItems()).rejects.toBeInstanceOf(HttpError)
  fetch.mockRejectedValueOnce(new TypeError())
  await expect(getItems()).rejects.toBeInstanceOf(NetworkError)
  fetch.mockResolvedValueOnce(Response.json([{ unknown: true }]))
  await expect(getItems()).rejects.toThrow('формате')
  const item = {
    id: 'item-a',
    title: 'Тест',
    category: 'animation',
    description: 'Описание',
    feature: 'Круг',
    capacity: 5,
    remaining: 4,
  }
  fetch.mockResolvedValueOnce(Response.json([item]))
  await expect(getItems()).resolves.toEqual([item])
})
