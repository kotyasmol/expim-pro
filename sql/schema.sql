-- Снимок SQLite. Все суммы в копейках, день учёта в формате YYYY-MM-DD.
PRAGMA foreign_keys = ON;

CREATE TABLE products (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK(length(name) BETWEEN 1 AND 48),
    article TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL,
    supplier TEXT NOT NULL,
    purchase_price INTEGER NOT NULL CHECK(purchase_price >= 0),
    retail_price INTEGER NOT NULL CHECK(retail_price >= 0),
    minimum INTEGER NOT NULL CHECK(minimum >= 0),
    archived INTEGER NOT NULL CHECK(archived IN (0,1))
) STRICT;

CREATE TABLE sales_channels (
    name TEXT PRIMARY KEY,
    commission_bps INTEGER NOT NULL CHECK(commission_bps BETWEEN 0 AND 10000),
    delivery INTEGER NOT NULL CHECK(delivery >= 0),
    ads INTEGER NOT NULL CHECK(ads >= 0)
) STRICT;

CREATE TABLE listings (
    market TEXT NOT NULL REFERENCES sales_channels(name),
    external_sku TEXT NOT NULL,
    product_id INTEGER NOT NULL REFERENCES products(id),
    PRIMARY KEY (market, external_sku)
) STRICT;
CREATE INDEX listings_product ON listings(product_id);

CREATE TABLE receipts (
    id INTEGER PRIMARY KEY,
    received_on TEXT NOT NULL CHECK(received_on IS date(received_on)),
    product_id INTEGER NOT NULL REFERENCES products(id),
    qty INTEGER NOT NULL CHECK(qty > 0),
    unit_cost INTEGER NOT NULL CHECK(unit_cost > 0),
    returned_by INTEGER REFERENCES sales(id),
    original_lot INTEGER REFERENCES receipts(id),
    supplier TEXT,
    CHECK((returned_by IS NULL) = (original_lot IS NULL))
) STRICT;
CREATE INDEX receipts_fifo ON receipts(product_id, received_on, id);

CREATE TABLE sales (
    id INTEGER PRIMARY KEY,
    sold_on TEXT NOT NULL CHECK(sold_on IS date(sold_on)),
    market TEXT NOT NULL,
    external_sku TEXT NOT NULL,
    qty INTEGER NOT NULL CHECK(qty > 0),
    unit_price INTEGER NOT NULL CHECK(unit_price > 0),
    reversal_of INTEGER REFERENCES sales(id),
    external_id TEXT,
    revision INTEGER CHECK(revision > 0),
    UNIQUE (market,external_id),
    CHECK((external_id IS NULL) = (revision IS NULL)),
    FOREIGN KEY (market, external_sku) REFERENCES listings(market, external_sku)
) STRICT;
CREATE INDEX sales_period ON sales(sold_on, market);
CREATE INDEX sales_listing ON sales(market, external_sku, sold_on);

CREATE TABLE allocations (
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    receipt_id INTEGER NOT NULL REFERENCES receipts(id),
    qty INTEGER NOT NULL CHECK(qty > 0),
    PRIMARY KEY (sale_id, receipt_id)
) STRICT;
CREATE INDEX allocations_receipt ON allocations(receipt_id);

CREATE TABLE expenses (
    id INTEGER PRIMARY KEY,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    category TEXT NOT NULL CHECK(category IN ('fee','shipping','ads')),
    amount INTEGER NOT NULL CHECK(amount >= 0)
) STRICT;
CREATE INDEX expenses_sale ON expenses(sale_id, category);
