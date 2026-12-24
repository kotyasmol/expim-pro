import { useState, useMemo } from 'react'
import { X } from 'lucide-react'
import { type Book, transition, type Command } from './book'
import { type Task } from './Control'
import { DateField, Pair } from './ui'
import { Field, kopecks } from './Fields'
import { money } from './ledger'

export function Restock({
  book,
  rows,
  date,
  execute,
}: {
  book: Book
  rows: { id: number; qty: number }[]
  date: string
  execute: Task
}) {
  const [day, pick] = useState(date)
  const [lines, set] = useState(() => {
    const byId = new Map(book.directory.items.map((i) => [i.id, i]))
    return rows.map(({ id, qty }) => {
      const item = byId.get(id)!
      return {
        item,
        quantity: String(qty),
        price: item.purchase ? String(item.purchase / 100).replace('.', ',') : '',
        supplier: item.supplier,
      }
    })
  })
  const preview = useMemo(() => {
    try {
      const batch = lines.map((r) => {
        const price = kopecks(r.price)
        if (!/^\d{1,5}$/.test(r.quantity) || +r.quantity < 1 || !(price > 0))
          throw Error('Укажите количество и цену для «' + r.item.name + '».')
        return { id: r.item.id, qty: +r.quantity, price, supplier: r.supplier.trim() }
      })
      const command: Command = { type: 'receive', rows: batch, date: day }
      const next = transition(book, command)
      return {
        command,
        qty: batch.reduce((a, r) => a + r.qty, 0),
        total: batch.reduce((a, r) => a + r.qty * r.price, 0),
        delta: next.history[0].profitDelta,
      }
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [book, lines, day])
  const edit = (i: number, key: 'quantity' | 'price' | 'supplier', value: string) =>
    set(lines.map((l, n) => (n === i ? { ...l, [key]: value } : l)))
  return (
    <div className="work-form catalog-edit">
      <p className="muted">
        Проверьте фактические цены и количество. Уберите неполученные позиции. После подтверждения каждая
        строка станет отдельной партией.
      </p>
      <DateField label="Дата приёмки" value={day} update={pick} />
      {lines.map((l, i) => (
        <div className="receipt-line" key={l.item.id}>
          <div className="editor-header">
            <div>
              <b>{l.item.name}</b>
              <small>{l.item.article}</small>
            </div>
            {lines.length > 1 && (
              <button
                className="bare"
                aria-label={'Убрать ' + l.item.name}
                onClick={() => set(lines.filter((_, k) => k !== i))}
              >
                <X />
              </button>
            )}
          </div>
          <div className="fields">
            <Field
              label="Количество"
              unit="шт."
              value={l.quantity}
              onChange={(v) => edit(i, 'quantity', v)}
            />
            <Field label="Цена за единицу" value={l.price} onChange={(v) => edit(i, 'price', v)} />
          </div>
          <label>
            Поставщик
            <input maxLength={60} value={l.supplier} onChange={(e) => edit(i, 'supplier', e.target.value)} />
          </label>
        </div>
      ))}
      {preview.command ? (
        <div className="change-preview">
          <Pair label={'К приёмке · ' + preview.qty + ' шт.'}>{money(preview.total)}</Pair>
          {!!preview.delta && <Pair label="Изменение прибыли">{money(preview.delta)}</Pair>}
        </div>
      ) : (
        <div role="alert" className="error">
          {preview.error}
        </div>
      )}
      <button
        disabled={!preview.command}
        className="primary full"
        onClick={() => preview.command && execute(preview.command, 'Поступления добавлены', true)}
      >
        Провести приёмку
      </button>
    </div>
  )
}
