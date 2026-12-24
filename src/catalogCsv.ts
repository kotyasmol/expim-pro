import { emptyItem, fold, type Directory, type Item } from './catalog.ts'
const columns = [
  'Артикул',
  'Название',
  'Категория',
  'Поставщик',
  'Закупка',
  'Продажа',
  'Минимум',
  'Ozon SKU',
  'WB SKU',
]
export const template =
  '\uFEFF' + columns.join(';') + '\r\nCUP-001;Термокружка;Посуда;Урал;650,50;1290;4;OZ-CUP;WB-CUP\r\n'
const escaped = (s: string) => '"' + s.replaceAll('"', '""') + '"'
const money = (n: number) => (n / 100).toFixed(2).replace('.', ',')
export function catalogCSV(items: Item[]) {
  return (
    '\uFEFF' +
    columns.join(';') +
    '\r\n' +
    items
      .map((i) =>
        [
          i.article,
          i.name,
          i.category,
          i.supplier,
          money(i.purchase),
          money(i.retail),
          String(i.minimum),
          i.ozon,
          i.wb,
        ]
          .map(escaped)
          .join(';'),
      )
      .join('\r\n')
  )
}
function split(line: string, separator: string) {
  let quoted = false,
    word = ''
  const values: string[] = []
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"' && quoted && line[i + 1] === '"') {
      word += '"'
      i++
    } else if (c === '"') quoted = !quoted
    else if (c === separator && !quoted) {
      values.push(word.trim())
      word = ''
    } else word += c
  }
  if (quoted) throw Error('Незакрытые кавычки в CSV.')
  return [...values, word.trim()]
}
export function readCSV(text: string, dir: Directory) {
  const [first, ...rows] = text.trim().split(/\r?\n/)
  const sep = first.includes(';') ? ';' : ','
  if (split(first, sep).map(fold).join('|') !== columns.map(fold).join('|'))
    throw Error('Заголовок не совпадает. Скачайте шаблон CSV и оставьте порядок столбцов.')
  if (!rows.length || rows.length > 5000) throw Error('Выберите файл с 1–5 000 строками товаров.')
  const existing = new Map(dir.items.map((i) => [fold(i.article), i]))
  const seen = new Set<string>()
  let next = dir.nextId,
    added = 0
  const items = rows.map((line, i) => {
    const fields = split(line, sep)
    const [article, name, category, supplier, buy, sell, minimum, ozon, wb] = fields
    const prefix = 'Строка ' + (i + 2) + '. '
    if (fields.length !== 9 || !article || !name)
      throw Error(prefix + 'Нужны девять столбцов, артикул и название.')
    const key = fold(article)
    if (seen.has(key)) throw Error(prefix + 'Артикул «' + article + '» повторяется.')
    seen.add(key)
    const old = existing.get(key)
    if (!old) added++
    const price = (v: string) => {
      if (!/^\d{1,7}([.,]\d{1,2})?$/.test(v || '0')) throw Error(prefix + 'Проверьте цену в рублях.')
      return Math.round(Number(v.replace(',', '.')) * 100)
    }
    if (!/^\d{1,5}$/.test(minimum || '0')) throw Error(prefix + 'Минимум указывается в штуках.')
    return {
      ...(old ?? emptyItem(next++)),
      name,
      article,
      category,
      supplier,
      ozon,
      wb,
      purchase: price(buy),
      retail: price(sell),
      minimum: Number(minimum),
    }
  })
  return { items, added, updated: items.length - added }
}
export function reorderCSV(rows: { item: Item; qty: number }[]) {
  return (
    '\uFEFFАртикул;Название;Поставщик;Остаток;Минимум;К закупке;Цена;Сумма\r\n' +
    rows
      .filter(({ item, qty }) => !item.archived && item.minimum > qty)
      .map(({ item: i, qty }) => {
        const n = i.minimum - qty
        return [
          i.article,
          i.name,
          i.supplier,
          String(qty),
          String(i.minimum),
          String(n),
          i.purchase ? money(i.purchase) : '',
          i.purchase ? money(i.purchase * n) : '',
        ]
          .map(escaped)
          .join(';')
      })
      .join('\r\n')
  )
}
