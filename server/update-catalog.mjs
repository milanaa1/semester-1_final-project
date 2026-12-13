import { readFile, copyFile, rename, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { resolve } from 'node:path'

const seed = JSON.parse(await readFile(new URL('../data/seed.json', import.meta.url), 'utf8'))
const path = resolve(process.env.DATA_FILE || '.runtime/cinema.json')

async function updateCatalog() {
  let data
  try {
    data = JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') {
      console.log('Рабочего файла ещё нет. Новый каталог появится при запуске сервера.')
      return
    }
    throw error
  }
  if (!Array.isArray(data?.items) || !Array.isArray(data?.bookings)) {
    throw new Error('В рабочем файле нет каталога или списка заявок.')
  }

  const items = new Map(seed.items.map((item) => [item.id, item]))
  if (
    items.size !== data.items.length ||
    data.items.some((item) => {
      const replacement = items.get(item.id)
      return replacement?.capacity !== item.capacity || replacement?.category !== item.category
    }) ||
    data.bookings.some((booking) => !items.has(booking.itemId))
  ) {
    throw new Error('Идентификаторы, категории или вместимость отличаются. Данные не изменены.')
  }
  if (JSON.stringify(data.items) === JSON.stringify(seed.items)) {
    console.log('Каталог уже обновлён.')
    return
  }

  const backup = path + '.before-catalog-' + Date.now() + '.bak'
  const temporary = path + '.catalog-' + process.pid + '.tmp'
  await copyFile(path, backup, constants.COPYFILE_EXCL)
  try {
    await writeFile(temporary, JSON.stringify({ ...data, items: seed.items }, null, 2) + '\n', {
      flag: 'wx',
    })
    await rename(temporary, path)
  } finally {
    await rm(temporary, { force: true })
  }
  console.log('Каталог обновлён. Заявки сохранены. Резервная копия: ' + backup)
}

try {
  await updateCatalog()
} catch (error) {
  console.error('Не удалось обновить каталог: ' + error.message)
  process.exitCode = 1
}
