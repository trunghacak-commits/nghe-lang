import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { start } from '../server/start.js'
import { openWallet } from '../signer/wallet.js'

const { xpub } = openWallet('legal winner thank year wave sausage worth useful legal winner thank yellow')

// Google Apps Script giả: ghi lại thư, có thể báo lỗi vài lần.
const inbox = []
let failures = 0
let app, base
const fetchImpl = async (url, options) => {
  if (!url.startsWith('https://mail.test/')) return new Response('{}', { status: 503 })
  if (options.method !== 'POST') return Response.json({ ok: true, left: 100 })
  if (failures > 0) { failures--; return new Response('<html>login</html>') }
  inbox.push(JSON.parse(options.body))
  return Response.json({ ok: true, left: 99 })
}
const post = async (path, body, cookie = '') => {
  const res = await fetch(base + '/api' + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) })
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] }
}
const codeIn = (mail) => mail.subject.match(/^\d{6}/)[0]
const until = async (fn) => {
  for (let i = 0; i < 200; i++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 25)) }
  assert.fail('Quá thời gian chờ')
}

before(async () => {
  app = await start({ xpub,
    port: 0, blockTimeMs: 60, watcherIntervalMs: 200, dbPath: ':memory:', mailUrl: 'https://mail.test/exec', mailRetryMs: 50, fetchImpl,
    siteUrl: 'https://shop.test', telegramBotToken: '', merchantEmail: 'shop@example.com', merchantPassword: 'matkhau-shop',
  })
  base = `http://127.0.0.1:${app.server.address().port}`
})
after(() => app.stop())

const an = { email: 'an@example.com', password: 'matkhau-an-1' }
let cookie
const shipping = { name: 'Nguyễn An', phone: '0912 345 678', address: '12 Hàng Gai, Hoàn Kiếm, Hà Nội' }

test('đăng ký: chỉ có tài khoản sau khi nhập đúng mã trong email', async () => {
  const r = await post('/register', an)
  assert.equal(r.status, 202)
  assert.equal(r.cookie, undefined)
  assert.equal((await post('/login', an)).status, 401)
  assert.equal(inbox.length, 1)
  assert.equal(inbox[0].to, an.email)
  assert.equal((await post('/register', an)).status, 429, 'gửi lại ngay thì phải chờ')
  const code = codeIn(inbox[0])
  assert.equal((await post('/register/confirm', { email: an.email, code: code === '000000' ? '111111' : '000000' })).status, 400)
  const ok = await post('/register/confirm', { email: an.email, code })
  assert.equal(ok.status, 201)
  cookie = ok.cookie
  assert.equal((await post('/login', an)).status, 200)
  assert.equal((await post('/register/confirm', { email: an.email, code })).status, 400, 'mã chỉ dùng một lần')
})

test('mã bị khóa sau 5 lần nhập sai', async () => {
  const email = 'binh@example.com'
  await post('/register', { email, password: 'matkhau-binh' })
  const code = codeIn(inbox.at(-1))
  const wrong = code === '000000' ? '111111' : '000000'
  for (let i = 0; i < 5; i++) assert.equal((await post('/register/confirm', { email, code: wrong })).status, 400)
  assert.equal((await post('/register/confirm', { email, code })).status, 400)
})

test('dịch vụ email lỗi khi đăng ký: báo lỗi và cho thử lại ngay', async () => {
  failures = 1
  const body = { email: 'chi@example.com', password: 'matkhau-chi' }
  assert.equal((await post('/register', body)).status, 502)
  assert.equal((await post('/register', body)).status, 202)
})

test('quên mật khẩu: không lộ email nào có tài khoản, đặt lại được mật khẩu', async () => {
  const before = inbox.length
  const unknown = await post('/password/forgot', { email: 'khongco@example.com' })
  assert.equal(unknown.status, 202)
  assert.equal((await post('/password/forgot', { email: an.email })).status, 202)
  await until(() => inbox.length > before)
  assert.deepEqual(inbox.slice(before).map((m) => m.to), [an.email])
  const r = await post('/password/reset', { email: an.email, password: 'matkhau-moi', code: codeIn(inbox.at(-1)) })
  assert.equal(r.status, 200)
  assert.equal((await post('/login', an)).status, 401)
  assert.equal((await post('/login', { ...an, password: 'matkhau-moi' })).status, 200)
  const order = { sourceType: 'EXCHANGE', shipping, items: [{ productId: 1, quantity: 1 }] }
  assert.equal((await post('/orders', order, cookie)).status, 401, 'đổi mật khẩu thì phiên cũ hết hiệu lực')
  cookie = r.cookie
})

test('email về đơn: gửi tới khách, lỗi thì gửi lại, có liên kết mở đơn', async () => {
  const { body } = await post('/orders', { sourceType: 'EXCHANGE', shipping, items: [{ productId: 1, quantity: 1 }] }, cookie)
  const merchant = (await post('/merchant/login', { email: 'shop@example.com', password: 'matkhau-shop' })).cookie
  const { address } = app.db.get('SELECT address FROM payment_addresses WHERE order_id = ?', body.orderId)
  const before = inbox.length
  failures = 1
  assert.equal((await post('/merchant/simulator/exchange-withdraw', { to: address, amountWei: '1000000000000000' }, merchant)).status, 200)
  await until(() => inbox.length > before)
  const mail = inbox.at(-1)
  assert.equal(mail.to, an.email)
  assert.match(mail.subject, /too low/)
  assert.ok(mail.html.includes(`https://shop.test/orders/${body.orderId}`))
  const row = await until(() => app.db.get("SELECT * FROM email_notifications WHERE order_id = ? AND status = 'SENT'", body.orderId))
  assert.equal(row.attempt_count, 2)
  await new Promise((r) => setTimeout(r, 200))
  assert.equal(inbox.length, before + 1, 'không gửi trùng')
})

test('giới hạn đăng nhập tính theo từng khách, không theo máy trung gian của Render', async () => {
  const login = async (ip) => (await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: '{"email":"x"}' })).status
  for (let i = 0; i < 40; i++) assert.equal(await login('203.0.113.7'), 400)
  assert.equal(await login('203.0.113.7'), 429)
  assert.equal(await login('203.0.113.8'), 400)
})
