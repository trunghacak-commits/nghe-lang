import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRateService } from '../server/rate.js'
import { COMMANDS, createSupport } from '../server/support.js'
import { caseText, createTelegram, paidText } from '../server/telegram.js'

const json = (body, status = 200) => new Response(JSON.stringify(body), { status })
const rate = (answers) => {
  const asked = []
  const service = createRateService({
    fallbackRateCents: 350_000, rateCacheMs: 60_000,
    fetchImpl: async (url) => {
      const name = ['coinbase', 'kraken', 'coingecko'].find((n) => url.includes(n))
      asked.push(name)
      return answers[name]?.() ?? json({}, 429)
    },
  })
  return { asked, service }
}

test('tỷ giá: nguồn đầu trả lời thì không hỏi nguồn khác, và được giữ lại để dùng tiếp', async () => {
  const { asked, service } = rate({ coinbase: () => json({ data: { amount: '2971.455', currency: 'USD' } }) })
  const r = await service.get()
  assert.deepEqual([r.cents, r.source, r.provider], [297146, 'API', 'Coinbase'])
  await service.get()
  assert.deepEqual(asked, ['coinbase'])
})
test('tỷ giá: nguồn lỗi hoặc trả dữ liệu lạ thì chuyển nguồn kế tiếp', async () => {
  const kraken = () => json({ error: [], result: { XETHZUSD: { c: ['2970.10000', '0.5'] } } })
  assert.equal((await rate({ coinbase: () => json({ data: {} }), kraken }).service.get()).cents, 297010)
  const third = await rate({ kraken: () => json({ error: ['EService'] }), coingecko: () => json({ ethereum: { usd: 2969 } }) }).service.get()
  assert.deepEqual([third.cents, third.provider], [296900, 'CoinGecko'])
})
test('tỷ giá: mọi nguồn lỗi thì dùng mức dự phòng', async () => {
  const { asked, service } = rate({ kraken: () => { throw new Error('mất mạng') } })
  const r = await service.get()
  assert.deepEqual([r.cents, r.source, r.provider], [350_000, 'FALLBACK', null])
  assert.equal(asked.length, 3)
})

test('Telegram: chưa có token thì không gọi ra ngoài', async () => {
  let calls = 0
  const bot = createTelegram({ telegramBotToken: '', telegramChatId: '', fetchImpl: async () => calls++ })
  bot.start(); bot.send('x'); await bot.stop()
  assert.equal(calls, 0)
})
test('Telegram: gửi lần lượt, một tin lỗi không chặn tin sau', async () => {
  const sent = []
  const bot = createTelegram({
    telegramBotToken: 'T', telegramChatId: '42', telegramGapMs: 1,
    fetchImpl: async (url, { body }) => {
      sent.push([url.split('/').at(-1), JSON.parse(body)])
      return sent.length === 1 ? json({ ok: false, error_code: 403, description: 'blocked' }, 403) : json({ ok: true, result: {} })
    },
  })
  const order = { order_id: 1001, amount_eth_wei: '25428571428571429', total_usd_cents: 8900 }
  bot.send(caseText(order, 'UNDERPAID', '1000000000000000'))
  bot.send(paidText(order))
  while (sent.length < 2) await new Promise((r) => setTimeout(r, 5))
  await bot.stop()
  assert.equal(sent[1][0], 'sendMessage')
  assert.equal(sent[1][1].chat_id, '42')
  assert.match(sent[1][1].text, /#1001 đã thanh toán xong\n0\.025428571428571429 ETH \(\$89\.00\)/)
})
// Bot hỗ trợ: dựng đơn giả, gửi tin như Telegram gửi và đọc câu trả lời.
function supportBot({ status = 'CONFIRMING', caseStatus, hasOwner = true, delivery } = {}) {
  const calls = []
  const alerts = []
  const all = [
    { order_id: 1001, customer_id: 1, status, amount_eth_wei: '25428571428571429', expires_at: 0, ...delivery },
    { order_id: 1002, customer_id: 2, status: 'COMPLETED', amount_eth_wei: '777', expires_at: 0 },
  ]
  const support = createSupport({
    db: { all: (sql, customer) => all.filter((o) => o.customer_id === customer) },
    orders: { getOrder: (id) => all.find((o) => o.order_id === id), liveTxs: () => [{ confirmations: 12 }], casesOf: () => (caseStatus ? [{ status: caseStatus }] : []) },
    telegram: { url: () => 'https://t.me/shop_bot', hasOwner, send: (text) => alerts.push(text), call: async (method, body) => { calls.push([method, body]) } },
    config: { telegramUrl: 'https://t.me/STAFF', siteUrl: 'https://shop.test', paymentWindowSec: 900, requiredConfirmations: 40 },
  })
  const last = () => calls.at(-1)[1]
  const say = async (text, chat = 5, type = 'private') => { await support.onUpdate({ message: { chat: { id: chat, type }, from: { language_code: 'en' }, text } }); return last() }
  const press = async (data, chat = 5) => { await support.onUpdate({ callback_query: { id: 'q', data, from: { language_code: 'en' }, message: { message_id: 3, chat: { id: chat, type: 'private' } } } }); return last() }
  return { support, calls, alerts, say, press, start: (customer, order) => '/start ' + support.linkFor(customer, order).split('start=')[1] }
}
const urls = (body) => body.reply_markup.inline_keyboard.flat().map((b) => b.url).filter(Boolean)
const hasPerson = (body) => urls(body).some((u) => u.startsWith('https://t.me/STAFF'))

test('bot hỗ trợ: mọi câu lệnh trong menu đều có câu trả lời, ở cả hai ngôn ngữ', async () => {
  for (const [key, list] of Object.entries(COMMANDS)) {
    const bot = supportBot()
    if (key === 'vi') await bot.press('lang:vi')
    const unknown = (await bot.say('linh tinh')).text
    for (const [command] of list) {
      const body = await bot.say('/' + command)
      assert.notEqual(body.text, unknown, command)
      for (const b of body.reply_markup.inline_keyboard.flat()) assert.ok(b.url || Buffer.byteLength(b.callback_data) <= 64)
      if (command === 'language') await bot.say('/language')
    }
  }
})
test('bot hỗ trợ: không cho xem đơn khi chưa chứng minh là chủ đơn', async () => {
  const bot = supportBot()
  for (const body of [await bot.say('/orders'), await bot.say('1001'), await bot.press('o:1001'), await bot.press('late:1001:CANCEL')]) assert.doesNotMatch(body.text, /0\.0254|12\/40/)
  const good = bot.start(1, 1001)
  assert.ok(good.length - 7 <= 64)
  assert.match((await bot.say(good.replace('1_1001', '2_1002'))).text, /expired/)
  assert.match((await bot.say(good)).text, /#1001[\s\S]*12\/40/)
  assert.match((await bot.say('1002')).text, /not in your account/)
  assert.match((await bot.press('o:1002')).text, /not in your account/)
  assert.doesNotMatch((await bot.say('/orders', 6)).text, /12\/40/, 'cuộc trò chuyện khác không dùng ké được')
})
test('bot hỗ trợ: nút người thật chỉ hiện khi cần', async () => {
  const bot = supportBot()
  for (const c of ['/start', '/pay', '/late', '/human', '/refund']) assert.equal(hasPerson(await bot.say(c)), false, c)
  assert.equal(hasPerson(await bot.say(bot.start(1, 1001))), false)
  const body = await bot.press('help:order:1001')
  assert.equal(hasPerson(body), true)
  assert.match(decodeURIComponent(urls(body)[0]), /order #1001/)
  for (const caseStatus of ['AWAITING_MERCHANT_VERIFICATION', 'NEEDS_REVIEW']) {
    const b = supportBot({ caseStatus })
    assert.equal(hasPerson(await b.say(b.start(1, 1001))), true, caseStatus)
  }
})
test('bot hỗ trợ: khách trả muộn chọn cách xử lý, chủ shop nhận được tin', async () => {
  const bot = supportBot({ status: 'LATE_REVIEW', caseStatus: 'AWAITING_CONTACT' })
  await bot.say(bot.start(1, 1001))
  assert.match((await bot.press('late:1001:KEEP_ORDER')).text, /passed your choice/)
  assert.match(bot.alerts[0], /#1001.*giữ đơn/)
  await bot.press('late:1001:BAY_BA'); await bot.press('late:1002:CANCEL')
  assert.equal(bot.alerts.length, 1)
})
test('bot hỗ trợ: báo kiện hàng đang ở đâu, tên đơn vị giao không chèn được thẻ HTML', async () => {
  const ask = async (delivery) => { const bot = supportBot({ status: 'COMPLETED', delivery }); return (await bot.say(bot.start(1, 1001))).text }
  const parcel = { carrier: 'J&T <b>', tracking_code: 'JT123' }
  assert.match(await ask({ delivery_status: 'PACKING' }), /packing/)
  assert.match(await ask({ delivery_status: 'SHIPPED', ...parcel }), /on its way: J&amp;T &lt;b&gt;, <code>JT123<\/code>/)
  assert.match(await ask({ delivery_status: 'DELIVERED', ...parcel }), /delivered[\s\S]*7 days/)
})
test('bot hỗ trợ: im lặng trong nhóm, chặn nhắn dồn dập, chỉ hiện chat id khi đang cài đặt', async () => {
  const bot = supportBot()
  await bot.support.onUpdate({ message: { chat: { id: -1, type: 'group' }, text: '/start' } })
  assert.equal(bot.calls.length, 0)
  assert.doesNotMatch((await bot.say('/start')).text, /Chat id/)
  for (let i = 0; i < 80; i++) await bot.say('/pay')
  assert.ok(bot.calls.length <= 60)
  assert.match((await supportBot({ hasOwner: false }).say('/start', 99)).text, /Chat id: <code>99/)
})
test('Telegram: có địa chỉ web thì đăng ký webhook, không thì tự hỏi', async () => {
  for (const siteUrl of ['https://shop.test', '']) {
    const methods = []
    const bot = createTelegram({
      telegramBotToken: 'T', telegramChatId: '', siteUrl,
      fetchImpl: async (url, { signal }) => {
        const method = url.split('/').at(-1)
        methods.push(method)
        if (method === 'getUpdates') return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
        return json({ ok: true, result: { username: 'shop_bot' } })
      },
    })
    bot.start(() => {}, COMMANDS)
    while (!methods.includes(siteUrl ? 'setWebhook' : 'getUpdates')) await new Promise((r) => setTimeout(r, 5))
    assert.equal(bot.url(), 'https://t.me/shop_bot')
    assert.equal(methods.includes('getUpdates'), !siteUrl)
    await bot.stop()
  }
})
