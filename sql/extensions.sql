-- Проект следующего этапа. Применяется поверх schema.sql, в локальный отчёт не включён.
-- В рабочей системе каждому кабинету продавца нужен собственный справочник SKU.
PRAGMA foreign_keys = ON;

CREATE TABLE import_batches (
    id INTEGER PRIMARY KEY,
    market TEXT NOT NULL,
    seller_id TEXT NOT NULL,
    stream TEXT NOT NULL,
    date_from TEXT NOT NULL,
    date_to TEXT NOT NULL,
    cursor TEXT,
    status TEXT NOT NULL CHECK(status IN ('loading','checking','complete','failed')),
    loaded_rows INTEGER NOT NULL DEFAULT 0,
    control_amount INTEGER,
    UNIQUE (id, market, seller_id)
) STRICT;

CREATE TABLE source_events (
    id INTEGER PRIMARY KEY,
    market TEXT NOT NULL,
    seller_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    external_id TEXT NOT NULL,
    line_id TEXT NOT NULL,
    UNIQUE (market, seller_id, kind, external_id, line_id),
    UNIQUE (id, market, seller_id)
) STRICT;

-- Повтор текущего содержания пропускается. Для разных версий одного события
-- сохраняем и бизнес-дату, и момент получения, в том числе при возврате к старым суммам.
CREATE TABLE event_versions (
    event_id INTEGER NOT NULL,
    revision INTEGER NOT NULL CHECK(revision > 0),
    market TEXT NOT NULL,
    seller_id TEXT NOT NULL,
    batch_id INTEGER NOT NULL,
    effective_on TEXT NOT NULL,
    source_updated_at TEXT,
    received_at TEXT NOT NULL,
    payload TEXT NOT NULL CHECK(json_valid(payload)),
    sale_id INTEGER REFERENCES sales(id),
    expense_id INTEGER REFERENCES expenses(id),
    PRIMARY KEY (event_id, revision),
    FOREIGN KEY (event_id, market, seller_id) REFERENCES source_events(id, market, seller_id),
    FOREIGN KEY (batch_id, market, seller_id) REFERENCES import_batches(id, market, seller_id)
) STRICT;

-- Возврат может быть частичным и относиться к нескольким исходным партиям.
CREATE TABLE sale_returns (
    id INTEGER PRIMARY KEY,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    returned_on TEXT NOT NULL,
    refund INTEGER NOT NULL CHECK(refund >= 0),
    event_id INTEGER UNIQUE REFERENCES source_events(id),
    UNIQUE(id, sale_id)
) STRICT;

CREATE TABLE returned_units (
    return_id INTEGER NOT NULL,
    sale_id INTEGER NOT NULL,
    receipt_id INTEGER NOT NULL,
    qty INTEGER NOT NULL CHECK(qty > 0),
    disposition TEXT NOT NULL CHECK(disposition IN ('restock','damaged','inspection')),
    PRIMARY KEY (return_id, receipt_id, disposition),
    FOREIGN KEY (return_id, sale_id) REFERENCES sale_returns(id, sale_id),
    FOREIGN KEY (sale_id, receipt_id) REFERENCES allocations(sale_id, receipt_id)
) STRICT;
-- В одной транзакции блокируем исходное списание, сверяем сумму всех возвратов
-- с allocations.qty и проводим изменение остатков с даты фактической приёмки.
CREATE TABLE return_adjustments (
    id INTEGER PRIMARY KEY,
    return_id INTEGER NOT NULL REFERENCES sale_returns(id),
    booked_on TEXT NOT NULL,
    category TEXT NOT NULL,
    expense_delta INTEGER NOT NULL -- минус для сторно комиссии, плюс для обратной доставки
) STRICT;
