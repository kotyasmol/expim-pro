import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { ApiError, createStore, verifyReport } from './storage.mjs'

const resources = new Map([
  ['/docs/solution.html', 'text/html'],
  ...['schema', 'report', 'extensions', 'workspaces'].map((name) => ['/sql/' + name + '.sql', 'text/plain']),
])
resources.set('/dist/index.html', 'text/html')
const limit = 384 * 1024
async function parse(req) {
  if (!req.headers['content-type']?.startsWith('application/json') || req.headers['x-expim'] !== '1')
    throw new ApiError(415, 'Ожидается запрос приложения.')
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    if ((size += chunk.length) > limit) throw new ApiError(413, 'Превышен размер пакета.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw new ApiError(400, 'Некорректный JSON.')
  }
}
export function app(file, { secure = false, cookiePath = '/api/' } = {}) {
  if (!/^\/[A-Za-z0-9._/-]*\/$/.test(cookiePath)) throw new Error('Invalid cookie path')
  const store = createStore(file)
  const sweep = setInterval(store.purge, 600000)
  sweep.unref()
  const clients = new Map()
  const server = createServer({ requestTimeout: 12000, headersTimeout: 8000 }, async (req, res) => {
    const send = (status, object) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(JSON.stringify(object))
    }
    try {
      if (req.method === 'GET') {
        const path = req.url.split('?')[0]
        if (path === '/dist/index.html') {
          res.writeHead(302, { Location: '/' })
          return res.end()
        }
        const file = path === '/' || path === '/index.html' ? '/dist/index.html' : path
        const mime = resources.get(file)
        if (mime) {
          const bytes = readFileSync(new URL('..' + file, import.meta.url))
          res.writeHead(200, {
            'Content-Type': mime + '; charset=utf-8',
            'X-Content-Type-Options': 'nosniff',
          })
          return res.end(bytes)
        }
      }
      const cookie = (req.headers.cookie ?? '').match(/(?:^|; *)expim_demo=([a-f0-9]{64})(?:;|$)/)?.[1] ?? ''
      const client = req.socket.remoteAddress
      if (req.url === '/api/health' && req.method === 'GET') return send(200, { ok: true })
      if (req.method === 'GET' && req.url === '/api/state') return send(200, store.read(cookie))
      if (req.method === 'GET' && req.url === '/api/report') {
        const book = store.read(cookie)
        return send(200, verifyReport(book.operations, book.directory))
      }
      if (req.method !== 'POST' || !['/api/start', '/api/commit'].includes(req.url))
        throw new ApiError(404, 'Ресурс не найден.')
      const now = Date.now()
      const bucket = clients.get(client) ?? { since: now, n: 0 }
      if (now - bucket.since > 60000) {
        bucket.n = 0
        bucket.since = now
      }
      if (clients.size > 1000) clients.clear()
      clients.set(client, bucket)
      if (++bucket.n > 180) throw new ApiError(429, 'Слишком много операций. Повторите через минуту.')
      const data = await parse(req)
      if (req.url === '/api/start') {
        if (cookie) {
          try {
            return send(200, store.read(cookie))
          } catch (e) {
            if (e.status !== 401) throw e
          }
        }
        const { id, book } = store.start()
        res.setHeader(
          'Set-Cookie',
          'expim_demo=' +
            id +
            '; Path=' +
            cookiePath +
            '; Max-Age=86400; HttpOnly; SameSite=Strict' +
            (secure ? '; Secure' : ''),
        )
        return send(201, book)
      }
      return send(200, store.commit(cookie, data?.revision, data?.command))
    } catch (e) {
      if (e instanceof ApiError) return send(e.status, { error: e.message })
      console.error('EXPIM:', e.code ?? e.name)
      send(500, { error: 'Сбой при обработке. Обновите журнал и проверьте последнюю версию.' })
    }
  })
  server.on('close', () => {
    clearInterval(sweep)
    store.close()
  })
  return server
}
