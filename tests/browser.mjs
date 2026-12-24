import { chromium, webkit } from 'playwright'
import { pathToFileURL } from 'node:url'
import { strict as assert } from 'node:assert'
import { fileURLToPath } from 'node:url'
const base = fileURLToPath(new URL('../', import.meta.url))
const viz = process.env.EXPIM_SHOTS
const live = process.argv[2]?.startsWith('https://')
const standalone = process.argv[2] === 'file'
let server
if (!live && !standalone) {
  const { app } = await import(pathToFileURL(base + '/server/app.mjs'))
  server = app(':memory:')
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
}
const url = live
  ? process.argv[2]
  : standalone
    ? pathToFileURL(base + '/dist/index.html').href
    : 'http://127.0.0.1:' + server.address().port + '/'
async function test(engine, small) {
  const browser = await engine.launch({ headless: true })
  const p = await browser.newPage({
    locale: 'ru-RU',
    viewport: small ? { width: 390, height: 844 } : { width: 1536, height: 1024 },
    offline: standalone && !small,
  })
  const errors = []
  p.setDefaultTimeout(12000)
  p.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) {
      console.log(m.text().slice(0, 320))
      errors.push(m.type())
    }
  })
  p.on('pageerror', (err) => {
    console.log(err.message)
    errors.push(err.message)
  })
  const l = (s) => p.locator(s),
    click = (name) => p.getByRole('button', { name, exact: true }).click(),
    tile = (s) => l('.action-tile').filter({ hasText: s }).first().click()
  const shot = async (label) => {
    if (!viz) return
    await p.waitForTimeout(300)
    await p.screenshot({
      path: viz + '/pro-' + (live ? 'live-' : '') + label + (small ? '-mobile' : '') + '.png',
      fullPage: true,
    })
  }
  const check = async (vals) => {
    await l('.kpi').first().waitFor()
    await p.waitForFunction(
      (vals) =>
        [...document.querySelectorAll('.kpi strong')]
          .map((e) => e.textContent.replace(/\s|₽/g, ''))
          .join(',') === vals.join(','),
      vals,
    )
    console.log(engine.name(), vals.join('/'))
  }
  const initial = [1610, 6900, 1290, 2800]
  const done = () => l('dialog').waitFor({ state: 'detached' })
  const norm = async (selector) => (await l(selector).first().innerText()).replace(/\s/g, '')
  const close = () => click('Закрыть')
  const fit = async () =>
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  try {
    await p.goto(url)
    await check(initial)
    await fit()
    await p.evaluate(() => document.fonts.ready)
    await shot('overview')
    await tile('Расчёт цены')
    assert((await norm('.change-preview')).includes('Цена'))
    await shot('model')
    await close()
    await click('Контроль')
    await fit()
    await shot('control')
    if (!standalone) {
      await tile('Локальный журнал')
      await click('Открыть демо-базу')
      await done()
      await l('.mode-line').waitFor()
    }
    await tile('Сверка с площадками')
    assert((await norm('dialog')).includes('1520₽'))
    await shot('sync')
    await click('Применить изменения · 1')
    await done()
    await click('Обзор')
    await check([1520, 6900, 1380, 2800])
    await p.reload()
    await check([1520, 6900, 1380, 2800])
    await click('Контроль')
    await tile('Сверка с площадками')
    await l('.synced').waitFor()
    await close()
    await tile('История изменений')
    await click('Сравнить и восстановить')
    assert((await norm('dialog')).includes('Чтоизменилосьвверсии№1'))
    assert((await norm('dialog')).includes('Есливосстановитьсейчас'))
    await click('Вернуть состояние до №1')
    await done()
    await click('Обзор')
    await check(initial)
    await click('Операции')
    await fit()
    await l('button.record').nth(2).click()
    await click('Оформить возврат')
    await l('dialog .fields input').last().fill('50')
    await shot('return')
    await click('Провести возврат')
    await done()
    await click('Возвраты')
    assert.equal(await l('button.record').count(), 1)
    await click('Обзор')
    await check([860, 5400, 1340, 3600])
    await click('Контроль')
    await tile('Защита периода')
    await click('Закрыть период')
    await done()
    await tile('Сверка с площадками')
    assert((await norm('.error')).includes('закрыт'))
    await close()
    await tile('Защита периода')
    await l('dialog input').fill('Сверка комиссий')
    await click('Открыть период')
    await done()
    await click('Обзор')
    await l('.profile-btn').click()
    await click('Вернуть исходные данные')
    await l('dialog .primary').click()
    await done()
    await check(initial)
    await click('Добавить операцию')
    await l('dialog .fields input').nth(1).fill('1500')
    assert((await norm('dialog .change-preview')).includes('+500₽'))
    await click('Добавить продажу')
    await done()
    await check([2110, 8400, 1290, 1800])
    if (!standalone) {
      await click('Контроль')
      await tile('Серверная демо-база')
      await click('Открыть локальный журнал')
      await done()
      await click('Обзор')
      await check(initial)
    }
    for (const width of [320, 375, 640, 768, 1024, 1366]) {
      await p.setViewportSize({ width, height: 800 })
      await fit()
      await click('Контроль')
      await fit()
      await click('Обзор')
    }
    assert.deepEqual(errors, [])
    console.log('PASS', engine.name(), url)
  } catch (e) {
    console.error((await p.locator('body').innerText()).slice(-900))
    await shot('failed')
    throw e
  } finally {
    await browser.close()
  }
}
try {
  await test(chromium, false)
  await test(webkit, true)
} finally {
  server?.close()
}
