import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { codeEmail } from './emails.js'
import { ApiError } from './orders.js'

const COST = 8
const MAX_AGE = 12 * 3600
const CODE_AGE = 600
const CODE_GAP = 60
const CODE_TRIES = 5
const CODES_PER_HOUR = 5
const LOGIN_TRIES = 10
const HOUR = 3_600_000

// Đếm theo khóa, xóa hết sau mỗi khoảng thời gian.
function counter(windowMs) {
  const hits = new Map()
  setInterval(() => hits.clear(), windowMs).unref()
  return { count: (key) => hits.get(key) ?? 0, add: (key) => hits.set(key, (hits.get(key) ?? 0) + 1), reset: (key) => hits.delete(key) }
}

export function createAuth({ db, mailer, config }) {
  // Khóa đổi mỗi lần khởi động: CSDL cũng được tạo lại nên phiên cũ không còn nghĩa.
  const secret = randomBytes(32)
  const sign = (text) => createHmac('sha256', secret).update(text).digest('base64url')
  const dummyHash = bcrypt.hashSync(randomBytes(12).toString('hex'), COST)
  const now = () => Math.floor(Date.now() / 1000)

  const addCustomer = (email, hash) =>
    Number(db.run('INSERT INTO customers (email, password_hash, created_at) VALUES (?, ?, ?)', email, hash, now()).lastInsertRowid)

  if (config.buyerEmail && config.buyerPassword && !db.get('SELECT 1 FROM customers WHERE email = ?', config.buyerEmail)) addCustomer(config.buyerEmail, bcrypt.hashSync(config.buyerPassword, COST))
  const merchantPassword = config.merchantPassword || randomBytes(9).toString('base64url')
  if (!config.merchantPassword) console.log(`Chưa đặt MERCHANT_PASSWORD. Lần chạy này chủ shop đăng nhập bằng ${config.merchantEmail} / ${merchantPassword}`)
  db.run('INSERT INTO merchant_accounts (email, password_hash) VALUES (?, ?)', config.merchantEmail, bcrypt.hashSync(merchantPassword, COST))

  // Mã 6 số gửi qua email, chứng minh khách đọc được hộp thư đó. Khóa: mục đích + email.
  const codes = new Map()
  const codesSent = counter(HOUR)
  const wrongLogins = counter(HOUR / 4)
  function issueCode(purpose, email, hash = null) {
    const key = `${purpose}:${email}`
    for (const [k, c] of codes) if (c.expires < now()) codes.delete(k)
    const wait = (codes.get(key)?.created ?? 0) + CODE_GAP - now()
    if (wait > 0) throw new ApiError(429, `We just sent a code. Wait ${wait} seconds to get a new one.`)
    if (codesSent.count(email) >= CODES_PER_HOUR) throw new ApiError(429, 'Too many codes for this email. Try again in an hour.')
    if (codes.size >= 1000) throw new ApiError(503, 'Too many requests. Try again in a few minutes.')
    codesSent.add(email)
    const code = String(randomInt(1_000_000)).padStart(6, '0')
    codes.set(key, { code, hash, tries: 0, created: now(), expires: now() + CODE_AGE })
    return { key, code }
  }
  function useCode(purpose, email, given) {
    const key = `${purpose}:${email}`
    const entry = codes.get(key)
    if (!entry || entry.expires < now() || entry.tries >= CODE_TRIES) throw new ApiError(400, 'This code is no longer valid. Request a new one.')
    entry.tries++
    if (String(given ?? '').trim() !== entry.code) throw new ApiError(400, 'Incorrect code. Check the newest email from us.')
    codes.delete(key)
    return entry
  }

  const cookieName = (role) => `shop_${role}`
  // Chữ ký gồm cả mật khẩu đã băm: đổi mật khẩu là mọi phiên cũ hết hiệu lực.
  const passwordHash = (role, id) => (role === 'buyer'
    ? db.get('SELECT password_hash FROM customers WHERE customer_id = ?', id)
    : db.get('SELECT password_hash FROM merchant_accounts WHERE merchant_id = ?', id))?.password_hash
  const signSession = (role, id, payload) => sign(`${payload}.${passwordHash(role, id)}`)
  function startSession(req, res, role, id) {
    const payload = `${role}.${id}.${now() + MAX_AGE}`
    res.cookie(cookieName(role), `${payload}.${signSession(role, id, payload)}`, {
      httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: MAX_AGE * 1000,
    })
  }
  function readSession(req, role) {
    const entry = (req.headers.cookie ?? '').split('; ').find((c) => c.startsWith(cookieName(role) + '='))
    if (!entry) return null
    let value
    try { value = decodeURIComponent(entry.slice(cookieName(role).length + 1)) } catch { return null } // cookie hỏng: coi như chưa đăng nhập
    const parts = value.split('.')
    if (parts.length !== 4 || parts[0] !== role || !/^\d+$/.test(parts[1])) return null
    const expected = Buffer.from(signSession(role, Number(parts[1]), parts.slice(0, 3).join('.')))
    const actual = Buffer.from(parts[3])
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
    return Number(parts[2]) > now() ? Number(parts[1]) : null
  }

  const cleanEmail = (value) => {
    const email = String(value ?? '').trim().toLowerCase()
    if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email) || email.length > 200) throw new ApiError(400, 'Enter a valid email address.')
    return email
  }
  const clean = (body) => {
    const email = cleanEmail(body?.email)
    const password = String(body?.password ?? '')
    if (password.length < 8) throw new ApiError(400, 'The password needs at least 8 characters.')
    if (Buffer.byteLength(password) > 72) throw new ApiError(400, 'The password is too long. Use at most 72 characters.')
    return { email, password }
  }

  return {
    async register(req, res) {
      const { email, password } = clean(req.body)
      const hash = await bcrypt.hash(password, COST)
      if (db.get('SELECT 1 FROM customers WHERE email = ?', email)) throw new ApiError(409, 'This email is already registered. Log in instead.')
      if (!mailer.enabled) {
        startSession(req, res, 'buyer', addCustomer(email, hash))
        return res.status(201).json({ email })
      }
      const { key, code } = issueCode('register', email, hash)
      try {
        await mailer.send(email, codeEmail(code, 'register'))
      } catch (error) {
        codes.delete(key)
        console.warn('Không gửi được mã xác minh:', error.message)
        throw new ApiError(502, 'We could not send the email. Check the address and try again in a moment.')
      }
      res.status(202).json({ email, codeSent: true })
    },
    confirm(req, res) {
      const email = cleanEmail(req.body?.email)
      const { hash } = useCode('register', email, req.body?.code)
      if (db.get('SELECT 1 FROM customers WHERE email = ?', email)) throw new ApiError(409, 'This email is already registered. Log in instead.')
      startSession(req, res, 'buyer', addCustomer(email, hash))
      res.status(201).json({ email })
    },
    // Trả lời giống nhau dù email có tài khoản hay không, để không lộ ai là khách của shop.
    forgot(req, res) {
      const email = cleanEmail(req.body?.email)
      if (!mailer.enabled) throw new ApiError(503, 'Password reset is not available right now. Contact support.')
      const { code } = issueCode('reset', email)
      if (db.get('SELECT 1 FROM customers WHERE email = ?', email)) {
        mailer.send(email, codeEmail(code, 'reset')).catch((error) => console.warn('Không gửi được mã đặt lại mật khẩu:', error.message))
      }
      res.status(202).json({ email, codeSent: true })
    },
    async reset(req, res) {
      const { email, password } = clean(req.body)
      const hash = await bcrypt.hash(password, COST)
      useCode('reset', email, req.body?.code)
      const row = db.get('SELECT customer_id FROM customers WHERE email = ?', email)
      if (!row) throw new ApiError(400, 'This code is no longer valid. Request a new one.')
      db.run('UPDATE customers SET password_hash = ? WHERE customer_id = ?', hash, row.customer_id)
      startSession(req, res, 'buyer', row.customer_id)
      res.json({ email })
    },
    login: (role) => async (req, res) => {
      const email = cleanEmail(req.body?.email)
      const password = String(req.body?.password ?? '')
      const key = `${role}:${email}:${req.clientIp}`
      if (wrongLogins.count(key) >= LOGIN_TRIES) throw new ApiError(429, 'Too many wrong passwords. Wait 15 minutes, then try again.')
      const row = role === 'buyer'
        ? db.get('SELECT customer_id AS id, password_hash FROM customers WHERE email = ?', email)
        : db.get('SELECT merchant_id AS id, password_hash FROM merchant_accounts WHERE email = ?', email)
      const ok = await bcrypt.compare(password, row?.password_hash ?? dummyHash)
      if (!row || !ok) {
        wrongLogins.add(key)
        throw new ApiError(401, 'Incorrect email or password.')
      }
      wrongLogins.reset(key)
      startSession(req, res, role, row.id)
      res.json({ email })
    },
    logout: (role) => (req, res) => {
      res.clearCookie(cookieName(role))
      res.json({ ok: true })
    },
    me(req, res) {
      const buyer = readSession(req, 'buyer')
      const merchant = readSession(req, 'merchant')
      res.json({
        buyer: buyer && db.get('SELECT email FROM customers WHERE customer_id = ?', buyer)?.email,
        merchant: merchant && db.get('SELECT email FROM merchant_accounts WHERE merchant_id = ?', merchant)?.email,
      })
    },
    either: (req, res, next) => {
      if (!readSession(req, 'buyer') && !readSession(req, 'merchant')) throw new ApiError(401, 'Your session expired. Sign in again to continue.')
      next()
    },
    require: (role) => (req, res, next) => {
      const id = readSession(req, role)
      if (!id) throw new ApiError(401, 'Your session expired. Sign in again to continue.')
      req[role === 'buyer' ? 'customerId' : 'merchantId'] = id
      next()
    },
  }
}
