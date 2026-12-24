import { useState, type FormEvent } from 'react'
import { Box, Plus, Store } from 'lucide-react'
import {
  emptyItem,
  fold,
  newChannel,
  type Directory,
  type CatalogCommand,
  type Item,
  type Channel,
} from './catalog'
import { channels, money, type Operation } from './ledger'
import { Field, kopecks } from './Fields'
import { DateField, Pair } from './ui'

export type SaveCatalog = (cmd: CatalogCommand, message: string, done?: () => void) => void
const inputPrice = (n: number) => (n ? String(n / 100).replace('.', ',') : '')
const toMoney = (v: string) => kopecks(v.trim() || '0')
function suggest(dir: Directory) {
  let n = dir.nextId,
    code = ''
  const taken = new Set(dir.items.map((i) => fold(i.article)))
  do {
    code = 'SKU-' + String(n++).padStart(3, '0')
  } while (taken.has(fold(code)))
  return code
}
function Suggestions({ values, id }: { values: string[]; id: string }) {
  return (
    <datalist id={id}>
      {[...new Set(values.filter(Boolean))].map((s) => (
        <option key={s}>{s}</option>
      ))}
    </datalist>
  )
}
export function ItemEditor({
  dir,
  edit,
  end,
  save,
  done,
  cancel,
}: {
  dir: Directory
  edit?: Item
  end: string
  save: SaveCatalog
  done?: (item: Item) => void
  cancel?: () => void
}) {
  const [card, set] = useState<Item>(() => edit ?? { ...emptyItem(dir.nextId), article: suggest(dir) })
  const [purchase, buy] = useState(inputPrice(card.purchase)),
    [retail, sell] = useState(inputPrice(card.retail))
  const [qty, quantity] = useState(''),
    [min, minimum] = useState(String(card.minimum || '')),
    [date, pick] = useState(end)
  const [error, warn] = useState('')
  function submit(e: FormEvent) {
    e.preventDefault()
    const item: Item = {
      ...card,
      name: card.name.trim(),
      article: card.article.trim(),
      supplier: card.supplier.trim(),
      category: card.category.trim(),
      ozon: card.ozon.trim(),
      wb: card.wb.trim(),
      retail: toMoney(retail),
      purchase: toMoney(purchase),
      minimum: Number(min),
    }
    if (!/^\d{0,5}$/.test(qty) || !/^\d{0,5}$/.test(min))
      return warn('Укажите целое количество до 99 999 штук.')
    if (!Number.isFinite(item.purchase + item.retail))
      return warn('Проверьте цены. Используйте до двух знаков после запятой.')
    if (+qty && !item.purchase) return warn('Для начального остатка нужна закупочная цена.')
    const cmd: CatalogCommand = {
      type: 'products',
      items: [item],
      opening: +qty ? [{ id: item.id, qty: +qty, date }] : [],
    }
    save(
      cmd,
      edit ? 'Изменения сохранены' : +qty ? 'Товар и поступление добавлены' : 'Товар добавлен',
      done ? () => done(item) : undefined,
    )
  }
  function text(
    field: 'name' | 'article' | 'supplier' | 'category' | 'ozon' | 'wb',
    label: string,
    placeholder: string,
    list?: string,
  ) {
    return (
      <label>
        {label}
        <input
          type="text"
          list={list}
          maxLength={field === 'name' ? 48 : 60}
          required={field === 'name' || field === 'article'}
          value={card[field]}
          placeholder={placeholder}
          onFocus={(e) => e.target.select()}
          onChange={(e) => set({ ...card, [field]: e.target.value })}
        />
      </label>
    )
  }
  return (
    <form className="work-form catalog-edit" onSubmit={submit} onChange={() => warn('')}>
      {cancel && (
        <div className="editor-header">
          <h3>
            <Box />
            Новый товар
          </h3>
          <button type="button" className="bare" onClick={cancel}>
            Назад
          </button>
        </div>
      )}
      {text('name', 'Название товара', 'Например, Термокружка 450 мл')}
      <div className="fields">
        {text('article', 'Артикул', 'CUP-001')}
        {text('category', 'Категория', 'Посуда', 'categories')}
      </div>
      {text('supplier', 'Поставщик', 'Введите или выберите', 'suppliers')}
      <Suggestions id="categories" values={dir.items.map((i) => i.category)} />
      <Suggestions id="suppliers" values={dir.items.map((i) => i.supplier)} />
      <section>
        <h3>Цены за единицу</h3>
        <div className="fields">
          <Field label="Закупочная цена" value={purchase} onChange={buy} optional />
          <Field label="Цена продажи" value={retail} onChange={sell} optional />
        </div>
        <small>Подставим в новые операции. Цены в проведённых документах сохранятся.</small>
      </section>
      <section>
        <h3>Запасы</h3>
        <div className="fields">
          {!edit && <Field label="Начальный остаток" unit="шт." value={qty} onChange={quantity} optional />}
          <Field label="Минимум" unit="шт." value={min} onChange={minimum} optional />
        </div>
        {Number(qty) > 0 && (
          <div className="opening">
            <DateField label="Дата поступления" value={date} update={pick} />
            <Pair label="Стоимость партии">{money(Number(qty) * (toMoney(purchase) || 0))}</Pair>
          </div>
        )}
        <small>
          {!edit ? 'Начальный остаток создаст поступление по закупочной цене. ' : ''}Если запас опустится ниже
          минимума, товар попадёт в список закупок.
        </small>
      </section>
      <section>
        <h3>Артикулы площадок</h3>
        <div className="fields">
          {text('ozon', 'SKU Ozon', 'OZ-CUP')}
          {text('wb', 'SKU Wildberries', 'WB-CUP')}
        </div>
        <small>Эти коды нужны для сверки выгрузок. Для ручной продажи достаточно артикула товара.</small>
      </section>
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      <button className="primary full">
        {!edit && <Plus />}
        {edit ? 'Сохранить изменения' : Number(qty) > 0 ? 'Создать товар и поступление' : 'Создать товар'}
      </button>
    </form>
  )
}

export function MarketEditor({
  edit,
  operations,
  save,
  done,
  cancel,
}: {
  edit?: Channel
  operations: Operation[]
  save: SaveCatalog
  done?: (m: Channel) => void
  cancel?: () => void
}) {
  const current = edit ?? newChannel('')
  const [name, set] = useState(current.name),
    [rate, fee] = useState(inputPrice(current.rate)),
    [delivery, send] = useState(inputPrice(current.delivery)),
    [ads, promo] = useState(inputPrice(current.ads))
  const [confirm, ask] = useState(false)
  const fixed = channels.some((c) => c === edit?.name)
  const used = operations.some((o) => o.type === 'out' && o.market === edit?.name)
  return (
    <form
      className="work-form catalog-edit"
      onSubmit={(e) => {
        e.preventDefault()
        const channel = {
          name: name.trim(),
          rate: toMoney(rate),
          delivery: toMoney(delivery),
          ads: toMoney(ads),
        }
        save(
          { type: 'channel', channel, prior: edit?.name },
          edit ? 'Тариф сохранён' : 'Площадка добавлена',
          done ? () => done(channel) : undefined,
        )
      }}
    >
      {cancel && (
        <div className="editor-header">
          <h3>
            <Store />
            Новая площадка
          </h3>
          <button type="button" className="bare" onClick={cancel}>
            Назад
          </button>
        </div>
      )}
      <label>
        Название площадки
        <input
          required
          disabled={fixed}
          maxLength={32}
          placeholder="Например, Свой магазин"
          value={name}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <Field label="Комиссия от выручки" unit="%" value={rate} onChange={fee} optional />
      <div className="fields">
        <Field label="Логистика" value={delivery} onChange={send} optional />
        <Field label="Реклама" value={ads} onChange={promo} optional />
      </div>
      <small>
        Логистика и реклама указаны за заказ. В новой продаже расходы можно изменить вручную. Тариф не
        пересчитывает прошлые продажи.
      </small>
      <button className="primary full">{edit ? 'Сохранить тариф' : 'Создать площадку'}</button>
      {edit &&
        !fixed &&
        (used ? (
          <small>Площадка используется в журнале. Удаление недоступно.</small>
        ) : (
          <button
            type="button"
            className="control danger full"
            onClick={() =>
              confirm
                ? save({ type: 'channel', channel: edit, prior: edit.name, remove: true }, 'Площадка удалена')
                : ask(true)
            }
          >
            {confirm ? 'Подтвердить удаление' : 'Удалить площадку'}
          </button>
        ))}
    </form>
  )
}
