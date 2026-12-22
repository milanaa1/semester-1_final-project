import {
  cancelBooking,
  createBooking,
  getBookings,
  getItems,
  HttpError,
  NetworkError,
} from '../api/client'
import { ItemCard } from '../components/item-card'
import { parseForm } from '../domain/validation'
import { categories, isCategory } from '../models/types'
import type { Booking, Item } from '../models/types'
import { clearDraft, readDraft, saveDraft } from '../storage/draft'
import { readFilters, saveFilters } from '../storage/filters'

function element<T extends HTMLElement>(id: string, type: { new (): T }): T {
  const node = document.getElementById(id)
  if (!(node instanceof type)) throw new Error('В разметке нет элемента ' + id)
  return node
}
function message(error: unknown) {
  return error instanceof Error ? error.message : 'Неизвестная ошибка.'
}

function bookingStatusLabel(status: Booking['status']): string {
  return status === 'active' ? 'Действует' : 'Отменена'
}

export function mount() {
  const cards = element('cards', HTMLElement)
  const list = element('bookings', HTMLElement)
  const detail = element('detail', HTMLElement)
  const catalogStatus = element('catalog-status', HTMLElement)
  const formStatus = element('form-status', HTMLElement)
  const historyStatus = element('history-status', HTMLElement)
  const storageStatus = element('storage-status', HTMLElement)
  const form = element('form', HTMLFormElement)
  const query = element('query', HTMLInputElement)
  const category = element('category', HTMLSelectElement)
  const retry = element('retry', HTMLButtonElement)
  const refresh = element('refresh', HTMLButtonElement)
  const submit = element('submit', HTMLButtonElement)
  const save = element('save', HTMLButtonElement)
  const clear = element('clear', HTMLButtonElement)

  const actions = clear.parentElement
  const narrow = window.matchMedia('(max-width: 480px)')
  const placeClear = () => {
    if (narrow.matches) submit.after(clear)
    else actions?.append(clear)
  }
  narrow.addEventListener('change', placeClear)
  placeClear()

  const fields = {
    name: element('name', HTMLInputElement),
    email: element('email', HTMLInputElement),
    quantity: element('quantity', HTMLInputElement),
    comment: element('comment', HTMLTextAreaElement),
  }

  let items: Item[] | null = null
  let bookings: Booking[] | null = null
  let selected = ''
  let loading = false
  let updating = false
  let needsRefresh = false
  let catalogError = ''
  const cardNodes = new Map<string, ItemCard>()

  for (const [id, label] of Object.entries(categories)) category.add(new Option(label, id))
  try {
    const filters = readFilters()
    if (filters) {
      query.value = filters.query
      category.value = filters.category
    }
  } catch {
    storageStatus.textContent = 'Не удалось восстановить фильтры. Можно выбрать их заново.'
  }
  try {
    const draft = readDraft()
    if (draft) {
      selected = draft.itemId
      fields.name.value = draft.name
      fields.email.value = draft.email
      fields.quantity.value = draft.quantity
      fields.comment.value = draft.comment
      formStatus.textContent = 'Черновик восстановлен. Места ещё не забронированы.'
    }
  } catch {
    storageStatus.textContent += ' Не удалось восстановить черновик. Форма доступна.'
  }

  const commentCount = element('comment-count', HTMLElement)
  function renderCommentCount() {
    commentCount.textContent = 'Комментарий: ' + fields.comment.value.length + ' / 200'
  }
  fields.comment.addEventListener('input', renderCommentCount)
  form.addEventListener('reset', () => queueMicrotask(renderCommentCount))
  renderCommentCount()

  function renderCatalog() {
    const needle = query.value.trim().toLocaleLowerCase('ru')
    const visible = (items ?? []).filter(
      (item) =>
        (!category.value || item.category === category.value) &&
        [item.title, item.description].some((text) =>
          text.toLocaleLowerCase('ru').includes(needle),
        ),
    )
    const nodes = visible.map((item) => {
      const card = cardNodes.get(item.id) ?? new ItemCard()
      card.setData(item, item.id === selected)
      cardNodes.set(item.id, card)
      return card
    })
    if (
      cards.children.length !== nodes.length ||
      nodes.some((node, i) => node !== cards.children[i])
    )
      cards.replaceChildren(...nodes)
    retry.hidden = !catalogError
    catalogStatus.textContent = loading
      ? 'Обновляем каталог…'
      : catalogError
        ? catalogError
        : items?.length === 0
          ? 'Показов пока нет.'
          : visible.length === 0
            ? 'Ничего не найдено. Попробуйте сбросить фильтры.'
            : 'Найдено: ' + visible.length
    const item = items?.find((x) => x.id === selected)
    detail.textContent = !selected
      ? 'Выберите показ в каталоге.'
      : item
        ? item.title +
          '. ' +
          item.description +
          ' Формат обсуждения: ' +
          item.feature +
          '. Свободных мест: ' +
          item.remaining +
          '.'
        : items
          ? 'Выбранного показа больше нет. Ввод сохранён, выберите другой показ.'
          : 'Проверяем выбранный показ…'
  }
  function renderBookings() {
    list.replaceChildren()
    if (!bookings) return
    const date = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short' })
    for (const booking of bookings) {
      const item = items?.find((x) => x.id === booking.itemId)
      const row = document.createElement('li')
      row.className = 'history__row'
      const text = document.createElement('div')
      const title = document.createElement('strong')
      title.textContent = (item?.title ?? booking.itemId) + ' · мест: ' + booking.quantity
      const info = document.createElement('p')
      info.textContent =
        booking.name +
        ' · ' +
        date.format(new Date(booking.createdAt)) +
        ' · ' +
        bookingStatusLabel(booking.status)
      text.append(title, info)
      if (booking.comment) {
        const comment = document.createElement('p')
        comment.textContent = booking.comment
        text.append(comment)
      }
      row.append(text)
      if (booking.status === 'active') {
        const button = document.createElement('button')
        button.className = 'button button--muted'
        button.type = 'button'
        button.textContent = 'Отменить'
        button.setAttribute('aria-label', 'Отменить заявку: ' + (item?.title ?? booking.itemId))
        button.onclick = () => {
          void cancel(booking.id, button)
        }
        row.append(button)
      }
      list.append(row)
    }
  }
  function controls() {
    submit.disabled = updating || loading || needsRefresh
    clear.disabled = updating
    save.disabled = updating
    refresh.disabled = loading || updating
    submit.textContent = updating ? 'Обрабатываем…' : 'Забронировать'
  }
  async function reload() {
    if (loading) return false
    loading = true
    controls()
    renderCatalog()
    historyStatus.textContent = 'Обновляем заявки…'
    const [itemsResult, bookingsResult] = await Promise.allSettled([getItems(), getBookings()])
    catalogError =
      itemsResult.status === 'fulfilled'
        ? ''
        : 'Не удалось загрузить каталог: ' +
          message(itemsResult.reason)
            .trim()
            .replace(/[.!?…]+$/, '') +
          '. Повторите попытку.'
    if (itemsResult.status === 'fulfilled') items = itemsResult.value
    if (bookingsResult.status === 'fulfilled') {
      bookings = bookingsResult.value
      historyStatus.textContent = bookings.length ? '' : 'Заявок пока нет.'
    } else {
      historyStatus.textContent =
        message(bookingsResult.reason) + (bookings ? ' Показаны последние доступные заявки.' : '')
    }
    const ok = itemsResult.status === 'fulfilled' && bookingsResult.status === 'fulfilled'
    if (ok && needsRefresh) {
      needsRefresh = false
      formStatus.textContent = 'Данные обновлены. Проверьте заявки перед повторной отправкой.'
    }
    loading = false
    renderCatalog()
    renderBookings()
    controls()
    return ok
  }
  async function cancel(id: string, button: HTMLButtonElement) {
    if (updating || loading) return
    updating = true
    button.disabled = true
    controls()
    try {
      const cancelled = await cancelBooking(id)
      bookings = bookings?.map((x) => (x.id === id ? cancelled : x)) ?? [cancelled]
      const ok = await reload()
      historyStatus.textContent = ok
        ? 'Заявка отменена.'
        : 'Заявка отменена. Не всё удалось обновить.'
      updating = false
      controls()
      refresh.focus()
    } catch (error) {
      historyStatus.textContent = message(error)
      button.disabled = false
    } finally {
      updating = false
      controls()
    }
  }
  function clearErrors() {
    for (const key of ['item', 'name', 'email', 'quantity', 'comment'])
      element(key + '-error', HTMLElement).textContent = ''
    for (const field of Object.values(fields)) field.removeAttribute('aria-invalid')
  }
  function updateFilters() {
    try {
      saveFilters({
        query: query.value,
        category: isCategory(category.value) ? category.value : '',
      })
    } catch {
      storageStatus.textContent = 'Не удалось сохранить фильтры. Поиск всё равно работает.'
    }
    renderCatalog()
  }
  query.oninput = updateFilters
  category.onchange = updateFilters
  element('reset-filters', HTMLButtonElement).onclick = () => {
    query.value = ''
    category.value = ''
    updateFilters()
    query.focus()
  }
  cards.addEventListener('defense-select', (event) => {
    if (event instanceof CustomEvent && typeof event.detail === 'string') {
      selected = event.detail
      clearErrors()
      renderCatalog()
    }
  })
  retry.onclick = refresh.onclick = () => {
    void reload()
  }
  save.onclick = () => {
    try {
      saveDraft({
        itemId: selected,
        name: fields.name.value,
        email: fields.email.value,
        quantity: fields.quantity.value,
        comment: fields.comment.value,
      })
      storageStatus.textContent = 'Черновик сохранён на этом устройстве.'
    } catch {
      storageStatus.textContent = 'Не удалось сохранить черновик. Ввод не потерян.'
    }
  }
  function removeDraft() {
    try {
      clearDraft()
      storageStatus.textContent = ''
    } catch {
      storageStatus.textContent = 'Не удалось удалить черновик из браузера.'
    }
  }
  clear.onclick = () => {
    form.reset()
    selected = ''
    clearErrors()
    renderCatalog()
    removeDraft()
    formStatus.textContent = 'Форма очищена. Заявки не изменились.'
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (updating || loading || needsRefresh) return
    clearErrors()
    const result = parseForm(new FormData(form), selected)
    if ('field' in result) {
      const field = result.field
      element((field === 'itemId' ? 'item' : field) + '-error', HTMLElement).textContent =
        result.message
      formStatus.textContent = result.message
      if (field !== 'itemId') {
        fields[field].setAttribute('aria-invalid', 'true')
        fields[field].focus()
      }
      return
    }
    if (!items?.some((item) => item.id === selected)) {
      formStatus.textContent = 'Выберите доступный показ, прежде чем отправить заявку.'
      return
    }
    updating = true
    controls()
    formStatus.textContent = 'Сохраняем заявку…'
    try {
      const booking = await createBooking(result.value)
      bookings = [booking, ...(bookings ?? [])]
      form.reset()
      removeDraft()
      const ok = await reload()
      formStatus.textContent = ok
        ? 'Заявка сохранена.'
        : 'Заявка сохранена, но не всё удалось обновить. Нажмите «Обновить данные».'
    } catch (error) {
      if (error instanceof HttpError && error.status === 409) {
        await reload()
        formStatus.textContent = 'Столько мест уже нет. Проверьте остаток и измените количество.'
      } else if (error instanceof NetworkError || !(error instanceof HttpError)) {
        needsRefresh = true
        formStatus.textContent =
          message(error) + ' Сначала обновите данные: заявка могла сохраниться.'
      } else formStatus.textContent = message(error)
    } finally {
      updating = false
      controls()
    }
  })
  void reload()
}
