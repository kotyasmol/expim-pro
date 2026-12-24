import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { initialBook, transition } from '../src/book.ts'
import { bind, fromOperations, normalize } from '../src/catalog.ts'
import { fifo } from '../src/ledger.ts'
import { checkedGroups, populate } from '../src/database.ts'

const sql = (name) => readFileSync(new URL('../sql/' + name + '.sql', import.meta.url), 'utf8')
const schema = sql('schema'),
  query = sql('report')
const ttl = 86400000
export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
// Build a bounded, isolated report and compare with the domain ledger before publication.
export function verifyReport(ops, directory = fromOperations(ops)) {
  const view = new DatabaseSync(':memory:')
  try {
    view.exec(schema + '\nBEGIN; PRAGMA defer_foreign_keys=ON;')
    populate(
      ops,
      (name, rows) => {
        if (!rows.length) return
        const st = view.prepare('INSERT INTO ' + name + ' VALUES (' + rows[0].map(() => '?').join(',') + ')')
        for (const row of rows) st.run(...row)
      },
      directory,
    )
    view.exec('COMMIT')
    const result = view.prepare(query).all({ ':start': null, ':end': null, ':market': null })
    checkedGroups(result, fifo(ops).sales)
    return result
  } finally {
    view.close()
  }
}
export function createStore(file, clock = Date.now) {
  const db = new DatabaseSync(file)
  db.exec(sql('workspaces'))
  if (
    !db
      .prepare('PRAGMA table_info(workspaces)')
      .all()
      .some((col) => col.name === 'directory')
  )
    db.exec(
      'ALTER TABLE workspaces ADD COLUMN directory TEXT CHECK(directory IS NULL OR json_valid(directory))',
    )
  const purge = () => db.prepare('DELETE FROM workspaces WHERE expires_at<=?').run(clock())
  purge()
  function read(id) {
    const row = db.prepare('SELECT * FROM workspaces WHERE id=? AND expires_at>?').get(id, clock())
    if (!row) throw new ApiError(401, 'Демо-сессия закончилась. Начните новую в разделе «Контроль».')
    const entries = db
      .prepare('SELECT details FROM journal_versions WHERE workspace_id=? ORDER BY revision DESC LIMIT 15')
      .all(id)
    const ops = JSON.parse(row.operations)
    const directory = normalize(row.directory ? JSON.parse(row.directory) : fromOperations(ops))
    return {
      directory,
      revision: row.revision,
      closed: row.closed,
      operations: bind(ops, directory),
      history: entries.map((e) => JSON.parse(e.details)),
    }
  }
  function start() {
    purge()
    if (db.prepare('SELECT count(*) AS n FROM workspaces').get().n >= 250)
      throw new ApiError(503, 'Все демо-сессии заняты. Доступен автономный режим.')
    const id = randomBytes(32).toString('hex')
    const book = initialBook()
    db.prepare(
      'INSERT INTO workspaces(id,revision,closed,operations,expires_at,directory) VALUES(?,0,?,?,?,?)',
    ).run(id, '', JSON.stringify(book.operations), clock() + ttl, JSON.stringify(book.directory))
    return { id, book }
  }
  function commit(id, version, command) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const current = read(id)
      if (version !== current.revision)
        throw new ApiError(409, 'Журнал изменён в другой вкладке. Обновите страницу и повторите изменение.')
      let next
      try {
        if (command?.type === 'save' && command.operations?.length > 250)
          throw new Error('В демо-базе доступно до 250 операций.')
        next = transition(current, command)
      } catch (e) {
        throw new ApiError(422, e instanceof TypeError ? 'Проверьте параметры команды.' : e.message)
      }
      if (next !== current) {
        if (next.operations.length > 250) throw new ApiError(422, 'В демо-базе доступно до 250 операций.')
        if (next.directory.items.length > 250) throw new ApiError(422, 'В демо-базе доступно до 250 товаров.')
        verifyReport(next.operations, next.directory)
        db.prepare(
          'UPDATE workspaces SET revision=?,closed=?,operations=?,directory=? WHERE id=? AND revision=?',
        ).run(
          next.revision,
          next.closed,
          JSON.stringify(next.operations),
          JSON.stringify(next.directory),
          id,
          version,
        )
        db.prepare('INSERT INTO journal_versions VALUES (?,?,?)').run(
          id,
          next.revision,
          JSON.stringify(next.history[0]),
        )
        db.prepare('DELETE FROM journal_versions WHERE workspace_id=? AND revision<=?').run(
          id,
          next.revision - 15,
        )
      }
      db.exec('COMMIT')
      return next
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  return { start, read, commit, purge, close: () => db.close() }
}
