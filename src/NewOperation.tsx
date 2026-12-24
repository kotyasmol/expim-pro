import { useState, useMemo, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { all, fifo, stock, money, type Operation, type Product, type Filter, type Market } from './ledger'
import { impact } from './book'
import { updateOperation } from './journal'
import { DateField, Switch, Pair } from './ui'

export { Field, kopecks } from './Fields'
import { Field, Choice, kopecks } from './Fields'
import { ItemEditor, MarketEditor, type SaveCatalog } from './Editors'
import type { Directory } from './catalog'
export function NewOperation({
  operations,
  market,
  end,
  save,
  edit,
  startIn,
  dir,
  preferred,
  saveCatalog,
}: {
  operations: Operation[]
  market: Filter
  end: string
  save: (o: Operation, next: Operation[]) => void
  edit?: Operation
  startIn: boolean
  dir: Directory
  preferred?: string
  saveCatalog: SaveCatalog
}) {
  const products = dir.items.filter((i) => !i.archived || i.name === edit?.product)
  const [adding, editor] = useState<'item' | 'place' | null>(null)
  const [type, change] = useState(edit ? Number(edit.type === 'in') : startIn || !products.length ? 1 : 0)
  const rubles = (v: number) => String(v / 100).replace('.', ',')
  const original = edit?.type === 'out' ? edit : null
  const [product, pick] = useState<Product>(edit?.product ?? preferred ?? products[0]?.name ?? '')
  const [place, select] = useState<Market>(original?.market ?? (market === all ? 'Ozon' : market))
  const [date, setDate] = useState(edit?.date ?? end)
  const [count, countTo] = useState(String(edit?.qty ?? 1))
  const card = products.find((i) => i.name === product)
  const [vendor, vendorTo] = useState(edit?.type === 'in' ? (edit.supplier ?? '') : (card?.supplier ?? ''))
  const [price, setPrice] = useState(
    edit
      ? rubles(edit.price)
      : (type ? card?.purchase : card?.retail)
        ? rubles(type ? card!.purchase : card!.retail)
        : '',
  )
  const [fee, setFee] = useState<string | undefined>(original ? rubles(original.fee) : undefined),
    [shipping, setShipping] = useState<string | undefined>(original ? rubles(original.shipping) : undefined),
    [ads, setAds] = useState<string | undefined>(original ? rubles(original.ads) : undefined)
  function applyProduct(item: Directory['items'][number] | undefined, mode = type) {
    pick(item?.name ?? '')
    vendorTo(item?.supplier ?? '')
    const value = mode ? item?.purchase : item?.retail
    setPrice(value ? rubles(value) : '')
  }
  function applyPlace(name: string) {
    select(name)
    setFee(undefined)
    setShipping(undefined)
    setAds(undefined)
  }
  const [error, warn] = useState('')
  const sale = type === 0
  const available = useMemo(
    () => stock(fifo(operations, date).lots.filter((l) => l.product === product)).qty,
    [operations, original, product, date],
  )
  const unit = kopecks(price),
    qty = Number(count)
  const subtotal = unit * qty
  const tariff = dir.markets.find((m) => m.name === place) ?? dir.markets[0]
  const autoFee = Number.isSafeInteger(subtotal)
    ? Number((BigInt(subtotal) * BigInt(tariff.rate) + 5000n) / 10000n)
    : 0
  const actual = [fee ?? rubles(autoFee), shipping ?? rubles(tariff.delivery), ads ?? rubles(tariff.ads)]
  const okQty = /^\d{1,5}$/.test(count) && qty > 0
  function make() {
    const warn = (message: string): never => {
      throw new Error(message)
    }
    if (!okQty) return warn('Укажите целое количество от 1 до 99 999 шт.')
    if (!(unit > 0)) return warn('Укажите цену от 0,01 до 9 999 999,99 ₽.')
    const charges = actual.map((v) => kopecks(v || '0'))
    if (sale && charges.some(isNaN))
      return warn('Проверьте расходы. Допустимы неотрицательные суммы с точностью до копейки.')
    if (!card) return warn('Создайте товар или выберите его в каталоге.')
    const id = edit?.id ?? Math.max(0, ...operations.map((o) => o.id)) + 1
    const entry = { id, product, productId: card.id, date, qty, price: unit }
    const o: Operation = sale
      ? {
          ...entry,
          type: 'out',
          market: place,
          source: original?.market === place ? original?.source : undefined,
          fee: charges[0],
          shipping: charges[1],
          ads: charges[2],
        }
      : { ...entry, type: 'in', ...(vendor.trim() ? { supplier: vendor.trim() } : {}) }
    return { entry: o, next: updateOperation(operations, o) }
  }
  const preview = useMemo(() => {
    if (!okQty || !unit || !date) return null
    try {
      const { entry, next } = make()
      const delta = impact(operations, next)
      return { ...delta, row: delta.after.sales.find((s) => s.id === entry.id) }
    } catch {
      return null
    }
  }, [operations, date, qty, unit, product, dir, vendor, place, fee, shipping, ads, sale, edit, okQty])
  function submit(e: FormEvent) {
    e.preventDefault()
    try {
      const { entry, next } = make()
      save(entry, next)
    } catch (e) {
      return warn((e as Error).message)
    }
  }
  if (adding === 'item')
    return (
      <ItemEditor
        dir={dir}
        end={date || end}
        save={saveCatalog}
        cancel={() => editor(null)}
        done={(i) => {
          editor(null)
          applyProduct(i)
          warn('')
        }}
      />
    )
  if (adding === 'place')
    return (
      <MarketEditor
        operations={operations}
        save={saveCatalog}
        cancel={() => editor(null)}
        done={(m) => {
          editor(null)
          applyPlace(m.name)
          warn('')
        }}
      />
    )
  return (
    <form className="add-form" onSubmit={submit} onChange={() => warn('')}>
      {!edit && (
        <Switch
          variant="types"
          labels={['Продажа', 'Поступление']}
          index={type}
          change={(i) => {
            change(i)
            applyProduct(card, i)
            warn('')
          }}
          name="Вид операции"
        />
      )}
      <DateField label="Дата" value={date} update={setDate} />
      {sale && (
        <div>
          <Choice label="Площадка" value={place} onChange={(v) => (v ? applyPlace(v) : editor('place'))}>
            {dir.markets.map((x) => (
              <option key={x.name}>{x.name}</option>
            ))}
            <option value="">＋ Новая площадка</option>
          </Choice>
          <button type="button" className="inline-add" onClick={() => editor('place')}>
            <Plus />
            Новая площадка
          </button>
        </div>
      )}
      <div>
        {products.length > 0 && (
          <Choice
            label="Товар"
            value={product}
            onChange={(v) => (v ? applyProduct(products.find((p) => p.name === v)) : editor('item'))}
          >
            {products.map((x) => (
              <option key={x.id} value={x.name}>
                {x.name} · {x.article}
              </option>
            ))}
            <option value="">＋ Новый товар</option>
          </Choice>
        )}
        <button type="button" className="inline-add" onClick={() => editor('item')}>
          <Plus />
          Новый товар
        </button>
        {date && product && (!edit || original) && (
          <small>
            На складе {available} шт.{original ? ' с учётом текущей продажи' : ''}
          </small>
        )}
      </div>
      {!sale && (
        <label>
          Поставщик
          <input
            list="vendors"
            maxLength={60}
            placeholder="Введите или выберите"
            value={vendor}
            onChange={(e) => vendorTo(e.target.value)}
          />
          <datalist id="vendors">
            {[
              ...new Set(
                [
                  ...products.map((x) => x.supplier),
                  ...operations.flatMap((o) => (o.type === 'in' ? [o.supplier] : [])),
                ].filter(Boolean),
              ),
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </datalist>
        </label>
      )}
      <div className="fields">
        <Field label="Количество" unit="шт." value={count} onChange={countTo} />
        <Field label="Цена за единицу" value={price} onChange={setPrice} />
      </div>
      {sale && (
        <div className="extra">
          <h3>Расходы на продажу</h3>
          {!!(tariff.rate || tariff.ads || tariff.delivery) && (
            <small>
              Тариф {place} · {tariff.rate / 100}% от выручки
              {fee !== undefined ? ' · комиссия указана вручную' : ''}
              <button type="button" className="inline-add" onClick={() => applyPlace(place)}>
                Применить тариф
              </button>
            </small>
          )}
          <div className="fields">
            <Field label="Комиссия" value={actual[0]} onChange={setFee} optional />
            <Field label="Логистика" value={actual[1]} onChange={setShipping} optional />
            <Field label="Реклама" value={actual[2]} onChange={setAds} optional />
          </div>
        </div>
      )}
      <div className="subtotal">
        <Pair label={sale ? 'Выручка' : 'Сумма закупки'}>{money(okQty && unit ? subtotal : 0)}</Pair>
      </div>
      {preview && (
        <div className="change-preview compact">
          {preview.row && (
            <>
              <Pair label="Себестоимость FIFO">{money(preview.row.cost)}</Pair>
              <Pair label="Безубыточная цена за шт.">
                {money(Math.ceil((preview.row.cost + preview.row.expenses) / qty))}
              </Pair>
            </>
          )}
          <Pair label="Изменение прибыли">
            <b className={preview.profitDelta < 0 ? 'negative' : 'positive'}>
              {preview.profitDelta > 0 ? '+' : ''}
              {money(preview.profitDelta)}
            </b>
          </Pair>
          <Pair label="Склад после записи">{money(preview.after.inventory.value)}</Pair>
          {preview.changedSales.some((s) => s.prior && s.prior.id !== edit?.id) && (
            <small>Изменятся ранее проведённые продажи. Учтена вся история FIFO.</small>
          )}
        </div>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <button className="primary full" type="submit">
        {edit ? 'Сохранить изменения' : sale ? 'Добавить продажу' : 'Добавить поступление'}
      </button>
    </form>
  )
}
