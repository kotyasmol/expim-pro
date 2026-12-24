import { initialBook, transition, type Book, type Command } from './book.ts'
import { bind, normalize, fromOperations } from './catalog.ts'
import { validate } from './journal.ts'
const localKey = 'expim:pro:v1'
const remoteKey = 'expim:remote:v1'
export type Workspace = { book: Book; remote: boolean; warning: string }
export const hosted = location.protocol === 'http:' || location.protocol === 'https:'
async function api(action: string, body?: object): Promise<Book> {
  let response
  try {
    response = await fetch('./api/' + action, {
      method: body ? 'POST' : 'GET',
      headers: { 'X-Expim': '1', 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(9000),
    })
  } catch {
    throw new Error('Нет связи с демо-базой. Обновите страницу для проверки версии журнала.')
  }
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('API недоступен. Запустите npm start или откройте автономный режим.')
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Не удалось сохранить данные.')
  return result
}
function local(): Workspace {
  try {
    const saved = localStorage.getItem(localKey)
    const book: Book = saved ? JSON.parse(saved) : initialBook()
    const ops = validate(book.operations)
    book.directory = normalize(book.directory ?? fromOperations(ops))
    book.operations = bind(ops, book.directory)
    if (!Array.isArray(book.history) || typeof book.closed !== 'string' || !Number.isInteger(book.revision))
      throw Error()
    return { book, remote: false, warning: '' }
  } catch {
    return {
      book: initialBook(),
      remote: false,
      warning: 'Локальный журнал недоступен. Открыта временная копия примера.',
    }
  }
}
export async function loadWorkspace() {
  try {
    if (hosted && localStorage.getItem(remoteKey) === '1') {
      return { book: await api('state'), remote: true, warning: '' }
    }
  } catch {
    try {
      localStorage.removeItem(remoteKey)
    } catch {
      /* storage disabled */
    }
    return {
      ...local(),
      warning: 'Демо-сессия истекла или сервер недоступен. Открыт отдельный локальный журнал.',
    }
  }
  return local()
}
export async function switchMode(remote: boolean): Promise<Workspace> {
  const next = remote ? { book: await api('start', {}), remote: true, warning: '' } : local()
  try {
    localStorage.setItem(remoteKey, remote ? '1' : '0')
  } catch {
    /* current session only */
  }
  return next
}
export async function persistCommand(current: Workspace, command: Command): Promise<Workspace> {
  if (current.remote) {
    const book = await api('commit', { revision: current.book.revision, command })
    return { book, remote: true, warning: '' }
  }
  const write = () => saveLocal(current, command)
  if (hosted && navigator.locks) return navigator.locks.request(localKey, write)
  return write()
}
function saveLocal(current: Workspace, command: Command): Workspace {
  const book = transition(current.book, command)
  try {
    const existing = localStorage.getItem(localKey)
    if (existing && JSON.parse(existing).revision !== current.book.revision) throw new RangeError()
    const saved = { ...book, history: [...book.history] }
    while (saved.history.length > 1 && JSON.stringify(saved).length > 2000000) saved.history.pop()
    localStorage.setItem(localKey, JSON.stringify(saved))
    return { book: saved, remote: false, warning: '' }
  } catch (e) {
    if (e instanceof RangeError)
      throw new Error('Журнал изменён в другой вкладке. Обновите страницу перед сохранением.')
    return {
      book,
      remote: false,
      warning: 'Изменения доступны до перезагрузки. Скачайте копию через меню «ЕВ».',
    }
  }
}
