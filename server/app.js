import { timingSafeEqual } from 'node:crypto'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { parseEther } from 'ethers'
import { createAuth } from './auth.js'
import { ApiError } from './orders.js'

const DIST = fileURLToPath(new URL('../client/dist', import.meta.url))

// Chỉ mở các lệnh RPC mà ví cần. Các lệnh evm_*, hardhat_* và eth_sendTransaction không bao giờ ra ngoài.
const RPC_METHODS = new Set([
  'eth_blockNumber', 'eth_call', 'eth_chainId', 'eth_estimateGas', 'eth_feeHistory', 'eth_gasPrice', 'eth_getBalance',
  'eth_getBlockByHash', 'eth_getBlockByNumber', 'eth_getCode', 'eth_getStorageAt', 'eth_getTransactionByHash',
  'eth_getTransactionCount', 'eth_getTransactionReceipt', 'eth_maxPriorityFeePerGas', 'eth_sendRawTransaction',
  'eth_syncing', 'net_version', 'web3_clientVersion',
])

// Trang chỉ chạy mã của chính nó, nên chữ lạ lọt vào trang cũng không thành mã chạy được.
const CSP = "default-src 'self'; img-src 'self' data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"

function rateLimit(max, windowMs = 60_000) {
  const hits = new Map()
  setInterval(() => hits.clear(), windowMs).unref()
  return (req, res, next) => {
    const n = (hits.get(req.clientIp) ?? 0) + 1
    hits.set(req.clientIp, n)
    if (n > max) throw new ApiError(429, 'Too many requests. Wait a minute, then try again.')
    next()
  }
}

export function createApp({ db, chain, addresses, orders, watcher, rates, telegram, support, mailer, archive, config }) {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  app.use((req, res, next) => {
    // Trên Render, req.ip là máy trung gian, đổi liên tục. Cloudflare đứng trước Render luôn tự ghi đè
    // CF-Connecting-IP nên khách không giả được; chạy nơi khác thì không tin tiêu đề này.
    req.clientIp = (config.siteUrl && req.get('cf-connecting-ip')) || req.ip
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': CSP })
    if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000')
    next()
  })
  app.use(express.json({ limit: '500kb' }))

  // Telegram gọi vào đây; khóa bí mật chứng minh đúng là Telegram gọi.
  app.post('/telegram/webhook', (req, res) => {
    const given = Buffer.from(req.get('x-telegram-bot-api-secret-token') ?? '')
    const expected = Buffer.from(telegram.secret)
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return res.sendStatus(403)
    res.sendStatus(200)
    telegram.handle(req.body)
  })

  const auth = createAuth({ db, mailer, config })
  const buyer = auth.require('buyer')
  const merchant = auth.require('merchant')
  const api = express.Router()
  api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next() })

  const id = (value) => {
    const n = /^\d+$/.test(value) ? Number(value) : 0
    if (!Number.isSafeInteger(n) || n < 1) throw new ApiError(404, 'Not found.')
    return n
  }
  // Liên kết trong thư cũ trỏ tới đơn của lần chạy trước: nói rõ thay vì báo không có đơn.
  const rejectPast = (list, orderId) => {
    if (list.some((o) => o.order_id === orderId)) throw new ApiError(410, `Order #${orderId} is from before the local network last restarted. Its saved record is under “Earlier orders”.`)
  }
  const emailOf = (customerId) => db.get('SELECT email FROM customers WHERE customer_id = ?', customerId).email
  const ownOrder = (req) => {
    const order = orders.getOrder(id(req.params.id))
    if (order?.customer_id !== req.customerId) rejectPast(archive.past(emailOf(req.customerId)), id(req.params.id))
    if (!order || order.customer_id !== req.customerId) throw new ApiError(404, 'This order is not in your account.')
    return order
  }
  const withReorgs = (view) => ({
    ...view,
    required: config.requiredConfirmations,
    server_time: Math.floor(Date.now() / 1000),
    transactions: view.transactions.map((tx) => ({ ...tx, reorgs: watcher.reorgCount(tx.tx_hash) })),
  })

  const buyerView = (order) => ({ ...withReorgs(orders.view(order)), support_url: support.linkFor(order.customer_id, order.order_id) })

  // Chung
  api.get('/health', (req, res) => res.json({ ok: true }))
  api.get('/config', async (req, res) => {
    const rate = await rates.get()
    res.json({
      chainId: config.chainId, required: config.requiredConfirmations, windowSec: config.paymentWindowSec,
      watcherSec: config.watcherIntervalMs / 1000, telegramUrl: support.url(), rate: { cents: rate.cents, source: rate.source, provider: rate.provider },
      emailCodes: mailer.enabled,
    })
  })
  api.get('/products', (req, res) => res.json(orders.products().filter((p) => p.active).map(({ stock_quantity, held, active, ...p }) => p)))
  api.get('/products/:id/image', (req, res) => {
    const [, type, data] = orders.productImage(id(req.params.id))?.match(/^data:([a-z/]+);base64,(.+)$/) ?? []
    if (!data) throw new ApiError(404, 'Not found.')
    res.set({ 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' }).send(Buffer.from(data, 'base64'))
  })
  api.get('/me', auth.me)
  api.get('/support-link', buyer, (req, res) => res.json({ url: support.linkFor(req.customerId) }))
  const authLimit = rateLimit(40) // cả lớp có thể dùng chung một địa chỉ IP
  const codeLimit = rateLimit(30, 3_600_000) // Gmail chỉ cho gửi khoảng 100 thư mỗi ngày
  api.post('/register', authLimit, codeLimit, auth.register)
  api.post('/register/confirm', authLimit, auth.confirm)
  api.post('/password/forgot', authLimit, codeLimit, auth.forgot)
  api.post('/password/reset', authLimit, auth.reset)
  api.post('/login', authLimit, auth.login('buyer'))
  api.post('/logout', auth.logout('buyer'))
  api.post('/merchant/login', authLimit, auth.login('merchant'))
  api.post('/merchant/logout', auth.logout('merchant'))

  // Khách hàng: chỉ thấy đơn của chính mình
  api.get('/orders', buyer, (req, res) => {
    const list = db.all('SELECT * FROM orders WHERE customer_id = ? ORDER BY order_id DESC', req.customerId)
    res.json(list.map((o) => ({
      ...o,
      cases: orders.casesOf(o.order_id),
      items: db.all('SELECT i.product_id, p.name, i.quantity FROM order_items i JOIN products p USING (product_id) WHERE order_id = ?', o.order_id),
      confirmations: Math.min(config.requiredConfirmations, ...orders.liveTxs(o.order_id).map((t) => t.confirmations)),
      server_time: Math.floor(Date.now() / 1000),
    })))
  })
  // Đơn của những lần chạy trước, đọc từ Supabase. Chỉ xem, vì chuỗi của chúng không còn.
  api.get('/orders/past', buyer, (req, res) =>
    res.json(archive.past(emailOf(req.customerId))))
  api.get('/shipping', buyer, (req, res) => res.json(orders.lastShipping(req.customerId)))
  api.post('/orders', buyer, rateLimit(config.ordersPerMinute), async (req, res) => {
    const orderId = await orders.createOrder(req.customerId, req.body?.items, req.body?.sourceType, req.body?.shipping)
    res.status(201).json({ orderId })
  })
  api.get('/orders/:id', buyer, (req, res) => {
    const order = ownOrder(req)
    // Địa chỉ trong CSDL bị sửa thì không bao giờ đưa cho khách trả tiền vào.
    if (order.status === 'PENDING_PAYMENT' && !orders.isIntact(order.order_id)) throw new ApiError(409, 'We cannot verify the payment address of this order. Do not send any ETH. Contact support.')
    res.json(buyerView(order))
  })
  api.post('/orders/:id/cases/:caseId/address', buyer, async (req, res) => {
    const order = ownOrder(req)
    await orders.submitRefundAddress(order, id(req.params.caseId), req.body?.address, req.body?.confirmed)
    res.json(buyerView(order))
  })
  api.get('/emails', buyer, (req, res) => {
    const rows = db.all('SELECT n.* FROM email_notifications n JOIN orders o USING (order_id) WHERE o.customer_id = ? ORDER BY notification_id DESC LIMIT 100', req.customerId)
    res.json(rows.map((n) => ({
      ...n, body: JSON.parse(n.body),
    })))
  })

  // Merchant
  api.get('/merchant/dashboard', merchant, (req, res) => res.json(orders.dashboard()))
  api.get('/merchant/orders/past', merchant, (req, res) => res.json(archive.past().slice(0, 200)))
  const merchantView = (order) => ({ ...withReorgs(orders.view(order, { merchant: true })), intact: orders.isIntact(order.order_id) })
  api.get('/merchant/orders/:id', merchant, (req, res) => {
    const order = orders.getOrder(id(req.params.id))
    if (!order) rejectPast(archive.past(), id(req.params.id))
    if (!order) throw new ApiError(404, 'Order not found.')
    res.json(merchantView(order))
  })
  api.post('/merchant/orders/:id/delivery', merchant, (req, res) => {
    const orderId = id(req.params.id)
    orders.setDelivery(orderId, req.body)
    res.json(merchantView(orders.getOrder(orderId)))
  })
  api.get('/merchant/transactions', merchant, (req, res) =>
    res.json(db.all('SELECT t.*, o.status AS order_status, o.expires_at, o.amount_eth_wei, a.address, c.case_type, c.status AS case_status FROM transactions t JOIN orders o USING (order_id) JOIN payment_addresses a USING (order_id) LEFT JOIN refund_cases c ON c.case_id = t.case_id ORDER BY tx_id DESC LIMIT 200')))
  api.get('/merchant/cases', merchant, (req, res) => {
    const rows = db.all('SELECT c.*, o.status AS order_status, u.email FROM refund_cases c JOIN orders o USING (order_id) JOIN customers u USING (customer_id) ORDER BY case_id DESC LIMIT 200')
    res.json(rows.map((c) => {
      const txs = orders.liveTxs(c.order_id)
      return {
        ...c,
        unlocked: c.case_type === 'BALANCE_MISMATCH' || txs.every((tx) => tx.chain_status === 'CONFIRMED'),
        confirmations: txs.length ? Math.min(config.requiredConfirmations, ...txs.map((tx) => tx.confirmations)) : null,
        last_email: db.get('SELECT email_type, status, sent_at FROM email_notifications WHERE case_id = ? ORDER BY notification_id DESC LIMIT 1', c.case_id) ?? null,
      }
    }))
  })
  const caseView = async (caseId) => {
    const kase = orders.getCase(caseId)
    if (!kase) throw new ApiError(404, 'Case not found.')
    const emails = db.all('SELECT * FROM email_notifications WHERE case_id = ? ORDER BY notification_id', caseId)
    return {
      case: kase, emails, refundRequest: orders.refundRequest(kase),
      stock: orders.stockFor(orders.getOrder(kase.order_id)),
      fundsSafe: await orders.originalFundsSafe(kase),
      estimatedFeeWei: (21_000n * (await orders.refundGasPrice())).toString(),
      order: withReorgs(orders.view(orders.getOrder(kase.order_id), { merchant: true })),
    }
  }
  api.get('/merchant/cases/:id', merchant, async (req, res) => res.json(await caseView(id(req.params.id))))
  const caseAction = (name, action) =>
    api.post(`/merchant/cases/:id/${name}`, merchant, async (req, res) => {
      const caseId = id(req.params.id)
      await action(caseId, req)
      res.json(await caseView(caseId))
    })
  caseAction('late-choice', (caseId, req) => orders.recordLateChoice(caseId, req.body ?? {}))
  caseAction('verify', (caseId, req) => orders.verifyAddress(caseId, req.merchantId, req.body?.approve))
  caseAction('refund', (caseId, req) => orders.recordRefund(caseId, req.body?.txHash))
  caseAction('remind', (caseId) => orders.remind(caseId))
  caseAction('resume', (caseId) => orders.resumeRefund(caseId))
  caseAction('close', (caseId, req) => orders.closeCase(caseId, req.body?.reason))
  api.post('/merchant/orders/:id/close', merchant, (req, res) => {
    orders.closeOrder(id(req.params.id), req.body?.reason)
    res.json({ ok: true })
  })

  api.get('/merchant/products', merchant, (req, res) => res.json(orders.products()))
  api.post('/merchant/products', merchant, (req, res) => res.status(201).json(orders.saveProduct(null, req.body)))
  api.post('/merchant/products/:id', merchant, (req, res) => res.json(orders.saveProduct(id(req.params.id), req.body)))

  // Mạng local: số block và ETH của mạng này cho ví của khách.
  const parseTo = (value) => {
    if (!/^0x[0-9a-fA-F]{40}$/.test(value ?? '')) throw new ApiError(400, 'Invalid address.')
    return value.toLowerCase()
  }
  api.post('/network/faucet', auth.either, rateLimit(60), async (req, res) => {
    res.json({ txHash: await chain.sendFromFunder({ to: parseTo(req.body?.address), value: parseEther('5') }) })
  })

  // Trang Simulator của chủ shop: tạo các tình huống thanh toán và sự cố mạng trên mạng local.
  const simulator = express.Router()
  simulator.use(merchant)
  const anyOrder = (value) => {
    const order = orders.getOrder(id(value))
    if (!order) throw new ApiError(404, 'Order not found.')
    return order
  }
  simulator.get('/', async (req, res) => {
    const list = db.all('SELECT * FROM orders ORDER BY order_id DESC LIMIT 30')
    res.json({ height: await chain.provider.getBlockNumber(), orders: list.map((o) => orders.view(o, { merchant: true })) })
  })
  simulator.use(rateLimit(60))
  simulator.post('/exchange-withdraw', async (req, res) => {
    const to = parseTo(req.body?.to)
    const amount = String(req.body?.amountWei ?? '')
    if (!/^[1-9]\d{0,21}$/.test(amount) || BigInt(amount) > parseEther('1000')) throw new ApiError(400, 'Invalid amount.')
    const send = req.body?.viaContract ? chain.sendViaContract(to, BigInt(amount)) : chain.sendFromFunder({ to, value: BigInt(amount) })
    res.json({ txHash: await send })
  })
  simulator.post('/orders/:id/expire', (req, res) => {
    const order = anyOrder(req.params.id)
    if (order.status !== 'PENDING_PAYMENT') throw new ApiError(409, 'Only an order waiting for payment can be skipped past its deadline.')
    const createdAt = Math.floor(Date.now() / 1000) - config.paymentWindowSec - 1
    db.run('UPDATE orders SET created_at = ?, expires_at = ? WHERE order_id = ?', createdAt, createdAt + config.paymentWindowSec, order.order_id)
    res.json({ ok: true })
  })
  simulator.post('/orders/:id/reorg', async (req, res) => {
    const order = anyOrder(req.params.id)
    const tx = orders.liveTxs(order.order_id).filter((t) => t.chain_status === 'CONFIRMING').at(-1)
    if (!tx) throw new ApiError(409, 'A reorg needs a transaction that is still confirming.')
    res.json(await chain.simulateReorg(tx.tx_hash, { dropTarget: req.body?.mode === 'drop' }))
  })
  api.use('/merchant/simulator', simulator)

  api.use((req, res) => res.status(404).json({ error: 'Unknown API route.' }))
  app.use('/api', api)

  // Cổng RPC công khai để MetaMask kết nối vào mạng local.
  const rpcLimit = rateLimit(1200)
  app.use('/rpc', (req, res, next) => {
    res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' })
    if (req.method === 'OPTIONS') return res.sendStatus(204)
    next()
  })
  app.post('/rpc', rpcLimit, async (req, res) => {
    const handle = async (call) => {
      const reply = { jsonrpc: '2.0', id: call?.id ?? null }
      if (!RPC_METHODS.has(call?.method)) return { ...reply, error: { code: -32601, message: 'Method not available' } }
      try {
        const params = Array.isArray(call.params) ? call.params : []
        const result = call.method === 'eth_sendRawTransaction' ? await chain.sendRaw(params[0]) : await chain.rpc(call.method, params)
        return { ...reply, result }
      } catch (error) {
        return { ...reply, error: { code: Number.isInteger(error.code) ? error.code : -32000, message: error.message } }
      }
    }
    if (!Array.isArray(req.body)) return res.json(await handle(req.body))
    if (req.body.length > 50) throw new ApiError(400, 'Batch too large.')
    res.json(await Promise.all(req.body.map(handle)))
  })

  if (existsSync(DIST)) {
    app.use('/assets', express.static(DIST + '/assets', { immutable: true, maxAge: '1y', fallthrough: false }))
    // Trang HTML luôn hỏi lại máy chủ để không ai còn thấy bản cũ sau khi cập nhật.
    const fresh = { setHeaders: (res, path) => path.endsWith('.html') && res.set('Cache-Control', 'no-cache') }
    app.use(express.static(DIST, fresh))
    app.get('/{*path}', (req, res) => res.set('Cache-Control', 'no-cache').sendFile(DIST + '/index.html', { cacheControl: false }))
  }

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    const status = error.status ?? 500
    if (status >= 500) console.error(error)
    const message = error instanceof ApiError ? error.message : status < 500 ? 'Invalid request.' : 'The server hit an error. Please try again.'
    res.status(status).json({ error: message })
  })
  return app
}
