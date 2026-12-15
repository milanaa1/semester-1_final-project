import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { remaining, validEmail, validQuantity } from '../src/domain/rules.mjs'
import { readData, writeData } from './storage.mjs'

const errors = {
  INVALID_JSON: [400, 'Не удалось прочитать JSON.'],
  VALIDATION_ERROR: [400, 'Проверьте поля заявки.'],
  NOT_FOUND: [404, 'Запись или маршрут не найдены.'],
  METHOD_NOT_ALLOWED: [405, 'Метод не поддерживается.'],
  CAPACITY_EXCEEDED: [409, 'Столько свободных мест уже нет.'],
  UNSUPPORTED_MEDIA_TYPE: [415, 'Ожидается application/json.'],
  STORAGE_ERROR: [500, 'Не удалось прочитать или сохранить данные.'],
}
function json(res, status, value, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers })
  res.end(JSON.stringify(value))
}
function fail(res, code, headers) {
  const [status, message] = errors[code]
  return json(res, status, { error: { code, message } }, headers)
}
function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
function parseBooking(body) {
  if (
    !isObject(body) ||
    Object.keys(body).some(
      (key) => !['itemId', 'name', 'email', 'quantity', 'comment'].includes(key),
    )
  )
    return null
  const { itemId, name, email, quantity, comment = '' } = body
  if (
    typeof itemId !== 'string' ||
    !itemId.trim() ||
    typeof name !== 'string' ||
    name.trim().length < 2 ||
    name.trim().length > 60 ||
    typeof email !== 'string' ||
    !validEmail(email.trim()) ||
    
    typeof comment !== 'string' ||
    comment.length > 200
  )
    return null
  return { itemId, name: name.trim(), email: email.trim(), quantity, comment }
}
async function api(req, res, path) {
  const itemMatch = path.match(/^\/api\/items\/([^/]+)$/)
  const bookingMatch = path.match(/^\/api\/bookings\/([^/]+)$/)
  const methods =
    path === '/api/items' || itemMatch
      ? ['GET']
      : path === '/api/bookings'
        ? ['GET', 'POST']
        : bookingMatch
          ? ['PATCH']
          : []
  if (!methods.length) return fail(res, 'NOT_FOUND')
  if (!methods.includes(req.method))
    return fail(res, 'METHOD_NOT_ALLOWED', { Allow: methods.join(', ') })

  let body
  if (req.method !== 'GET') {
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return fail(res, 'UNSUPPORTED_MEDIA_TYPE')
    }
    try {
      let raw = ''
      let tooLong = false
      req.setEncoding('utf8')
      for await (const chunk of req) {
        if (raw.length + chunk.length > 20_000) tooLong = true
        if (!tooLong) raw += chunk
      }
      if (tooLong) return fail(res, 'VALIDATION_ERROR')
      body = JSON.parse(raw)
    } catch {
      return fail(res, 'INVALID_JSON')
    }
  }
  const input = req.method === 'POST' ? parseBooking(body) : null
  if (req.method === 'POST' && !input) return fail(res, 'VALIDATION_ERROR')

  if (input && (!validQuantity(input.quantity) || input.quantity > 3)) {
    return json(res, 400, {
      error: { code: 'VALIDATION_ERROR', message: 'Укажите целое число мест от 1 до 3.' },
    })
  }

  if (
    req.method === 'PATCH' &&
    (!isObject(body) || Object.keys(body).length !== 1 || body.status !== 'cancelled')
  ) {
    return fail(res, 'VALIDATION_ERROR')
  }
  const data = await readData()
  const withRemaining = (item) => ({ ...item, remaining: remaining(item, data.bookings) })
  if (path === '/api/items') return json(res, 200, data.items.map(withRemaining))
  if (itemMatch) {
    const item = data.items.find((x) => x.id === itemMatch[1])
    return item ? json(res, 200, withRemaining(item)) : fail(res, 'NOT_FOUND')
  }
  if (req.method === 'GET') {
    const bookings = data.bookings
      .slice()
      .reverse()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return json(res, 200, bookings)
  }
  if (input) {
    const item = data.items.find((x) => x.id === input.itemId)
    if (!item) return fail(res, 'NOT_FOUND')
    if (input.quantity > remaining(item, data.bookings)) return fail(res, 'CAPACITY_EXCEEDED')
    const booking = {
      ...input,
      id: randomUUID(),
      status: 'active',
      createdAt: new Date().toISOString(),
    }
    data.bookings.push(booking)
    await writeData(data)
    return json(res, 201, booking)
  }
  const booking = data.bookings.find((x) => x.id === bookingMatch[1])
  if (!booking) return fail(res, 'NOT_FOUND')
  if (booking.status !== 'cancelled') {
    booking.status = 'cancelled'
    await writeData(data)
  }
  return json(res, 200, booking)
}
const dist = resolve('dist')
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}
let queue = Promise.resolve()
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    if (path === '/api' || path.startsWith('/api/')) {
      const job = queue.then(() => api(req, res, path))
      queue = job.catch(() => {})
      await job
      return
    }
    const file = resolve(dist, '.' + (path === '/' ? '/index.html' : path))
    if (!['GET', 'HEAD'].includes(req.method) || !file.startsWith(dist + sep))
      return fail(res, 'NOT_FOUND')
    let content
    try {
      content = await readFile(file)
    } catch {
      return fail(res, 'NOT_FOUND')
    }
    res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' })
    res.end(req.method === 'HEAD' ? undefined : content)
  } catch {
    if (!res.headersSent) fail(res, 'STORAGE_ERROR')
    else res.end()
  }
})
await readData().catch(() => console.warn('Рабочие данные пока недоступны. Проверьте DATA_FILE.'))
const port = Number(process.env.PORT || 3000)
server.listen(port, '0.0.0.0', () => console.log('Киноклуб: http://localhost:' + port))
