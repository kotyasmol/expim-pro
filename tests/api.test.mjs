import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from '../server/app.mjs'
import { createStore } from '../server/storage.mjs'
import { sampleOzon } from '../src/integration.ts'
const cmd = { type: 'import', feed: sampleOzon }
test('Сессии разделены, невалидные операции откатываются, база переживает перезапуск, доступ истекает через сутки', () => {
  let now = 0
  const dir = mkdtempSync(join(tmpdir(), 'expim-'))
  const file = join(dir, 'journal.db')
  let store = createStore(file, () => now)
  try {
    const a = store.start(),
      b = store.start()
    store.commit(a.id, 0, cmd)
    assert.throws(
      () => store.commit(a.id, 1, { type: 'save', operations: [a.book.operations[3]] }),
      /не хватает/,
    )
    assert.equal(store.read(b.id).revision, 0)
    assert.equal(store.read(a.id).history.length, 1)
    store.close()
    store = createStore(file, () => now)
    assert.equal(store.read(a.id).revision, 1)
    now = 86400000
    assert.throws(
      () => store.read(a.id),
      (e) => e.status === 401,
    )
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
test('HTTP API отклоняет запрос без сессии, защищает от потери параллельной записи и отдаёт SQL-отчёт', async () => {
  const api = app(':memory:', { secure: true })
  await new Promise((ok, fail) => api.once('error', fail).listen(0, '127.0.0.1', ok))
  try {
    const root = 'http://127.0.0.1:' + api.address().port + '/api/'
    const headers = { 'Content-Type': 'application/json', 'X-Expim': '1' }
    const post = (path, value) => fetch(root + path, { method: 'POST', headers, body: JSON.stringify(value) })
    assert.equal((await fetch(root + 'state')).status, 401)
    const start = await post('start', {})
    assert.equal(start.status, 201)
    const cookie = start.headers.get('set-cookie')
    assert.match(cookie, /HttpOnly; SameSite=Strict; Secure/)
    headers.Cookie = cookie.split(';')[0]
    const data = { revision: 0, command: cmd }
    const twins = await Promise.all([post('commit', data), post('commit', data)])
    assert.deepEqual(twins.map((r) => r.status).sort(), [200, 409])
    const rows = await (await fetch(root + 'report', { headers })).json()
    assert.equal(rows.find((r) => r.kind === 'total').profit, 152000)
    assert.equal(
      (await post('commit', { revision: 1, command: { type: 'save', operations: [{}] } })).status,
      422,
    )
    assert.equal((await post('commit', { revision: 1, command: cmd })).status, 200)
    assert.equal((await (await fetch(root + 'state', { headers })).json()).revision, 1)
    delete headers['X-Expim']
    assert.equal((await post('start', {})).status, 415)
  } finally {
    await new Promise((ok) => api.close(ok))
  }
})
