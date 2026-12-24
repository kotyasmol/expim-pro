import { validTitle } from './catalog.ts'
import { all, fifo, week, type Operation, type Range } from './ledger.ts'

export const version = 'expim-3'
const bad = 'Неверный формат операции. Используйте резервную копию EXPIM.'
const integer = (n: unknown, min: number, max: number) =>
  Number.isSafeInteger(n) && Number(n) >= min && Number(n) <= max
export function fullPeriod(ops: Operation[]): Range {
  if (!ops.length) return week
  const days = ops.map((o) => o.date).sort()
  return { start: days[0], end: days.at(-1)! }
}
function fields(data: unknown): Operation[] {
  if (!Array.isArray(data)) throw new Error(bad)
  if (data.length > 5000) throw new Error('В локальной версии доступно до 5 000 операций.')
  const ids = new Set<number>()
  const sources = new Set<string>()
  const names = new Map<string, string>()
  let volume = 0
  const ops = data.map((o): Operation => {
    if (
      !o ||
      !integer(o.id, 1, 2147483647) ||
      ids.has(o.id) ||
      !integer(o.qty, 1, 99999) ||
      !integer(o.price, 1, 999999999)
    )
      throw new Error(bad)
    ids.add(o.id)
    if (
      typeof o.date !== 'string' ||
      !/^20\d\d-\d\d-\d\d$/.test(o.date) ||
      !Number.isFinite(Date.parse(o.date)) ||
      new Date(o.date).toISOString().slice(0, 10) !== o.date
    )
      throw new Error('Проверьте дату операции. Допустимы даты с 2000 по 2099 год.')
    if (
      typeof o.product !== 'string' ||
      !/^[\p{L}\p{N}][^\p{C}]{0,47}$/u.test(o.product) ||
      o.product.trim() !== o.product
    )
      throw new Error('Название товара должно начинаться с буквы или цифры и содержать до 48 символов.')
    const k = o.product.toLowerCase()
    if (names.has(k) && names.get(k) !== o.product)
      throw new Error('Товар с таким названием уже есть. Выберите его из списка.')
    names.set(k, o.product)
    const { id, product, date, price, qty } = o
    if (o.productId !== undefined && !integer(o.productId, 1, 2147483647)) throw Error(bad)
    if (o.type === 'in' && o.supplier !== undefined && !validTitle(o.supplier, 60))
      throw Error('Проверьте имя поставщика.')
    const base = { id, product, date, price, qty, ...(o.productId ? { productId: o.productId } : {}) }
    volume += qty * price
    if (o.type === 'in') return { ...base, type: 'in', ...(o.supplier ? { supplier: o.supplier } : {}) }
    const { market, fee, shipping, ads } = o
    if (
      o.type !== 'out' ||
      !validTitle(market, 32) ||
      market === all ||
      ![fee, shipping, ads].every((n) => integer(n, 0, 999999999))
    )
      throw new Error(bad)
    volume += fee + shipping + ads
    const sale: Extract<Operation, { type: 'out' }> = { ...base, type: 'out', market, fee, shipping, ads }
    if (o.reversalOf !== undefined) {
      if (!integer(o.reversalOf, 1, 2147483647) || fee || ads || o.source)
        throw new Error('Укажите продажу и только обратную доставку для возврата.')
      sale.reversalOf = o.reversalOf
    }
    if (o.source !== undefined) {
      const { externalId, revision } = o.source ?? {}
      if (
        typeof externalId !== 'string' ||
        !/^[A-Za-z0-9._-]{1,60}$/.test(externalId) ||
        !integer(revision, 1, 2147483647)
      )
        throw new Error('Некорректный внешний номер или версия операции.')
      const key = market + ':' + externalId
      if (sources.has(key)) throw new Error('Повтор внешнего номера продажи ' + externalId)
      sources.add(key)
      sale.source = { externalId, revision }
    }
    return sale
  })
  if (!Number.isSafeInteger(volume)) throw new Error('Суммарный оборот превышает лимит точного расчёта.')
  return ops
}
// Validate even rows that would be skipped as stale or already processed.
// A feed alone has no opening stock, so FIFO is checked only after merging.
export function checkFeedRows(rows: Operation[]) {
  fields(rows.map((row, i) => ({ ...row, id: i + 1 })))
}
export function validate(data: unknown) {
  const ops = fields(data)
  fifo(ops)
  return ops
}

export function updateOperation(ops: Operation[], entry: Operation) {
  return validate([...ops.filter((o) => o.id !== entry.id), entry].sort((a, b) => a.id - b.id))
}
export const encode = (operations: Operation[]) => JSON.stringify({ version, operations })
export function decode(text: string) {
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Выберите файл JSON с резервной копией EXPIM.')
  }
  if (data?.version !== version && data?.version !== 'expim-2')
    throw new Error('Неизвестный формат копии. Выберите файл JSON из меню EXPIM.')
  return validate(data.operations)
}
export function downloadFile(filename: string, blob: Blob) {
  const link = document.createElement('a')
  link.download = filename
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}

import { bind, normalize, fromOperations, type Directory } from './catalog.ts'
export const backupJSON = (operations: Operation[], directory: Directory) =>
  JSON.stringify({ version: 'expim-4', operations, directory })
export function readBackup(text: string) {
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw Error('Не удалось прочитать файл JSON.')
  }
  const operations = data?.version === 'expim-4' ? validate(data.operations) : decode(text)
  const directory = normalize(data?.version === 'expim-4' ? data.directory : fromOperations(operations))
  return { operations: bind(operations, directory), directory }
}
