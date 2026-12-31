import { randomUUID } from 'node:crypto'

const PAGE = 1000 // Supabase trả tối đa 1000 dòng mỗi lần
const FINAL = ['COMPLETED', 'REFUNDED', 'EXPIRED']

// Kho lưu lâu dài trên Supabase. Đơn đang chạy vẫn nằm trong SQLite cùng chuỗi Hardhat; ở đây giữ
// tài khoản khách và bản tóm tắt của đơn, để còn xem được sau khi máy chủ khởi động lại.
export function createArchive({ db, config }) {
  const { supabaseUrl, supabaseKey, fetchImpl = fetch } = config
  const runId = randomUUID()
  const saved = new Map() // khóa dòng -> nội dung đã ghi, để chỉ gửi phần thay đổi
  let enabled = Boolean(supabaseUrl && supabaseKey)
  let past = []
  let timer = null
  let running = null

  async function request(path, { method = 'GET', body } = {}) {
    const res = await fetchImpl(`${supabaseUrl}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: supabaseKey,
        // Khóa kiểu cũ là JWT và cần thêm dòng này; khóa sb_secret_ thì không.
        ...(supabaseKey.startsWith('eyJ') && { authorization: `Bearer ${supabaseKey}` }),
        'content-type': 'application/json',
        prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) throw new Error(`Supabase trả lời ${res.status}`)
    return method === 'GET' ? res.json() : null
  }
  async function readAll(path) {
    const rows = []
    for (;;) {
      const page = await request(`${path}&limit=${PAGE}&offset=${rows.length}`)
      rows.push(...page)
      if (page.length < PAGE) return rows
    }
  }

  async function load() {
    if (!enabled) return
    for (let attempt = 1; ; attempt++) {
      try {
        const [customers, orders] = await Promise.all([
          readAll('shop_customers?select=*&order=email'),
          readAll('shop_orders?select=order_id,email,created_at,data&order=created_at.desc,run_id,order_id'),
        ])
        // Ghi lại một dòng y nguyên để biết ngay lúc khởi động là còn ghi được (dự án đầy sẽ chỉ cho đọc).
        if (customers.length) await request('shop_customers?on_conflict=email', { method: 'POST', body: [customers[0]] })
        for (const c of customers) {
          db.run('INSERT INTO customers (email, password_hash, created_at) VALUES (?, ?, ?)', c.email, c.password_hash, c.created_at)
          saved.set(`c:${c.email}`, JSON.stringify(c))
        }
        past = orders.map(({ data, ...row }) => ({ ...data, ...row, closed: !FINAL.includes(data.status) }))
        console.log(`Đã nạp ${customers.length} tài khoản và ${past.length} đơn cũ từ Supabase${customers.length ? ', ghi được' : ''}.`)
        return
      } catch (error) {
        console.warn(`Không đọc được Supabase (lần ${attempt}): ${error.message}`)
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, config.archiveRetryMs ?? 2000))
          continue
        }
        // Chưa đọc được dữ liệu cũ thì không ghi, để không đè lên tài khoản đã có.
        enabled = false
        console.error('Lần chạy này không lưu lâu dài. Kiểm tra dự án Supabase có đang tạm dừng không.')
        return
      }
    }
  }

  const summary = (o) => ({
    status: o.status, total_usd_cents: o.total_usd_cents, amount_eth_wei: o.amount_eth_wei,
    exchange_rate_usd_cents: o.exchange_rate_usd_cents, completed_at: o.completed_at,
    derivation_index: db.get('SELECT derivation_index FROM payment_addresses WHERE order_id = ?', o.order_id).derivation_index,
    delivery_status: o.delivery_status, carrier: o.carrier, tracking_code: o.tracking_code, shipped_at: o.shipped_at, delivered_at: o.delivered_at,
    ship_name: o.ship_name, ship_phone: o.ship_phone, ship_address: o.ship_address,
    items: db.all('SELECT p.name, i.quantity FROM order_items i JOIN products p USING (product_id) WHERE order_id = ? ORDER BY product_id', o.order_id),
    tx_hashes: db.all("SELECT tx_hash FROM transactions WHERE order_id = ? AND chain_status <> 'DROPPED' ORDER BY tx_id", o.order_id).map((t) => t.tx_hash),
  })
  async function upsert(table, keys, prefix, rows) {
    const changed = rows.map((row) => ({ row, key: prefix + keys.map((k) => row[k]).join(':'), text: JSON.stringify(row) }))
      .filter(({ key, text }) => saved.get(key) !== text)
    if (!changed.length) return
    await request(`${table}?on_conflict=${keys.join(',')}`, { method: 'POST', body: changed.map((c) => c.row) })
    for (const { key, text } of changed) saved.set(key, text)
  }
  async function write() {
    try {
      await upsert('shop_customers', ['email'], 'c:', db.all('SELECT email, password_hash, created_at FROM customers'))
      await upsert('shop_orders', ['run_id', 'order_id'], 'o:', db.all('SELECT o.*, c.email FROM orders o JOIN customers c USING (customer_id)')
        .map((o) => ({ run_id: runId, order_id: o.order_id, email: o.email, created_at: o.created_at, data: summary(o) })))
    } catch (error) {
      console.warn('Chưa ghi được lên Supabase, sẽ thử lại:', error.message)
    }
  }
  const save = () => (running ??= write().finally(() => (running = null)))

  return {
    load,
    isOn: () => enabled,
    lastOrderId: () => past.reduce((max, o) => Math.max(max, o.order_id), 1000),
    nextIndex: () => past.reduce((max, o) => Math.max(max, (o.derivation_index ?? -1) + 1), 0),
    past: (email) => (email ? past.filter((o) => o.email === email) : past),
    start() {
      if (enabled) timer = setInterval(save, config.archiveIntervalMs ?? 3000)
    },
    async stop() {
      clearInterval(timer)
      if (!enabled) return
      await running
      await save()
    },
  }
}
