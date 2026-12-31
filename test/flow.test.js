import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { JsonRpcProvider, Wallet, parseEther } from 'ethers'
import { start } from '../server/start.js'
import { prepareRefund } from '../signer/sign.js'
import { openWallet } from '../signer/wallet.js'

const PHRASE = 'legal winner thank year wave sausage worth useful legal winner thank yellow'
const owner = openWallet(PHRASE)
const WINDOW = 86_400

// Chạy hệ thống thật (chuỗi Hardhat, API, watcher) với block và chu kỳ quét nhanh hơn.
let app, base, wallet, provider
const buyer = client()
const merchant = client()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function client() {
  let cookie = ''
  return async (path, body) => {
    const res = await fetch(base + '/api' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]
    return { status: res.status, body: await res.json() }
  }
}
async function until(fn, label, ms = 15_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const value = await fn()
    if (value) return value
    await sleep(60)
  }
  assert.fail('Quá thời gian chờ: ' + label)
}
const shipping = { name: 'Nguyễn An', phone: '0912 345 678', address: '12 Hàng Gai, Hoàn Kiếm, Hà Nội' }
const newOrder = async (sourceType = 'METAMASK_SELF_CUSTODY', items = [{ productId: 1, quantity: 1 }, { productId: 9, quantity: 1 }]) => {
  const { status, body } = await buyer('/orders', { items, sourceType, shipping })
  assert.equal(status, 201, JSON.stringify(body))
  return (await buyer('/orders/' + body.orderId)).body
}
const reach = (order, status) =>
  until(async () => {
    const o = (await buyer('/orders/' + order.order_id)).body
    return o.status === status && o
  }, `đơn ${order.order_id} thành ${status}`)
const pay = async (order, wei) => (await wallet.sendTransaction({ to: order.address, value: wei ?? BigInt(order.amount_eth_wei) })).hash
const caseOf = async (order) => (await buyer('/orders/' + order.order_id)).body.cases.at(-1)
const assertBalanced = async () => {
  await app.watcher.run()
  await app.watcher.run()
  const { body } = await merchant('/merchant/dashboard')
  assert.equal(body.balanced, true, JSON.stringify(body.totals))
  return body
}

// Ví ký chạy ngoài máy chủ: chỉ nhận dòng yêu cầu và nói chuyện với mạng qua RPC công khai.
async function sign(request) {
  const plan = await prepareRefund({ mnemonic: PHRASE, request, rpcUrl: base + '/rpc' })
  try { return await plan.send() } finally { plan.close() }
}

async function refund(order, address) {
  const kase = await caseOf(order)
  const r1 = await buyer(`/orders/${order.order_id}/cases/${kase.case_id}/address`, { address, confirmed: true })
  assert.equal(r1.status, 200, JSON.stringify(r1.body))
  await until(async () => (await merchant('/merchant/cases/' + kase.case_id)).body.fundsSafe, 'đủ xác nhận')
  const r2 = await merchant(`/merchant/cases/${kase.case_id}/verify`, { approve: true })
  assert.equal(r2.status, 200, JSON.stringify(r2.body))
  assert.equal(r2.body.case.status, 'REFUND_IN_PROGRESS')
  const txHash = await sign(r2.body.refundRequest)
  const done = await until(async () => {
    const r = await merchant(`/merchant/cases/${kase.case_id}/refund`, { txHash })
    return r.status === 200 && r.body.case
  }, 'ghi nhận hoàn')
  assert.equal(done.status, 'REFUNDED')
  assert.equal(BigInt(done.refund_received_wei) + BigInt(done.refund_gas_fee_wei), BigInt(done.amount_wei))
  assert.equal((await provider.getTransaction(done.refund_tx_hash)).to, done.refund_address)
  return done
}

before(async () => {
  app = await start({ port: 0, blockTimeMs: 60, watcherIntervalMs: 200, dbPath: ':memory:', mailUrl: '', xpub: owner.xpub, ordersPerMinute: 1000,
    paymentWindowSec: WINDOW, // chuỗi thử đào 16 block mỗi giây, giờ chuỗi chạy nhanh nên phải nới hạn
    buyerEmail: 'khach@example.com', buyerPassword: 'matkhau-khach', merchantEmail: 'shop@example.com', merchantPassword: 'matkhau-shop' })
  base = `http://127.0.0.1:${app.server.address().port}`
  app.db.run('UPDATE products SET stock_quantity = 5000') // các phép thử dùng chung vài sản phẩm
  provider = new JsonRpcProvider(base + '/rpc', 31337, { staticNetwork: true, cacheTimeout: -1, pollingInterval: 50 })
  wallet = Wallet.createRandom().connect(provider)
  assert.equal((await buyer('/login', { email: 'khach@example.com', password: 'matkhau-khach' })).status, 200)
  assert.equal((await merchant('/merchant/login', { email: 'shop@example.com', password: 'matkhau-shop' })).status, 200)
  for (let i = 0; i < 3; i++) await buyer('/network/faucet', { address: wallet.address })
  await until(async () => (await provider.getBalance(wallet.address)) === parseEther('15'), 'nhận ETH thử')
})
after(async () => {
  provider.destroy()
  await app.stop()
})

test('trả đủ: CONFIRMING rồi COMPLETED khi đủ 40 xác nhận', async () => {
  const order = await newOrder()
  assert.equal(order.path, "m/44'/60'/0'/0/0")
  assert.equal(BigInt(order.amount_eth_wei), (12900n * 10n ** 18n + BigInt(order.exchange_rate_usd_cents) - 1n) / BigInt(order.exchange_rate_usd_cents))
  await pay(order)
  const confirming = await reach(order, 'CONFIRMING')
  assert.ok(confirming.transactions[0].confirmations < 40)
  const done = await reach(order, 'COMPLETED')
  assert.ok(done.transactions[0].confirmations >= 40)
  const { totals } = await assertBalanced()
  assert.equal(totals.R, order.amount_eth_wei)
})

test('trả thiếu: không cho bù, tiền đến sau cộng vào khoản hoàn, hoàn toàn bộ', async () => {
  const order = await newOrder()
  await pay(order, parseEther('0.01'))
  await reach(order, 'UNDERPAID')
  await pay(order, parseEther('0.02'))
  await until(async () => (await caseOf(order)).amount_wei === parseEther('0.03').toString(), 'cộng dồn khoản hoàn')
  assert.equal((await caseOf(order)).refund_address, wallet.address)
  const early = (await caseOf(order)).case_id
  await buyer(`/orders/${order.order_id}/cases/${early}/address`, { confirmed: true })
  assert.equal((await merchant(`/merchant/cases/${early}/verify`, { approve: true })).status, 409, 'chưa đủ 40 xác nhận thì bị khóa')
  await until(async () => (await merchant('/merchant/cases/' + early)).body.fundsSafe, 'đủ xác nhận')
  assert.equal((await merchant(`/merchant/cases/${early}/verify`, { approve: false })).body.case.status, 'AWAITING_REFUND_ADDRESS')
  await refund(order, wallet.address)
  await reach(order, 'REFUNDED')
  await assertBalanced()
})

test('trả thừa: đơn vẫn hoàn tất, chỉ phần dư được hoàn', async () => {
  const order = await newOrder()
  await pay(order, BigInt(order.amount_eth_wei) + parseEther('0.05'))
  await reach(order, 'OVERPAID')
  assert.equal((await caseOf(order)).amount_wei, parseEther('0.05').toString())
  await reach(order, 'COMPLETED')
  await refund(order)
  assert.equal((await buyer('/orders/' + order.order_id)).body.status, 'COMPLETED')
  await assertBalanced()
})

test('phần dư nhỏ hơn phí gas: không gửi hoàn, chuyển đối soát', async () => {
  const order = await newOrder()
  await pay(order, BigInt(order.amount_eth_wei) + 1n)
  await reach(order, 'COMPLETED')
  const { case_id } = await caseOf(order)
  await buyer(`/orders/${order.order_id}/cases/${case_id}/address`, { confirmed: true })
  const r = await merchant(`/merchant/cases/${case_id}/verify`, { approve: true })
  assert.equal(r.body.case.status, 'NEEDS_REVIEW')
  await assertBalanced()
})

test('trả muộn, mua tiếp và được chấp nhận: tính vào doanh thu sau 40 xác nhận', async () => {
  const order = await newOrder()
  await merchant(`/merchant/simulator/orders/${order.order_id}/expire`, {})
  await reach(order, 'EXPIRED')
  await pay(order)
  await reach(order, 'LATE_REVIEW')
  const { case_id } = await caseOf(order)
  const r = await merchant(`/merchant/cases/${case_id}/late-choice`, { choice: 'KEEP_ORDER', accept: true, reason: 'Còn hàng' })
  assert.equal(r.body.case.status, 'LATE_ACCEPTED')
  await reach(order, 'COMPLETED')
  await assertBalanced()
})

test('trả muộn, đổi sản phẩm từ ví sàn: khách phải điền địa chỉ, hoàn toàn bộ', async () => {
  const order = await newOrder('EXCHANGE')
  await merchant(`/merchant/simulator/orders/${order.order_id}/expire`, {})
  await merchant('/merchant/simulator/exchange-withdraw', { to: order.address, amountWei: order.amount_eth_wei })
  await reach(order, 'LATE_REVIEW')
  const { case_id } = await caseOf(order)
  const r = await merchant(`/merchant/cases/${case_id}/late-choice`, { choice: 'CHANGE_PRODUCT', reason: 'Khách đổi sang khăn lụa' })
  assert.equal(r.body.case.status, 'AWAITING_REFUND_ADDRESS')
  assert.equal(r.body.case.refund_address, null)
  const bad = wallet.address.replace(/[a-f]/, (c) => c.toUpperCase())
  for (const address of ['0x123', bad, order.address]) {
    assert.equal((await buyer(`/orders/${order.order_id}/cases/${case_id}/address`, { address, confirmed: true })).status, 400, address)
  }
  await refund(order, wallet.address)
  await reach(order, 'REFUNDED')
  await assertBalanced()
})

test('tiền đến qua contract: phát hiện nhờ so số dư', async () => {
  const order = await newOrder('EXCHANGE')
  await merchant('/merchant/simulator/exchange-withdraw', { to: order.address, amountWei: order.amount_eth_wei, viaContract: true })
  await reach(order, 'NEEDS_REVIEW')
  const kase = await caseOf(order)
  assert.equal(kase.case_type, 'BALANCE_MISMATCH')
  assert.equal(kase.amount_wei, order.amount_eth_wei)
  await refund(order, wallet.address)
  await reach(order, 'REFUNDED')
  await assertBalanced()
})

test('reorg: giao dịch sang block khác thì đếm lại, không áp lại hạn 15 phút', async () => {
  const order = await newOrder()
  await pay(order)
  const first = (await reach(order, 'CONFIRMING')).transactions[0]
  // Đơn đã quá hạn vào lúc reorg xảy ra.
  app.db.run('UPDATE orders SET created_at = created_at - ?1, expires_at = expires_at - ?1 WHERE order_id = ?2', WINDOW - 10, order.order_id)
  const drift = async () => (await provider.getBlock('latest')).timestamp - Date.now() / 1000
  const before = await drift()
  const r = await merchant(`/merchant/simulator/orders/${order.order_id}/reorg`, { mode: 'reinclude' })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  // Test đào 16 block mỗi giây thật nên giờ chuỗi vốn đã chạy trước; reorg không được cộng thêm vào đó.
  assert.ok((await drift()) - before < 15, 'reorg không được đẩy đồng hồ chuỗi về tương lai')
  const moved = await until(async () => {
    const o = (await buyer('/orders/' + order.order_id)).body
    return o.transactions[0].reorgs > 0 && o
  }, 'watcher phát hiện reorg')
  assert.notEqual(moved.transactions[0].block_hash, first.block_hash)
  assert.ok(moved.transactions[0].block_number > first.block_number)
  await reach(order, 'COMPLETED')
  await assertBalanced()
})

test('reorg của đơn này không làm mất tiền của đơn khác, kể cả ví vừa được cấp ETH', async () => {
  const first = await newOrder()
  const other = await newOrder()
  const fresh = Wallet.createRandom().connect(provider)
  await pay(first)
  await reach(first, 'CONFIRMING')
  await buyer('/network/faucet', { address: fresh.address })
  await until(async () => (await provider.getBalance(fresh.address)) > 0n, 'cấp ETH')
  await fresh.sendTransaction({ to: other.address, value: BigInt(other.amount_eth_wei) })
  await reach(other, 'CONFIRMING')
  const r = await merchant(`/merchant/simulator/orders/${first.order_id}/reorg`, { mode: 'reinclude' })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  await reach(first, 'COMPLETED')
  await reach(other, 'COMPLETED')
  await assertBalanced()
})

test('reorg làm mất giao dịch: đơn chuyển đối soát, trả lại được', async () => {
  const order = await newOrder('EXCHANGE')
  await merchant('/merchant/simulator/exchange-withdraw', { to: order.address, amountWei: order.amount_eth_wei })
  await reach(order, 'CONFIRMING')
  assert.equal((await merchant(`/merchant/simulator/orders/${order.order_id}/reorg`, { mode: 'drop' })).status, 200)
  const lost = await reach(order, 'NEEDS_REVIEW')
  assert.equal(lost.transactions[0].chain_status, 'DROPPED')
  await assertBalanced()
  await merchant('/merchant/simulator/exchange-withdraw', { to: order.address, amountWei: order.amount_eth_wei })
  await reach(order, 'COMPLETED')
  await assertBalanced()
})

test('reorg làm mất rồi trả lại khoản trả dư: dùng tiếp khoản cũ, không mở khoản thứ hai', async () => {
  const order = await newOrder()
  const raw = await wallet.signTransaction(await wallet.populateTransaction({ to: order.address, value: BigInt(order.amount_eth_wei) + parseEther('0.05') }))
  await provider.broadcastTransaction(raw)
  await reach(order, 'OVERPAID')
  const { case_id } = await caseOf(order)
  assert.equal((await merchant(`/merchant/simulator/orders/${order.order_id}/reorg`, { mode: 'drop' })).status, 200)
  await reach(order, 'NEEDS_REVIEW')
  assert.equal((await caseOf(order)).amount_wei, '0')
  assert.equal((await merchant(`/merchant/cases/${case_id}/resume`, {})).status, 409, 'không còn tiền thì không hoàn')
  await provider.broadcastTransaction(raw)
  const back = await reach(order, 'COMPLETED')
  assert.deepEqual(back.cases.map((c) => [c.case_id, c.case_type, c.amount_wei]), [[case_id, 'OVERPAID_EXCESS', parseEther('0.05').toString()]])
  await refund(order)
  await assertBalanced()
})

test('reorg lấy mất một phần: chủ shop đưa phần còn lại về luồng hoàn tiền', async () => {
  const order = await newOrder()
  await pay(order, parseEther('0.01'))
  await reach(order, 'UNDERPAID')
  await pay(order, parseEther('0.002'))
  await until(async () => (await caseOf(order)).amount_wei === parseEther('0.012').toString(), 'cộng dồn')
  assert.equal((await merchant(`/merchant/simulator/orders/${order.order_id}/reorg`, { mode: 'drop' })).status, 200)
  await reach(order, 'NEEDS_REVIEW')
  const kase = await caseOf(order)
  assert.equal(kase.amount_wei, parseEther('0.01').toString())
  assert.equal((await merchant(`/merchant/cases/${kase.case_id}/resume`, {})).body.case.status, 'AWAITING_REFUND_ADDRESS')
  assert.equal((await merchant(`/merchant/cases/${kase.case_id}/remind`, {})).status, 429, 'không gửi thư nhắc dồn dập')
  await refund(order, wallet.address)
  await reach(order, 'REFUNDED')
  await assertBalanced()
})

test('địa chỉ hoàn là hợp đồng thì bị từ chối ngay khi khách nhập', async () => {
  const order = await newOrder('EXCHANGE')
  const { body } = await merchant('/merchant/simulator/exchange-withdraw', { to: order.address, amountWei: '1000000000000000', viaContract: true })
  await reach(order, 'NEEDS_REVIEW')
  const { case_id } = await caseOf(order)
  const contract = (await provider.getTransaction(body.txHash)).to
  const r = await buyer(`/orders/${order.order_id}/cases/${case_id}/address`, { address: contract, confirmed: true })
  assert.equal(r.status, 400)
  assert.match(r.body.error, /smart contract/)
  assert.equal((await buyer('/emails')).body[0].email_type, 'BALANCE_MISMATCH_NOTICE', 'khách được báo qua email')
})

test('địa chỉ trong CSDL bị sửa: không đưa cho khách và báo cho chủ shop', async () => {
  const order = await newOrder()
  const set = (address) => app.db.run('UPDATE payment_addresses SET address = ? WHERE order_id = ?', address, order.order_id)
  set(wallet.address)
  const seen = await buyer('/orders/' + order.order_id)
  assert.equal(seen.status, 409)
  assert.equal(JSON.stringify(seen.body).includes(wallet.address), false)
  assert.equal((await merchant('/merchant/orders/' + order.order_id)).body.intact, false)
  set(order.address)
  const ok = (await merchant('/merchant/orders/' + order.order_id)).body
  assert.equal(ok.intact, true)
  assert.deepEqual(ok.items.map((i) => i.quantity), [1, 1])
})

test('địa chỉ giao hàng: bắt buộc, gọn lại, chỉ chủ đơn và chủ shop thấy, điền sẵn cho đơn sau', async () => {
  const items = [{ productId: 1, quantity: 1 }]
  for (const bad of [undefined, { ...shipping, name: ' ' }, { ...shipping, phone: '12ab' }, { ...shipping, address: 'Hà Nội' }]) {
    assert.equal((await buyer('/orders', { items, sourceType: 'OTHER', shipping: bad })).status, 400, JSON.stringify(bad))
  }
  const order = await newOrder()
  assert.deepEqual([order.ship_name, order.ship_phone, order.ship_address], ['Nguyễn An', '0912345678', shipping.address])
  assert.equal((await merchant('/merchant/orders/' + order.order_id)).body.ship_address, shipping.address)
  assert.equal((await buyer('/shipping')).body.phone, '0912345678')
  assert.equal((await client()('/shipping')).status, 401)
})

test('100 đơn cùng lúc nhận 100 địa chỉ khác nhau', async () => {
  const ids = await Promise.all(Array.from({ length: 100 }, () =>
    app.orders.createOrder(1, [{ productId: 2, quantity: 1 }], 'OTHER', shipping)))
  const rows = app.db.all('SELECT address, derivation_index FROM payment_addresses')
  assert.equal(new Set(ids).size, 100)
  assert.equal(new Set(rows.map((r) => r.address)).size, rows.length)
  assert.equal(owner.walletAt(rows.at(-1).derivation_index).address, rows.at(-1).address)
})

test('webhook Telegram: chỉ nhận khi có đúng khóa bí mật', async () => {
  const post = (key) => fetch(base + '/telegram/webhook', { method: 'POST', headers: { 'content-type': 'application/json', ...(key && { 'x-telegram-bot-api-secret-token': key }) }, body: '{}' })
  assert.equal((await post()).status, 403)
  assert.equal((await post('sai')).status, 403)
  assert.equal((await post(app.telegram.secret)).status, 200)
})

test('phân quyền và RPC công khai', async () => {
  const stranger = client()
  assert.equal((await stranger('/merchant/dashboard')).status, 401)
  assert.equal((await stranger('/orders/1001')).status, 401)
  await stranger('/register', { email: 'nguoila@example.com', password: 'matkhau123' })
  assert.equal((await stranger('/orders/1001')).status, 404)
  assert.equal((await stranger('/merchant/cases')).status, 401)
  assert.equal((await stranger('/merchant/orders/1001')).status, 401)
  assert.equal((await client()('/network/faucet', { address: wallet.address })).status, 401)
  for (let i = 0; i < 10; i++) assert.equal((await client()('/login', { email: 'nguoila@example.com', password: 'sai' + i })).status, 401)
  assert.equal((await client()('/login', { email: 'nguoila@example.com', password: 'matkhau123' })).status, 429, 'chặn dò mật khẩu')
  const page = await fetch(base + '/api/health')
  assert.match(page.headers.get('content-security-policy'), /default-src 'self'/)
  assert.equal((await stranger('/merchant/simulator')).status, 401)
  assert.equal((await stranger('/merchant/simulator/orders/1001/expire', {})).status, 401)
  assert.equal((await stranger('/merchant/simulator/exchange-withdraw', {})).status, 401)
  assert.equal(/password|matkhau/i.test(JSON.stringify((await stranger('/config')).body)), false)
  for (const method of ['evm_mine', 'hardhat_setBalance', 'eth_sendTransaction', 'eth_accounts']) {
    const res = await fetch(base + '/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 1, method, params: [] }) })
    assert.equal((await res.json()).error.code, -32601, method)
  }
})

test('máy chủ chỉ có xpub: không nạp mnemonic, từ chối khóa sai', async () => {
  const { createAddressService } = await import('../server/hd.js')
  const { readdirSync, readFileSync } = await import('node:fs')
  const { HDKey } = await import('@scure/bip32')
  assert.equal(createAddressService(owner.xpub).addressAt(7), owner.walletAt(7).address)
  assert.equal(owner.walletAt(7).address, (await import('ethers')).HDNodeWallet.fromPhrase(PHRASE, '', "m/44'/60'/0'/0/7").address)
  assert.throws(() => createAddressService(''), /MERCHANT_XPUB/)
  assert.throws(() => createAddressService('xpub-sai'), /định dạng/)
  const master = HDKey.fromMasterSeed(new Uint8Array(32).fill(1))
  assert.throws(() => createAddressService(master.privateExtendedKey), /xprv/)
  assert.throws(() => createAddressService(master.publicExtendedKey), /cấp tài khoản/)
  for (const file of readdirSync('server')) assert.doesNotMatch(readFileSync('server/' + file, 'utf8'), /bip39|\.\.\/signer/, `${file} không được đụng tới ví ký`)
  assert.equal((await merchant('/merchant/signer/refund', { caseId: 1 })).status, 404, 'máy chủ không còn đường ký hoàn')
})

const drop = async (order) => assert.equal((await merchant(`/merchant/simulator/orders/${order.order_id}/reorg`, { mode: 'drop' })).status, 200)
const seen = (order, n) => until(async () => {
  const o = (await buyer('/orders/' + order.order_id)).body
  return o.transactions.length >= n && o
}, `thấy ${n} giao dịch`)
const closedCase = (order) => until(async () => {
  const c = await caseOf(order)
  return c.status === 'CLOSED' && c
}, 'khoản được đóng')

test('L1: trả đủ rồi gửi thêm, reorg chỉ mất khoản thêm: đơn vẫn hoàn tất', async () => {
  const order = await newOrder()
  await pay(order)
  await reach(order, 'CONFIRMING')
  await pay(order, parseEther('0.01'))
  await reach(order, 'OVERPAID')
  await drop(order)
  assert.equal((await closedCase(order)).amount_wei, '0')
  await reach(order, 'COMPLETED')
  await assertBalanced()
})

test('L2: đơn đã hoàn xong, khoản gửi thêm bị mất: không đòi hoàn tiền không còn', async () => {
  const order = await newOrder()
  await pay(order, parseEther('0.01'))
  await reach(order, 'UNDERPAID')
  await refund(order, wallet.address)
  await reach(order, 'REFUNDED')
  await pay(order, parseEther('0.02'))
  await seen(order, 2)
  const [mail] = (await buyer('/emails')).body
  assert.equal(mail.email_type, 'EXTRA_PAYMENT_NOTICE')
  assert.doesNotMatch(JSON.stringify(mail.body), /goes ahead/)
  await drop(order)
  assert.equal((await closedCase(order)).amount_wei, '0')
  assert.equal((await buyer('/orders/' + order.order_id)).body.status, 'REFUNDED')
  await assertBalanced()
})

test('L3: khoản thứ hai của đơn trả thiếu bị mất: không ghi lại số đã hoàn', async () => {
  const order = await newOrder()
  await pay(order, parseEther('0.01'))
  await reach(order, 'UNDERPAID')
  const { case_id } = await caseOf(order)
  await buyer(`/orders/${order.order_id}/cases/${case_id}/address`, { confirmed: true })
  await until(async () => (await merchant('/merchant/cases/' + case_id)).body.fundsSafe, 'đủ xác nhận')
  const { body } = await merchant(`/merchant/cases/${case_id}/verify`, { approve: true })
  await pay(order, parseEther('0.005'))
  await seen(order, 2)
  const txHash = await sign(body.refundRequest)
  await until(async () => (await merchant(`/merchant/cases/${case_id}/refund`, { txHash })).status === 200, 'ghi nhận hoàn')
  await drop(order)
  assert.equal((await closedCase(order)).amount_wei, '0')
  await reach(order, 'REFUNDED')
  await assertBalanced()
})

test('khoản gửi thêm bị mất rồi quay lại chuỗi: mở khoản mới và hoàn được', async () => {
  const order = await newOrder()
  await pay(order)
  await reach(order, 'COMPLETED')
  const raw = await wallet.signTransaction(await wallet.populateTransaction({ to: order.address, value: parseEther('0.01') }))
  await provider.broadcastTransaction(raw)
  await seen(order, 2)
  await drop(order)
  await closedCase(order)
  await provider.broadcastTransaction(raw)
  await until(async () => (await caseOf(order)).status === 'AWAITING_BUYER_CONFIRMATION', 'mở khoản mới')
  await refund(order)
  await assertBalanced()
})

test('L4: giao dịch nằm trong block thay thế có số nhỏ hơn block đã quét vẫn được tìm thấy', async () => {
  const other = await start({ port: 0, blockTimeMs: 3_600_000, watcherIntervalMs: 3_600_000, dbPath: ':memory:', mailUrl: '', xpub: owner.xpub, buyerEmail: 'b@example.com', buyerPassword: 'matkhau-khach', merchantPassword: 'matkhau-shop' })
  try {
    const { chain, orders, watcher } = other
    const mine = async (n) => {
      for (let i = 0; i < n; i++) await chain.rpc('evm_mine', [Number((await chain.rpc('eth_getBlockByNumber', ['latest', false])).timestamp) + 1])
    }
    const payer = Wallet.createRandom().connect(chain.provider)
    await chain.sendFromFunder({ to: payer.address, value: parseEther('1') })
    await mine(1)
    const order = orders.getOrder(await orders.createOrder(1, [{ productId: 1, quantity: 1 }], 'METAMASK_SELF_CUSTODY', shipping))
    const snapshot = await chain.rpc('evm_snapshot')
    await mine(6)
    await watcher.run()
    await chain.rpc('evm_revert', [snapshot])
    await payer.sendTransaction({ to: orders.view(order).address, value: BigInt(order.amount_eth_wei) })
    await mine(8)
    await watcher.run()
    assert.equal(orders.getOrder(order.order_id).status, 'CONFIRMING')
    assert.equal(orders.casesOf(order.order_id).length, 0)
  } finally { await other.stop() }
})

test('L5: đơn mất tiền và khoản quá nhỏ đều đóng được, phải có lý do', async () => {
  const lost = await newOrder()
  assert.equal((await merchant(`/merchant/orders/${lost.order_id}/close`, { reason: 'thử' })).status, 409, 'đơn đang chờ thì không đóng')
  await pay(lost)
  await reach(lost, 'CONFIRMING')
  await drop(lost)
  await reach(lost, 'NEEDS_REVIEW')
  assert.equal((await merchant(`/merchant/orders/${lost.order_id}/close`, {})).status, 400)
  assert.equal((await buyer(`/orders/${lost.order_id}/close`, { reason: 'x' })).status, 404, 'khách không đóng được')
  assert.equal((await merchant(`/merchant/orders/${lost.order_id}/close`, { reason: 'Khách không mua nữa' })).status, 200)
  assert.equal((await buyer('/orders/' + lost.order_id)).body.status, 'EXPIRED')

  const dust = await newOrder()
  await pay(dust, BigInt(dust.amount_eth_wei) + 1n)
  await reach(dust, 'COMPLETED')
  const { case_id } = await caseOf(dust)
  await buyer(`/orders/${dust.order_id}/cases/${case_id}/address`, { confirmed: true })
  await merchant(`/merchant/cases/${case_id}/verify`, { approve: true })
  assert.equal((await merchant(`/merchant/cases/${case_id}/close`, { reason: 'Đã trao đổi với khách' })).body.case.status, 'CLOSED')
  await assertBalanced()
})

test('L5: khoản còn đủ tiền để hoàn thì không được đóng', async () => {
  const order = await newOrder('EXCHANGE')
  await merchant('/merchant/simulator/exchange-withdraw', { to: order.address, amountWei: order.amount_eth_wei, viaContract: true })
  await reach(order, 'NEEDS_REVIEW')
  const { case_id } = await caseOf(order)
  assert.equal((await merchant(`/merchant/cases/${case_id}/close`, { reason: 'x' })).status, 409)
  assert.equal((await merchant(`/merchant/orders/${order.order_id}/close`, { reason: 'x' })).status, 409)
})

test('L7: thư đã gửi giữ nguyên số tiền lúc gửi', async () => {
  const order = await newOrder()
  await pay(order, parseEther('0.01'))
  await reach(order, 'UNDERPAID')
  const first = async () => (await buyer('/emails')).body.filter((m) => m.order_id === order.order_id).at(-1).body[0]
  const before = await first()
  await pay(order, parseEther('0.002'))
  await until(async () => (await caseOf(order)).amount_wei === parseEther('0.012').toString(), 'cộng dồn')
  assert.equal(await first(), before)
  assert.match(before, /received 0\.01 ETH/)
})

test('L8: cookie hỏng được coi như chưa đăng nhập', async () => {
  const res = await fetch(base + '/api/me', { headers: { cookie: 'shop_buyer=%' } })
  assert.equal(res.status, 200)
  assert.equal((await res.json()).buyer, null)
})

test('ví ký từ chối yêu cầu sai và không gửi hoàn hai lần', async () => {
  const { mkdtempSync } = await import('node:fs')
  const sentFile = mkdtempSync((await import('node:os')).tmpdir() + '/moc-lam-') + '/sent.json'
  const order = await newOrder()
  await pay(order, BigInt(order.amount_eth_wei) + parseEther('0.01'))
  await reach(order, 'COMPLETED')
  const { case_id } = await caseOf(order)
  await buyer(`/orders/${order.order_id}/cases/${case_id}/address`, { confirmed: true })
  const { refundRequest } = (await merchant(`/merchant/cases/${case_id}/verify`, { approve: true })).body
  const prepare = (request) => prepareRefund({ mnemonic: PHRASE, request, rpcUrl: base + '/rpc', sentFile })
  const parts = refundRequest.split(':')
  const change = (i, value) => parts.map((p, n) => (n === i ? value : p)).join(':')
  await assert.rejects(prepare('xin chào'), /không đúng/)
  await assert.rejects(prepare(change(1, '1')), /mạng 1/)
  await assert.rejects(prepare(change(3, String(Number(parts[3]) + 1))), /không phải địa chỉ số/)
  await assert.rejects(prepare(change(6, parseEther('5').toString())), /chỉ còn/)
  const plan = await prepare(refundRequest)
  const txHash = await plan.send()
  plan.close()
  // Địa chỉ này vẫn còn tiền hàng của đơn, nên ký lần hai sẽ mất doanh thu nếu không bị chặn.
  await assert.rejects(prepare(refundRequest), /đã được gửi hoàn trước đó/)
  assert.equal((await merchant(`/merchant/cases/${case_id}/refund`, { txHash })).status, 200)
  await assertBalanced()
})

test('tồn kho: giữ khi đặt, nhả khi hết hạn, trừ khi hoàn tất, không bán quá số có', async () => {
  const add = await merchant('/merchant/products', { name: 'Đèn lồng', description: 'Đèn lụa', cents: 1000, stock: 2, image: 'data:image/png;base64,iVBORw0KGgo=' })
  assert.equal(add.status, 201, JSON.stringify(add.body))
  const id = add.body.product_id
  const stock = async () => { const p = (await merchant('/merchant/products')).body.find((x) => x.product_id === id); return [p.stock_quantity, p.held, p.available] }
  const order = (quantity) => buyer('/orders', { items: [{ productId: id, quantity }], sourceType: 'METAMASK_SELF_CUSTODY', shipping })
  assert.equal((await order(3)).status, 409)
  const race = await Promise.all([order(2), order(2)])
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409], 'hai khách không cùng giữ được món cuối')
  assert.deepEqual(await stock(), [2, 2, 0])
  assert.equal((await order(1)).status, 409)
  const first = { order_id: race.find((r) => r.status === 201).body.orderId }
  await merchant(`/merchant/simulator/orders/${first.order_id}/expire`, {})
  await reach(first, 'EXPIRED')
  assert.deepEqual(await stock(), [2, 0, 2])

  // Đơn đã nhả hàng mà khách trả muộn: hết hàng thì không giữ đơn được, có hàng lại thì được.
  const second = (await order(1)).body.orderId
  await pay((await buyer('/orders/' + first.order_id)).body)
  await reach(first, 'LATE_REVIEW')
  const late = await caseOf(first)
  const keep = () => merchant(`/merchant/cases/${late.case_id}/late-choice`, { choice: 'KEEP_ORDER', accept: true, reason: 'Khách vẫn mua' })
  assert.equal((await keep()).status, 409)
  const edit = (change) => merchant(`/merchant/products/${id}`, { name: 'Đèn lồng', description: 'Đèn lụa', cents: 2500, stock: 3, active: true, ...change })
  assert.equal((await edit({ stock: 0 })).status, 409, 'không hạ thấp hơn số đang giữ')
  assert.equal((await edit({})).status, 200)
  assert.equal((await keep()).status, 200)
  await reach(first, 'COMPLETED')
  assert.deepEqual(await stock(), [1, 1, 0])
  assert.equal((await buyer('/orders/' + second)).body.total_usd_cents, 1000, 'đổi giá không đụng đơn cũ')
  assert.equal((await edit({ stock: 1, active: false })).status, 200)
  assert.equal((await buyer('/products')).body.some((p) => p.product_id === id), false)
  assert.equal((await fetch(`${base}/api/products/${id}/image`)).headers.get('content-type'), 'image/png')
  for (const bad of [{ cents: 0 }, { stock: -1 }, { stock: 1.5 }, { name: '' }, { image: 'https://x.test/a.png' }]) assert.equal((await edit(bad)).status, 400, JSON.stringify(bad))
  assert.equal((await buyer('/merchant/products')).status, 401)
  await assertBalanced()
})

test('khởi động lại: index và số đơn đếm tiếp, không cấp lại địa chỉ cũ', async () => {
  const { mkdtempSync } = await import('node:fs')
  const counterPath = mkdtempSync((await import('node:os')).tmpdir() + '/moc-lam-') + '/counter.json'
  const run = async (xpub, paymentWindowSec) => {
    const other = await start({ port: 0, watcherIntervalMs: 3_600_000, dbPath: ':memory:', mailUrl: '', xpub, counterPath, paymentWindowSec, buyerEmail: 'b@example.com', buyerPassword: 'matkhau-khach', merchantPassword: 'matkhau-shop' })
    try { return other.orders.view(other.orders.getOrder(await other.orders.createOrder(1, [{ productId: 1, quantity: 1 }], 'OTHER', shipping))) } finally { await other.stop() }
  }
  const a = await run(owner.xpub, 900)
  const b = await run(owner.xpub, 120)
  assert.deepEqual([a.order_id, a.derivation_index, b.order_id, b.derivation_index], [1001, 0, 1002, 1])
  assert.notEqual(a.address, b.address)
  assert.equal(b.expires_at - b.created_at, 120, 'cửa sổ thanh toán đổi được bằng cấu hình')
  const c = await run(openWallet('test test test test test test test test test test test junk').xpub, 900)
  assert.deepEqual([c.order_id, c.derivation_index], [1003, 0], 'ví khác thì index đếm lại')
})

test('giao hàng: chỉ đơn COMPLETED, đi từng bước, không đụng tới thanh toán, tiền và tồn kho', async () => {
  const order = await newOrder()
  const path = `/merchant/orders/${order.order_id}/delivery`
  const parcel = { status: 'SHIPPED', carrier: '  Viettel   Post ', trackingCode: 'VTP 123-456' }
  assert.equal(order.delivery_status, null)
  assert.equal((await merchant(path, parcel)).status, 409, 'chưa trả tiền thì không giao')
  await pay(order, BigInt(order.amount_eth_wei) + parseEther('0.01'))
  await reach(order, 'OVERPAID')
  assert.equal((await merchant(path, parcel)).status, 409, 'chưa đủ xác nhận thì không giao')
  const paid = await reach(order, 'COMPLETED') // còn khoản dư chờ hoàn, vẫn giao được
  assert.equal(paid.delivery_status, 'PACKING')
  const before = [await assertBalanced(), (await merchant('/merchant/products')).body]

  assert.equal((await fetch(base + '/api' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(parcel) })).status, 401)
  assert.equal((await buyer(path, parcel)).status, 401, 'khách không tự đổi được')
  assert.equal((await merchant('/merchant/orders/999999/delivery', parcel)).status, 404)
  assert.equal((await merchant(path, { status: 'DELIVERED' })).status, 409, 'chưa gửi thì chưa thể đã giao')
  for (const bad of [{}, { status: 'COMPLETED' }, { ...parcel, carrier: 'x' }, { ...parcel, carrier: 'x'.repeat(41) }, { ...parcel, trackingCode: '' }, { ...parcel, trackingCode: '<b>1234' }]) {
    assert.equal((await merchant(path, bad)).status, 400, JSON.stringify(bad))
  }
  const sent = (await merchant(path, parcel)).body
  assert.deepEqual([sent.delivery_status, sent.carrier, sent.tracking_code, sent.delivered_at], ['SHIPPED', 'Viettel Post', 'VTP123-456', null])
  const seenByBuyer = (await buyer('/orders/' + order.order_id)).body
  assert.deepEqual([seenByBuyer.tracking_code, seenByBuyer.shipped_at], [sent.tracking_code, sent.shipped_at])

  // Sửa mã vận đơn không đổi giờ gửi; lỡ bấm đã giao thì lùi lại được.
  const fixed = (await merchant(path, { ...parcel, trackingCode: 'VTP999' })).body
  assert.deepEqual([fixed.tracking_code, fixed.shipped_at], ['VTP999', sent.shipped_at])
  const done = (await merchant(path, { status: 'DELIVERED' })).body
  assert.equal(done.delivery_status, 'DELIVERED')
  assert.ok(done.delivered_at >= done.shipped_at)
  assert.equal((await merchant(path, { status: 'DELIVERED' })).body.delivered_at, done.delivered_at, 'bấm lại không đổi giờ')
  const back = (await merchant(path, { ...parcel, trackingCode: 'VTP999' })).body
  assert.deepEqual([back.delivery_status, back.delivered_at], ['SHIPPED', null])

  const after = [await assertBalanced(), (await merchant('/merchant/products')).body]
  assert.equal(after[0].orders.find((o) => o.order_id === order.order_id).delivery_status, 'SHIPPED')
  assert.equal((await buyer('/orders/' + order.order_id)).body.status, 'COMPLETED')
  assert.deepEqual([after[0].totals.R, after[0].totals.P], [before[0].totals.R, before[0].totals.P])
  assert.deepEqual(after[1], before[1], 'tồn kho không đổi')
})
