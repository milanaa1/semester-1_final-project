import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const seed = new URL('../data/seed.json', import.meta.url)
const file = resolve(process.env.DATA_FILE || '.runtime/cinema.json')
const temp = file + '.tmp'

export async function writeData(data) {
  await mkdir(dirname(file), { recursive: true })
  try {
    await writeFile(temp, JSON.stringify(data, null, 2) + '\n')
    await rename(temp, file)
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {})
    throw error
  }
}
export async function resetData() {
  const data = JSON.parse(await readFile(seed, 'utf8'))
  await writeData(data)
  return data
}
export async function readData() {
  let raw
  try {
    raw = await readFile(file, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return resetData()
    throw error
  }
  const data = JSON.parse(raw)
  if (
    !Array.isArray(data?.items) ||
    !Array.isArray(data?.bookings) ||
    !data.items.every(
      (x) =>
        typeof x?.id === 'string' &&
        typeof x.title === 'string' &&
        typeof x.category === 'string' &&
        typeof x.feature === 'string' &&
        typeof x.description === 'string' &&
        Number.isInteger(x.capacity),
    ) ||
    !data.bookings.every(
      (x) =>
        typeof x?.id === 'string' &&
        typeof x.itemId === 'string' &&
        typeof x.name === 'string' &&
        typeof x.email === 'string' &&
        typeof x.comment === 'string' &&
        Number.isInteger(x.quantity) &&
        ['active', 'cancelled'].includes(x.status) &&
        typeof x.createdAt === 'string' &&
        Number.isFinite(Date.parse(x.createdAt)),
    )
  ) {
    throw new Error('Некорректный файл данных')
  }
  return data
}
