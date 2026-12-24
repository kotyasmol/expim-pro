import { app } from './app.mjs'
const port = Number(process.env.PORT ?? 3010)
const host = process.env.HOST ?? '127.0.0.1'
const server = app(process.env.EXPIM_DB ?? 'expim-demo.sqlite', {
  cookiePath: process.env.COOKIE_PATH,
  secure: process.env.SECURE_COOKIES === '1',
})
server.listen(port, host, () => console.log('EXPIM http://' + host + ':' + port))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close())
