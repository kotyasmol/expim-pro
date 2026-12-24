import { useState } from 'react'
import { FileDown, Upload, Database, Trash2 } from 'lucide-react'
import { dateText, money, rangeLabel, type Operation } from './ledger'
import type { Directory } from './catalog'
import { readBackup, downloadFile, backupJSON, fullPeriod, validate } from './journal'
import type { Open } from './ui'

export function DataTools({
  operations,
  directory,
  bytes,
  open,
  replace,
}: {
  operations: Operation[]
  directory: Directory
  bytes: Uint8Array
  open: Open
  replace: (ops: Operation[], directory: Directory) => void
}) {
  const [backup, setBackup] = useState<ReturnType<typeof readBackup> | null>(null)
  const [error, warn] = useState('')
  return (
    <div className="prose">
      <h3>Журнал операций</h3>
      <p>
        {operations.length
          ? rangeLabel(fullPeriod(operations)) + ' · Записей ' + operations.length
          : 'Пока нет записей'}
      </p>
      <p>
        Копия JSON переносит каталог, площадки и все операции на другое устройство. История версий и защита
        периода останутся в этом журнале.
      </p>
      <button
        className="primary full"
        onClick={() =>
          downloadFile(
            'EXPIM.json',
            new Blob([backupJSON(operations, directory)], { type: 'application/json' }),
          )
        }
      >
        <FileDown />
        Сохранить копию JSON
      </button>
      <button
        className="control full"
        onClick={() =>
          downloadFile('EXPIM.sqlite', new Blob([new Uint8Array(bytes)], { type: 'application/vnd.sqlite3' }))
        }
      >
        <Database />
        Выгрузить базу SQLite
      </button>
      <h3>Восстановление из копии</h3>
      <label className="upload">
        <Upload />
        Выбрать файл JSON
        <input
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file) return
            e.target.value = ''
            warn('')
            setBackup(null)
            try {
              if (file.size > 3000000) throw new Error('Размер файла превышает 3 МБ.')
              setBackup(readBackup(await file.text()))
            } catch (e) {
              warn((e as Error).message)
            }
          }}
        />
      </label>
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      {backup && (
        <>
          <p>
            Товаров в копии {backup.directory.items.length}. Записей {backup.operations.length}.{' '}
            {backup.operations.length ? rangeLabel(fullPeriod(backup.operations)) : ''} Текущий журнал будет
            заменён. Сохраните его копию перед восстановлением.
          </p>
          <button className="primary full" onClick={() => replace(backup.operations, backup.directory)}>
            Заменить журнал
          </button>
        </>
      )}
      <h3>Начать с нуля</h3>
      <p>
        Можно очистить каталог и операции и начать с собственных товаров. Тестовые данные доступны в меню
        «ЕВ».
      </p>
      <button
        className="control full danger"
        disabled={
          !operations.length &&
          !directory.items.length &&
          directory.markets.length === 2 &&
          !directory.markets.some((m) => m.rate || m.ads || m.delivery)
        }
        onClick={() => open({ kind: 'clear' })}
      >
        <Trash2 />
        Очистить журнал
      </button>
    </div>
  )
}

export function RemoveOperation({
  item,
  operations,
  remove,
  back,
}: {
  item: Operation
  operations: Operation[]
  remove: (ops: Operation[]) => void
  back: () => void
}) {
  let error = ''
  const remaining = operations.filter((o) => o.id !== item.id)
  try {
    validate(remaining)
  } catch (e) {
    error = (e as Error).message
  }
  return (
    <div className="prose">
      <h3>
        {item.product} · {dateText(item.date)}
      </h3>
      <p>
        {item.type === 'in' ? 'Поступление' : item.market + (item.reversalOf ? ' · Возврат' : ' · Продажа')} ·{' '}
        {item.qty} шт. × {money(item.price)}. После удаления пересчитаются все последующие списания и прибыль.
      </p>
      {error ? (
        <div className="error" role="alert">
          Удаление невозможно. {error}
        </div>
      ) : (
        <button className="primary full" onClick={() => remove(remaining)}>
          Удалить операцию
        </button>
      )}
      <button className="control full" onClick={back}>
        Отмена
      </button>
    </div>
  )
}
