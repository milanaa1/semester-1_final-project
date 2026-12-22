import { categories } from '../models/types'
import type { Item } from '../models/types'

export class ItemCard extends HTMLElement {
  private item: Item | undefined
  private titleNode = document.createElement('h3')
  private categoryNode = document.createElement('p')
  private featureNode = document.createElement('p')
  private freeNode = document.createElement('p')
  private button = document.createElement('button')
  private selectItem = () => {
    if (this.item)
      this.button.dispatchEvent(
        new CustomEvent('defense-select', {
          detail: this.item.id,
          bubbles: true,
          composed: true,
        }),
      )
  }
  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent = `
      :host {
        display: block;
        min-width: 0;
        border-bottom: 1px solid var(--line);
      }
      article {
        display: grid;
        grid-template-columns: minmax(0, 1fr) max-content max-content;
        grid-template-areas: "film free choice";
        align-items: center;
        column-gap: clamp(.55rem, 2vw, 1.1rem);
        row-gap: .55rem;
        padding: .8rem .35rem;
      }
      article:has(button[aria-pressed=true]) {
        background: var(--panel);
      }
      .film { grid-area: film; min-width: 0; }
      h3 {
        margin: 0 0 .2rem;
        color: var(--ink);
        font-size: 1.05rem;
        line-height: 1.25;
        overflow-wrap: anywhere;
      }
      .meta {
        display: flex;
        flex-wrap: wrap;
        gap: .1rem .65rem;
      }
      p { margin: 0; color: var(--muted); font-size: .82rem; overflow-wrap: anywhere; }
      .meta p:first-child { font-weight: 650; }
      .free {
        grid-area: free;
        color: var(--ink);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      button {
        grid-area: choice;
        justify-self: end;
        font: inherit;
        font-size: .875rem;
        color: var(--ink);
        background: var(--paper);
        border: 1px solid var(--line);
        border-radius: .45rem;
        padding: .38rem .65rem;
        min-height: 2.5rem;
        cursor: pointer;
      }
      button[aria-pressed=true] {
        background: var(--accent);
        border-color: var(--accent);
        color: var(--paper);
      }
      button:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
      @media (width <= 520px) {
        article {
          grid-template-columns: minmax(0, 1fr) max-content;
          grid-template-areas: "film film" "free choice";
        }
      }
    `
    const article = document.createElement('article')
    this.button.type = 'button'
    this.button.textContent = 'Выбрать'
    const film = document.createElement('div')
    film.className = 'film'
    const meta = document.createElement('div')
    meta.className = 'meta'
    this.freeNode.className = 'free'
    meta.append(this.categoryNode, this.featureNode)
    film.append(this.titleNode, meta)
    article.append(film, this.freeNode, this.button)
    shadow.append(style, article)
  }
  connectedCallback() {
    this.button.addEventListener('click', this.selectItem)
  }
  disconnectedCallback() {
    this.button.removeEventListener('click', this.selectItem)
  }
  // Передаём карточке актуальное предложение и признак выбора.
  setData(item: Item, selected: boolean) {
    this.item = item
    this.titleNode.textContent = item.title
    this.categoryNode.textContent = categories[item.category]
    this.featureNode.textContent = item.feature
    this.freeNode.textContent = 'Свободно: ' + item.remaining + ' из ' + item.capacity
    this.button.textContent = selected ? 'Выбрано' : 'Выбрать'
    this.button.setAttribute('aria-pressed', String(selected))
    this.button.setAttribute('aria-label', (selected ? 'Выбрано: ' : 'Выбрать: ') + item.title)
  }
}
customElements.define('item-card', ItemCard)
