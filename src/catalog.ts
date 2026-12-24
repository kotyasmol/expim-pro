import { channels, all, type Operation, type Receipt } from './ledger.ts'

export type Item = {
  id: number
  name: string
  article: string
  category: string
  supplier: string
  ozon: string
  wb: string
  purchase: number
  retail: number
  minimum: number
  archived: boolean
}
export type Channel = { name: string; rate: number; delivery: number; ads: number }
export type Directory = { items: Item[]; markets: Channel[]; nextId: number }
export type Opening = { id: number; qty: number; date: string }
export type CatalogCommand =
  | { type: 'products'; items: Item[]; opening?: Opening[] }
  | { type: 'drop'; id: number }
  | { type: 'channel'; prior?: string; channel: Channel; remove?: boolean }
export const emptyItem = (id: number): Item => ({
  id,
  name: '',
  article: '',
  category: '',
  supplier: '',
  ozon: '',
  wb: '',
  purchase: 0,
  retail: 0,
  minimum: 0,
  archived: false,
})
export const newChannel = (name: string): Channel => ({ name, rate: 0, delivery: 0, ads: 0 })
export const fold = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim()
export const validTitle = (value: unknown, max = 48): value is string =>
  typeof value === 'string' &&
  value.length <= max &&
  /^[\p{L}\p{N}][^\p{C}\p{Zl}\p{Zp}]*$/u.test(value) &&
  value === value.trim()
export const matchItem = (item: Item, q: string) =>
  [item.name, item.article, item.category, item.supplier, item.ozon, item.wb].some((v) =>
    fold(v).includes(fold(q)),
  )
export function fromOperations(ops: Operation[]): Directory {
  const names = [...new Set(ops.map((o) => o.product))]
  const markets = [
    ...new Set<string>([...channels, ...ops.flatMap((o) => (o.type === 'out' ? [o.market] : []))]),
  ]
  const lastBuy = new Map<string, number>(),
    lastSale = new Map<string, number>()
  for (const entry of [...ops].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)) {
    if (entry.type === 'in') lastBuy.set(entry.product, entry.price)
    else if (!entry.reversalOf) lastSale.set(entry.product, entry.price)
  }
  const items = names.map((name, i) => {
    const idx = name === 'Товар А' ? 1 : name === 'Товар Б' ? 2 : 0
    return {
      ...emptyItem(i + 1),
      purchase: lastBuy.get(name) ?? 0,
      retail: lastSale.get(name) ?? 0,
      name,
      article: idx ? 'EXP-' + String(idx).padStart(3, '0') : 'SKU-' + (i + 1),
      ozon: idx ? 'OZ-' + idx : '',
      wb: idx ? 'WB-' + idx : '',
    }
  })
  return { items, markets: markets.map(newChannel), nextId: items.length + 1 }
}
const number = (n: unknown, max = 999999999) => Number.isSafeInteger(n) && Number(n) >= 0 && Number(n) <= max
function unique(set: Set<string>, text: string, label: string) {
  if (text && set.has(fold(text))) throw new Error(label + ' «' + text + '» уже используется.')
  if (text) set.add(fold(text))
}
export function normalize(raw: Directory): Directory {
  if (
    !raw ||
    !Array.isArray(raw.items) ||
    !Array.isArray(raw.markets) ||
    !number(raw.nextId, 2147483647) ||
    !raw.nextId
  )
    throw Error('Проверьте структуру каталога.')
  if (raw.items.length > 5000 || raw.markets.length > 32)
    throw Error('В каталоге доступно до 5 000 товаров и 32 площадок.')
  const ids = new Set<number>(),
    names = new Set<string>(),
    articles = new Set<string>(),
    oz = new Set<string>(),
    wbSet = new Set<string>(),
    places = new Set([fold(all)])
  const items = raw.items.map((row): Item => {
    if (!row || !number(row.id, raw.nextId - 1) || !row.id || ids.has(row.id))
      throw Error('Неверный или повторный ID товара.')
    const { id, name, article, category, supplier, ozon, wb, purchase, retail, minimum, archived } = row
    ids.add(id)
    if (!validTitle(name))
      throw Error('Название товара должно начинаться с буквы или цифры и содержать до 48 символов.')
    if (!validTitle(article, 60)) throw Error('Укажите артикул до 60 символов, начиная с буквы или цифры.')
    for (const s of [category, supplier, ozon, wb])
      if (s !== '' && !validTitle(s, 60))
        throw Error('Категория, поставщик и SKU должны начинаться с буквы или цифры. До 60 символов.')
    if (!number(purchase) || !number(retail) || !number(minimum, 99999) || typeof archived !== 'boolean')
      throw Error('Проверьте цены и минимальный запас.')
    unique(names, name, 'Название')
    unique(articles, article, 'Артикул')
    unique(oz, ozon, 'SKU Ozon')
    unique(wbSet, wb, 'SKU Wildberries')
    return { id, name, article, category, supplier, ozon, wb, purchase, retail, minimum, archived }
  })
  const markets = raw.markets.map((m): Channel => {
    if (!m || !validTitle(m.name, 32) || !number(m.rate, 10000) || !number(m.delivery) || !number(m.ads))
      throw Error('Проверьте название площадки, процент комиссии и расходы.')
    unique(places, m.name, 'Площадка')
    return { name: m.name, rate: m.rate, delivery: m.delivery, ads: m.ads }
  })
  if (!channels.every((c) => markets.some((m) => m.name === c)))
    throw Error('Системные площадки должны оставаться в справочнике.')
  return { items, markets, nextId: raw.nextId }
}
// Keep the display name for compatibility with the first journal. The stable ID is authoritative.
export function bind(ops: Operation[], directory: Directory): Operation[] {
  const names = new Map(directory.items.map((i) => [i.name, i]))
  const markets = new Set(directory.markets.map((m) => m.name))
  return ops.map((o) => {
    const item = names.get(o.product)
    if (!item || (o.productId !== undefined && o.productId !== item.id))
      throw Error('Проверьте связь операции с товаром «' + o.product + '».')
    if (o.type === 'out' && !markets.has(o.market))
      throw Error('Сначала добавьте площадку «' + o.market + '».')
    return { productId: item.id, ...o }
  })
}
export function changeCatalog(dir: Directory, ops: Operation[], command: CatalogCommand) {
  let { items, markets, nextId } = dir
  let operations = ops
  let label = ''
  switch (command.type) {
    case 'products': {
      if (!Array.isArray(command.items) || !command.items.length || command.items.length > 5000)
        throw Error('Выберите товары для записи.')
      const updated = new Map(items.map((item) => [item.id, item]))
      const seen = new Set<number>(),
        created = new Set<number>()
      for (const item of command.items) {
        if (!item || seen.has(item.id)) throw Error('Дублируется строка товара.')
        if (!updated.has(item.id)) {
          if (item.id !== nextId) throw Error('Обновите список товаров и повторите добавление.')
          created.add(nextId++)
        }
        seen.add(item.id)
        updated.set(item.id, item)
      }
      items = [...updated.values()]
      const validated = normalize({ items, markets, nextId })
      const byId = new Map(validated.items.map((i) => [i.id, i]))
      operations = ops.map((o) => ({ ...o, product: byId.get(o.productId!)!.name }))
      const initial = command.opening ?? []
      if (!Array.isArray(initial)) throw Error('Проверьте данные об остатках.')
      let id = Math.max(0, ...operations.map((o) => o.id))
      for (const line of initial) {
        const card = byId.get(line.id)
        if (!card || !created.delete(line.id) || !card.purchase || card.archived)
          throw Error('Для начального остатка нового товара укажите закупочную цену.')
        const entry: Receipt = {
          id: ++id,
          type: 'in',
          product: card.name,
          productId: card.id,
          date: line.date,
          qty: line.qty,
          price: card.purchase,
          ...(card.supplier ? { supplier: card.supplier } : {}),
        }
        operations.push(entry)
      }
      const first = byId.get(command.items[0].id)!
      const old = dir.items.find((i) => i.id === first.id)
      label =
        seen.size > 1
          ? 'Импорт товаров · ' + seen.size
          : (!old
              ? 'Новый товар'
              : old.archived !== first.archived
                ? first.archived
                  ? 'В архиве'
                  : 'Возвращён из архива'
                : 'Карточка изменена') +
            ' · ' +
            first.name
      break
    }
    case 'drop': {
      const item = items.find((i) => i.id === command.id)
      if (!item) throw Error('Товар не найден.')
      if (ops.some((o) => o.productId === item.id))
        throw Error('У товара есть операции. Его можно перенести в архив.')
      items = items.filter((i) => i.id !== item.id)
      label = 'Удалён товар · ' + item.name
      break
    }
    case 'channel': {
      const { channel, prior, remove } = command
      if (prior !== undefined && !markets.some((m) => m.name === prior)) throw Error('Площадка не найдена.')
      if (prior && channels.some((c) => c === prior) && (remove || channel.name !== prior))
        throw Error('Системную площадку нельзя переименовать или удалить.')
      if (remove && (!prior || ops.some((o) => o.type === 'out' && o.market === prior)))
        throw Error('Нельзя удалить площадку с операциями.')
      markets = prior
        ? markets.flatMap((m) => (m.name === prior ? (remove ? [] : [channel]) : [m]))
        : [...markets, channel]
      if (prior && !remove)
        operations = ops.map((o) =>
          o.type === 'out' && o.market === prior ? { ...o, market: channel.name } : o,
        )
      label =
        (remove ? 'Удалена площадка' : prior ? 'Изменена площадка' : 'Новая площадка') +
        ' · ' +
        (remove ? prior : channel.name)
      break
    }
  }
  return { directory: normalize({ items, markets, nextId }), operations, label }
}
