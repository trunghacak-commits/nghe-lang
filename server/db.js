import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { PRODUCTS } from './products.js'

// Lược đồ theo mục 7.4 đến 7.6 của báo cáo: 10 bảng, wei lưu dạng TEXT, giá USD lưu bằng cent.
const SCHEMA = `
CREATE TABLE customers (
  customer_id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE merchant_accounts (
  merchant_id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL
) STRICT;

CREATE TABLE products (
  product_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  image_url TEXT NOT NULL,
  price_usd_cents INTEGER NOT NULL CHECK (price_usd_cents > 0),
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0), -- hàng thật trong kho, gồm cả phần đang giữ cho đơn
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)), -- 0: ẩn khỏi cửa hàng, đơn cũ vẫn xem được
  image_data TEXT -- ảnh chủ shop tải lên, dạng data URL
) STRICT;

CREATE TABLE orders (
  order_id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers,
  status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT' CHECK (status IN
    ('PENDING_PAYMENT','RECEIVED','CONFIRMING','OVERPAID','UNDERPAID','EXPIRED',
     'LATE_REVIEW','LATE_CONFIRMING','LATE_REFUND','NEEDS_REVIEW','COMPLETED','REFUNDED')),
  total_usd_cents INTEGER NOT NULL CHECK (total_usd_cents > 0),
  exchange_rate_usd_cents INTEGER NOT NULL CHECK (exchange_rate_usd_cents > 0),
  rate_source TEXT NOT NULL CHECK (rate_source IN ('API','FALLBACK')),
  rate_provider TEXT, -- tên nguồn giá, NULL khi dùng tỷ giá dự phòng
  amount_eth_wei TEXT NOT NULL CHECK (amount_eth_wei <> '' AND amount_eth_wei NOT GLOB '*[^0-9]*'),
  payment_source_type TEXT NOT NULL CHECK (payment_source_type IN ('METAMASK_SELF_CUSTODY','EXCHANGE','OTHER')),
  ship_name TEXT NOT NULL CHECK (ship_name <> ''),
  ship_phone TEXT NOT NULL CHECK (ship_phone <> ''),
  ship_address TEXT NOT NULL CHECK (ship_address <> ''),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  completed_at INTEGER,
  stock_state TEXT NOT NULL DEFAULT 'HELD' CHECK (stock_state IN ('HELD','RELEASED','SOLD')),
  review_note TEXT, -- lý do Merchant đóng đơn cần đối soát
  delivery_status TEXT CHECK (delivery_status IN ('PACKING','SHIPPED','DELIVERED')), -- tách khỏi status, chỉ có ở đơn COMPLETED
  carrier TEXT,
  tracking_code TEXT,
  shipped_at INTEGER,
  delivered_at INTEGER,
  CHECK (expires_at > created_at),
  CHECK ((status = 'COMPLETED') = (completed_at IS NOT NULL)),
  CHECK ((status = 'COMPLETED') = (delivery_status IS NOT NULL)),
  CHECK (delivery_status IN ('SHIPPED','DELIVERED') = (carrier IS NOT NULL AND tracking_code IS NOT NULL AND shipped_at IS NOT NULL)),
  CHECK ((delivery_status = 'DELIVERED') = (delivered_at IS NOT NULL))
) STRICT;

CREATE TABLE order_items (
  order_item_id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders,
  product_id INTEGER NOT NULL REFERENCES products,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_usd_cents INTEGER NOT NULL CHECK (unit_price_usd_cents > 0),
  UNIQUE (order_id, product_id)
) STRICT;

CREATE TABLE payment_addresses (
  address_id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders,
  derivation_index INTEGER NOT NULL UNIQUE CHECK (derivation_index >= 0),
  address TEXT NOT NULL UNIQUE CHECK (length(address) = 42),
  integrity_status TEXT NOT NULL DEFAULT 'UNCHECKED' CHECK (integrity_status IN ('UNCHECKED','OK','MISMATCH')),
  last_balance_wei TEXT CHECK (last_balance_wei <> '' AND last_balance_wei NOT GLOB '*[^0-9]*'),
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE refund_cases (
  case_id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders,
  case_type TEXT NOT NULL CHECK (case_type IN
    ('UNDERPAID','OVERPAID_EXCESS','LATE_PAYMENT','BALANCE_MISMATCH','EXTRA_PAYMENT')),
  status TEXT NOT NULL CHECK (status IN
    ('AWAITING_CONTACT','AWAITING_REFUND_ADDRESS','AWAITING_BUYER_CONFIRMATION',
     'AWAITING_MERCHANT_VERIFICATION','REFUND_IN_PROGRESS','REFUNDED','NEEDS_REVIEW','LATE_ACCEPTED','CLOSED')),
  amount_wei TEXT NOT NULL CHECK (amount_wei <> '' AND amount_wei NOT GLOB '*[^0-9]*'),
  late_choice TEXT CHECK (late_choice IN ('KEEP_ORDER','CANCEL','CHANGE_PRODUCT')),
  decision_reason TEXT,
  refund_address TEXT CHECK (length(refund_address) = 42),
  refund_address_status TEXT NOT NULL DEFAULT 'NOT_PROVIDED' CHECK (refund_address_status IN
    ('NOT_PROVIDED','PROPOSED_FROM','CONFIRMED_BY_BUYER','VERIFIED','REJECTED')),
  verified_by INTEGER REFERENCES merchant_accounts,
  refund_tx_hash TEXT UNIQUE,
  refund_gas_fee_wei TEXT,
  refund_received_wei TEXT,
  created_at INTEGER NOT NULL,
  refunded_at INTEGER,
  CHECK (status NOT IN ('REFUND_IN_PROGRESS','REFUNDED') OR refund_address_status = 'VERIFIED'),
  CHECK (refund_address_status <> 'VERIFIED' OR (verified_by IS NOT NULL AND refund_address IS NOT NULL)),
  CHECK ((status = 'REFUNDED') = (refund_tx_hash IS NOT NULL AND refund_gas_fee_wei IS NOT NULL
         AND refund_received_wei IS NOT NULL AND refunded_at IS NOT NULL))
) STRICT;

CREATE TABLE transactions (
  tx_id INTEGER PRIMARY KEY,
  tx_hash TEXT NOT NULL UNIQUE,
  order_id INTEGER NOT NULL REFERENCES orders,
  case_id INTEGER REFERENCES refund_cases,
  from_address TEXT NOT NULL,
  amount_wei TEXT NOT NULL CHECK (amount_wei <> '' AND amount_wei NOT GLOB '*[^0-9]*'),
  block_number INTEGER NOT NULL CHECK (block_number >= 0),
  block_hash TEXT NOT NULL,
  block_timestamp INTEGER NOT NULL,
  timing TEXT NOT NULL CHECK (timing IN ('ON_TIME','LATE')), -- xét một lần khi thấy giao dịch, reorg không xét lại
  confirmations INTEGER NOT NULL DEFAULT 0 CHECK (confirmations >= 0),
  chain_status TEXT NOT NULL DEFAULT 'CONFIRMING' CHECK (chain_status IN ('CONFIRMING','CONFIRMED','DROPPED'))
) STRICT;

CREATE TABLE email_notifications (
  notification_id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders,
  case_id INTEGER REFERENCES refund_cases,
  email_type TEXT NOT NULL CHECK (email_type IN
    ('LATE_PAYMENT_NOTICE','UNDERPAID_NOTICE','OVERPAID_NOTICE','REMINDER','REFUND_COMPLETED','REFUND_NOT_POSSIBLE',
     'EXTRA_PAYMENT_NOTICE','BALANCE_MISMATCH_NOTICE')),
  subject TEXT NOT NULL, -- nội dung chốt lúc gửi, số tiền đổi về sau không làm đổi thư cũ
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','SENT','FAILED')),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  sent_at INTEGER
) STRICT;

CREATE TABLE scan_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_scanned_block INTEGER NOT NULL DEFAULT 0,
  last_scanned_hash TEXT, -- lệch với chuỗi hiện tại nghĩa là block đã quét bị thay
  latest_seen_block INTEGER NOT NULL DEFAULT 0,
  last_success_at INTEGER,
  last_error TEXT
) STRICT;

CREATE INDEX idx_orders_customer ON orders (customer_id);
CREATE INDEX idx_orders_status ON orders (status);
CREATE INDEX idx_orders_held ON orders (stock_state) WHERE stock_state = 'HELD';
CREATE INDEX idx_tx_order ON transactions (order_id);
CREATE INDEX idx_tx_confirming ON transactions (block_number) WHERE chain_status = 'CONFIRMING';
CREATE INDEX idx_cases_order ON refund_cases (order_id);
CREATE INDEX idx_cases_status ON refund_cases (status);
CREATE INDEX idx_email_pending ON email_notifications (created_at) WHERE status <> 'SENT';
INSERT INTO scan_state (id) VALUES (1);
`

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const sqlite = new DatabaseSync(path)
  sqlite.exec('PRAGMA foreign_keys = ON')
  // Chuỗi khối Hardhat được tạo lại mỗi lần khởi động, nên dữ liệu đơn hàng cũ không còn
  // khớp với chuỗi nào. CSDL vì vậy cũng được tạo lại cùng lúc.
  const old = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all()
  if (old.length) {
    sqlite.exec('PRAGMA foreign_keys = OFF')
    for (const { name } of old) sqlite.exec(`DROP TABLE "${name}"`)
    sqlite.exec('PRAGMA foreign_keys = ON')
  }
  sqlite.exec(SCHEMA)
  const insert = sqlite.prepare('INSERT INTO products (product_id, name, description, image_url, price_usd_cents, stock_quantity) VALUES (?, ?, ?, ?, ?, ?)')
  PRODUCTS.forEach((p, i) => insert.run(i + 1, p.name, p.description, p.image, p.cents, p.stock))

  const cache = new Map()
  const stmt = (sql) => {
    if (!cache.has(sql)) cache.set(sql, sqlite.prepare(sql))
    return cache.get(sql)
  }
  const db = {
    get: (sql, ...args) => stmt(sql).get(...args),
    all: (sql, ...args) => stmt(sql).all(...args),
    run: (sql, ...args) => stmt(sql).run(...args),
    // Hàm truyền vào phải chạy đồng bộ, nên hai giao dịch ghi không bao giờ xen nhau.
    tx(fn) {
      sqlite.exec('BEGIN IMMEDIATE')
      try {
        const result = fn()
        sqlite.exec('COMMIT')
        return result
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
    close: () => sqlite.close(),
  }
  return db
}
