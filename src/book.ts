import { fifo, seed, stock, sum, type Operation, type Sold } from './ledger.ts'
import { validate } from './journal.ts'
import {
  bind,
  normalize,
  fromOperations,
  changeCatalog,
  type Directory,
  type CatalogCommand,
} from './catalog.ts'
import { reconcile } from './integration.ts'

export type Entry = {
  revision: number
  time: string
  label: string
  previous?: Directory
  before: Operation[]
  profitDelta: number
  stockDelta: number
  changed: number
}
export type Book = {
  directory: Directory
  revision: number
  operations: Operation[]
  closed: string
  history: Entry[]
}
export type Command =
  | CatalogCommand
  | { type: 'replace'; operations: Operation[]; directory: Directory }
  | { type: 'receive'; rows: { id: number; qty: number; price: number; supplier: string }[]; date: string }
  | { type: 'save'; operations: Operation[] }
  | { type: 'import'; feed: unknown }
  | { type: 'close'; day: string }
  | { type: 'reopen'; reason: string }
  | { type: 'restore'; revision: number }

export function initialBook(): Book {
  const directory = fromOperations(seed)
  return { directory, revision: 0, operations: bind(validate(seed), directory), closed: '', history: [] }
}
const ordered = (rows: Operation[]) => [...rows].sort((a, b) => a.id - b.id)
function locked(operations: Operation[], closed: string) {
  return JSON.stringify(ordered(operations.filter((o) => o.date <= closed)))
}
export function overview(ops: Operation[]) {
  const { sales, lots } = fifo(ops)
  const t = sum(sales)
  const inventory = stock(lots)
  const purchased = ops.reduce((s, o) => s + (o.type === 'in' ? o.price * o.qty : 0), 0)
  const units = ops.reduce((s, o) => s + (o.type === 'in' ? o.qty : 0), 0)
  if (
    inventory.value + t.cost !== purchased ||
    inventory.qty + t.qty !== units ||
    t.revenue - t.cost - t.expenses !== t.profit ||
    t.fee + t.shipping + t.ads !== t.expenses
  )
    throw new Error('Нарушена балансовая сверка. Изменения не сохранены.')
  return { t, inventory, sales, purchased, units }
}
export function impact(before: Operation[], after: Operation[]) {
  const a = overview(before),
    b = overview(after)
  const changes = new Map<number, { prior?: Sold; next?: Sold }>()
  for (const row of a.sales) changes.set(row.id, { prior: row })
  for (const row of b.sales) changes.set(row.id, { ...changes.get(row.id), next: row })
  const changedSales = [...changes.values()].filter(
    ({ prior, next }) =>
      prior?.cost !== next?.cost ||
      prior?.fee !== next?.fee ||
      prior?.ads !== next?.ads ||
      prior?.shipping !== next?.shipping ||
      prior?.revenue !== next?.revenue ||
      prior?.market !== next?.market ||
      prior?.product !== next?.product ||
      prior?.qty !== next?.qty ||
      prior?.date !== next?.date,
  )
  const factors = (['revenue', 'cost', 'fee', 'shipping', 'ads'] as const)
    .map((key) => ({
      key,
      from: a.t[key],
      to: b.t[key],
      contribution: (b.t[key] - a.t[key]) * (key === 'revenue' ? 1 : -1),
    }))
    .filter((f) => f.contribution !== 0)
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
  if (factors.reduce((total, x) => total + x.contribution, 0) !== b.t.profit - a.t.profit)
    throw new Error('Вклад факторов не совпал с изменением прибыли.')
  const old = new Map(before.map((o) => [o.id, JSON.stringify(o)]))
  let changed = 0
  for (const row of after) {
    if (old.get(row.id) !== JSON.stringify(row)) changed++
    old.delete(row.id)
  }
  return {
    before: a,
    after: b,
    factors,
    changedSales,
    changed: changed + old.size,
    profitDelta: b.t.profit - a.t.profit,
    stockDelta: b.inventory.value - a.inventory.value,
  }
}
export function transition(book: Book, command: Command): Book {
  let directory = book.directory,
    operations = book.operations,
    closed = book.closed,
    label = ''
  switch (command.type) {
    case 'products':
    case 'drop':
    case 'channel': {
      const result = changeCatalog(directory, operations, command)
      directory = result.directory
      operations = validate(result.operations)
      label = result.label
      break
    }
    case 'replace':
      directory = normalize(command.directory)
      operations = validate(command.operations)
      label =
        operations.length || directory.items.length ? 'Замена данных и каталога' : 'Журнал и каталог очищены'
      break
    case 'receive': {
      if (!Array.isArray(command.rows) || !command.rows.length || command.rows.length > 5000)
        throw Error('Выберите товары для приёмки.')
      const cards = new Map(directory.items.map((i) => [i.id, i]))
      let serial = Math.max(0, ...operations.map((o) => o.id))
      const lots = command.rows.map((r) => {
        const item = cards.get(r.id)
        if (!item || item.archived)
          throw Error('Проверьте товары в списке. Доступны только активные позиции без повторов.')
        cards.delete(r.id)
        return {
          id: ++serial,
          type: 'in',
          productId: item.id,
          product: item.name,
          date: command.date,
          qty: r.qty,
          price: r.price,
          ...(r.supplier ? { supplier: r.supplier } : {}),
        }
      })
      operations = validate([...operations, ...lots])
      label = 'Приёмка · позиций ' + lots.length + ' · ' + command.date
      break
    }
    case 'save':
      operations = validate(command.operations)
      break
    case 'import': {
      const result = reconcile(operations, command.feed, directory)
      operations = result.operations
      label = result.market + ' · импорт ' + result.changed + ' из ' + result.lines.length
      break
    }
    case 'close': {
      const day = command.day
      if (
        typeof day !== 'string' ||
        !/^20\d\d-\d\d-\d\d$/.test(day) ||
        !Number.isFinite(Date.parse(day)) ||
        new Date(day).toISOString().slice(0, 10) !== day ||
        day <= closed
      )
        throw new Error('Новая дата закрытия должна быть позже предыдущей.')
      closed = day
      label = 'Закрыт период по ' + day
      break
    }
    case 'reopen':
      if (
        !closed ||
        typeof command.reason !== 'string' ||
        command.reason.trim().length < 5 ||
        command.reason.length > 120
      )
        throw new Error('Укажите причину открытия периода от 5 до 120 символов.')
      label = 'Открыт период по ' + closed + ' · ' + command.reason.trim()
      closed = ''
      break
    case 'restore': {
      const item = book.history.find((e) => e.revision === command.revision)
      if (!item || !item.changed) throw new Error('Версия недоступна.')
      operations = validate(item.before)
      directory = normalize(item.previous ?? fromOperations(operations))
      label = 'Восстановлено состояние до изменения №' + item.revision
      break
    }
    default:
      throw new Error('Команда не поддерживается.')
  }
  operations = bind(operations, directory)
  const { lots } = fifo(operations)
  const archived = new Set(directory.items.filter((i) => i.archived).map((i) => i.name))
  if (lots.some((l) => l.left > 0 && archived.has(l.product)))
    throw Error('На складе есть остаток. Перед архивацией завершите продажи или верните товар из архива.')
  if (command.type === 'save' || command.type === 'import') {
    const previous = new Map(book.operations.map((o) => [o.id, JSON.stringify(o)]))
    if (operations.some((o) => archived.has(o.product) && previous.get(o.id) !== JSON.stringify(o)))
      throw Error('Сначала верните товар из архива.')
  }
  if (book.closed && locked(book.operations, book.closed) !== locked(operations, book.closed))
    throw new Error(
      'Период закрыт по ' +
        book.closed +
        '. Для изменения откройте его в разделе «Контроль» и укажите причину.',
    )
  const { profitDelta, stockDelta, changed: rowsChanged } = impact(book.operations, operations)
  const directoryChanged = JSON.stringify(book.directory) !== JSON.stringify(directory)
  const changed = rowsChanged || Number(directoryChanged)
  if (!changed && closed === book.closed) return book
  if (!label) {
    const old = new Map(book.operations.map((o) => [o.id, JSON.stringify(o)]))
    const row =
      operations.find((o) => old.get(o.id) !== JSON.stringify(o)) ??
      book.operations.find((o) => !operations.some((n) => n.id === o.id))
    const kind = row?.type === 'in' ? 'Поступление' : row?.reversalOf ? 'Возврат' : 'Продажа'
    label =
      changed === 1 && row
        ? kind +
          ' №' +
          row.id +
          ' · ' +
          row.product +
          ' · ' +
          (operations.length === book.operations.length
            ? 'изменение'
            : operations.length < book.operations.length
              ? 'удаление'
              : 'добавление')
        : 'Замена журнала · ' + changed + ' записей'
  }
  const revision = book.revision + 1
  const entry: Entry = {
    revision,
    time: new Date().toISOString(),
    before: changed ? book.operations : [],
    previous: changed ? book.directory : undefined,
    label,
    changed,
    profitDelta,
    stockDelta,
  }
  const history = [entry, ...book.history].slice(0, 15)
  return { directory, revision, operations, closed, history }
}

// The next mutation's before-image is the selected version's after-image.
// Administrative events (closing and reopening) do not change operations.
export function afterRevision(book: Book, revision: number) {
  const index = book.history.findIndex((e) => e.revision === revision)
  if (index < 0) throw new Error('Версия недоступна.')
  return (
    book.history
      .slice(0, index)
      .reverse()
      .find((e) => e.changed)?.before ?? book.operations
  )
}
