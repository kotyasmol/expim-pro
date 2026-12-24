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
  const input = (name) => p.locator('dialog label').filter({ hasText: name }).locator('input').first()
  const fill = (name, v) => input(name).fill(v)
  const mug = () => l('.item-row').filter({ hasText: 'CUP-45' }).click()
  try {
    await p.goto(url)
    await check(initial)
    if (!standalone) {
      await click('Контроль')
      await tile('Локальный журнал')
      await click('Открыть демо-базу')
      await done()
    }
    await click('Товары')
    await click('Добавить товар')
    await fill('Название товара', 'Термокружка')
    await fill('Артикул', 'CUP-45')
    await fill('Категория', 'Посуда')
    await fill('Поставщик', 'Урал')
    await fill('Закупочная цена', '600')
    await fill('Цена продажи', '1200')
    await fill('Начальный остаток', '3')
    await fill('Минимум', '4')
    await fill('SKU Ozon', 'CUP-OZ')
    await fill('SKU Wildberries', 'CUP-WB')
    await shot('product-create')
    await click('Создать товар и поступление')
    await done()
    await fit()
    await shot('products')
    await p.getByRole('button', { name: /К закупке/ }).click()
    assert.equal(await l('.item-row').count(), 1)
    await shot('reorder')
    await click('Площадки')
    await click('Добавить площадку')
    await fill('Название площадки', 'Свой магазин')
    await fill('Комиссия от', '7,5')
    await fill('Логистика', '50')
    await fill('Реклама', '10')
    await click('Создать площадку')
    await done()
    await shot('platforms')
    await click('Каталог')
    await mug()
    await click('Продажа')
    await l('dialog select').first().selectOption({ label: 'Свой магазин' })
    assert.equal(await input('Цена за единицу').inputValue(), '1200')
    assert.equal(await input('Комиссия').inputValue(), '90')
    await click('Добавить продажу')
    await done()
    await click('Обзор')
    await check([2060, 8100, 1440, 4000])
    await p.reload()
    await check([2060, 8100, 1440, 4000])
    await click('Товары')
    await mug()
    await shot('product-card')
    await click('Изменить')
    await fill('Название товара', 'Термокружка 450 мл')
    await click('Сохранить изменения')
    await done()
    await click('Операции')
    await l('.ops-search input').fill('CUP-OZ')
    assert.equal(await l('.record:not(.head)').count(), 2)
    await l('.record:not(.head)').first().click()
    await click('Оформить возврат')
    await click('Провести возврат')
    await done()
    await click('Обзор')
    await check([1460, 6900, 1440, 4600])
    await click('Товары')
    await click('Добавить товар')
    await fill('Название товара', 'Кофе')
    await click('Создать товар')
    await done()
    await l('.item-row').filter({ hasText: 'Кофе' }).click()
    await click('В архив')
    await done()
    await p.getByRole('button', { name: /Архив/ }).click()
    await l('.item-row').filter({ hasText: 'Кофе' }).click()
    await click('Вернуть из архива')
    await done()
    await click('Импорт')
    await l('dialog input[type=file]').setInputFiles({
      name: 'items.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        'Артикул;Название;Категория;Поставщик;Закупка;Продажа;Минимум;Ozon SKU;WB SKU\nBK;Записная книжка;Канцелярия;;200;500;1;BK-1;BK-2',
      ),
    })
    await click('Применить изменения · 1')
    await done()
    await l('.item-row').filter({ hasText: 'Записная книжка' }).waitFor()
    await p.getByRole('button', { name: /К закупке/ }).click()
    await click('Принять товары')
    assert((await norm('dialog')).includes('800₽'))
    await click('Провести приёмку')
    await done()
    await click('Обзор')
    await check([1460, 6900, 1440, 5400])
    await click('Товары')
    for (const width of [320, 375, 640, 768, 904, 1024, 1366]) {
      await p.setViewportSize({ width, height: 800 })
      await fit()
      assert(await p.locator('.catalog-head').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      assert(await p.locator('.product-table').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      assert(
        await p.locator('.bar').evaluate((el) => {
          const { left, right } = el.getBoundingClientRect()
          return [...el.querySelectorAll('button')]
            .filter((b) => b.offsetWidth)
            .every((b) => {
              const rect = b.getBoundingClientRect()
              return rect.left >= left - 1 && rect.right <= right + 1
            })
        }),
      )
    }
    await click('Склад')
    await click('Добавить операцию')
    await click('Новый товар')
    await fill('Название товара', 'Книга')
    await click('Создать товар')
    await fill('Цена за единицу', '400')
    assert.equal(await l('dialog select').last().inputValue(), 'Книга')
    await click('Добавить поступление')
    await done()
    await click('Обзор')
    await check([1460, 6900, 1440, 5800])
    await l('.profile-btn').click()
    await click('Мои данные')
    await click('Очистить журнал')
    await l('dialog button.primary').click()
    await done()
    assert.equal(await l('.item-row').count(), 0)
    await click('Добавить товар')
    await fill('Название товара', 'Мой первый товар')
    await fill('Начальный остаток', '1')
    await fill('Закупочная цена', '100')
    await click('Создать товар и поступление')
    await done()
    await click('Склад')
    assert.equal(await l('button.stock-row').count(), 1)
    await click('Обзор')
    await check([0, 0, 0, 100])
    assert.deepEqual(errors, [])
    console.log('CATALOG PASS', engine.name(), url)
  } catch (e) {
    console.error((await p.locator('body').innerText()).slice(-850))
    await shot('catalog-failed')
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
