import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { formatEther } from 'ethers'

const LINK_MAX_AGE = 3600
const PER_MINUTE = 30
// Tên đơn vị giao do Merchant gõ, tin nhắn gửi dạng HTML nên phải thoát ký tự.
const safe = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const parcel = (o) => `${safe(o.carrier)}, <code>${safe(o.tracking_code)}</code>`
const eth = (wei) => `${formatEther(wei)} ETH`

// Khóa rỗng là danh sách mặc định cho mọi ngôn ngữ khác.
export const COMMANDS = {
  '': [['start', 'Main menu'], ['orders', 'Check my order'], ['pay', 'How to pay'], ['confirming', 'Why is it still confirming?'], ['less', 'I paid too little'],
    ['more', 'I paid too much'], ['late', 'I paid late'], ['refund', 'Refunds'], ['safety', 'Stay safe'], ['human', 'Talk to a person'], ['language', 'Tiếng Việt / English']],
  vi: [['start', 'Menu chính'], ['orders', 'Xem đơn của tôi'], ['pay', 'Cách thanh toán'], ['confirming', 'Sao chờ xác nhận lâu?'], ['less', 'Tôi trả thiếu'],
    ['more', 'Tôi trả dư'], ['late', 'Tôi trả muộn'], ['refund', 'Hoàn tiền'], ['safety', 'An toàn'], ['human', 'Gặp người thật'], ['language', 'Tiếng Việt / English']],
}

// Mỗi chủ đề là một câu lệnh và một nút trong menu.
const TOPICS = {
  pay: {
    en: ['💳 How to pay', ({ minutes }) => `<b>How to pay</b>\n1. Open your order and copy the exact ETH amount and the address, or scan the QR code.\n2. Send it in <b>one</b> transaction on the network shown on the page, <b>Hardhat Local (chain ID 31337)</b>. ETH sent on Ethereum mainnet will not reach us.\n3. It must reach a block within <b>${minutes} minutes</b>.\n\nEach order has its own address. Never reuse an old one.`],
    vi: ['💳 Cách thanh toán', ({ minutes }) => `<b>Cách thanh toán</b>\n1. Mở đơn, chép đúng số ETH và địa chỉ, hoặc quét mã QR.\n2. Gửi trong <b>một</b> giao dịch, đúng mạng ghi trên trang: <b>Hardhat Local (chain ID 31337)</b>. ETH gửi trên Ethereum mainnet sẽ không tới shop.\n3. Giao dịch phải vào block trong <b>${minutes} phút</b>.\n\nMỗi đơn có một địa chỉ riêng. Đừng dùng lại địa chỉ cũ.`],
  },
  confirming: {
    en: ['⏳ Still confirming', ({ required }) => `<b>Why is it still confirming?</b>\nWe wait for <b>${required} blocks</b> so the payment cannot be reversed. That is about ${Math.round(required * 12 / 60)} minutes on Ethereum and about ${required} seconds on our network.\n\nDo not send again. If you see no progress after that, check your order below.`],
    vi: ['⏳ Chờ xác nhận lâu', ({ required }) => `<b>Sao chờ xác nhận lâu?</b>\nShop chờ đủ <b>${required} block</b> để giao dịch không bị đảo ngược. Trên Ethereum mất khoảng ${Math.round(required * 12 / 60)} phút, trên mạng của shop khoảng ${required} giây.\n\nĐừng gửi lại. Nếu quá thời gian đó mà số không tăng, hãy xem đơn của bạn ở nút dưới.`],
  },
  less: {
    en: ['➖ Paid too little', () => '<b>You paid too little</b>\nDo <b>not</b> send the missing part: top-ups are not accepted. The full amount you sent is refunded, minus the network fee.\n\nOpen your order on the site and confirm your refund address.'],
    vi: ['➖ Trả thiếu', () => '<b>Bạn trả thiếu</b>\n<b>Đừng</b> gửi bù phần còn thiếu, shop không nhận trả bù. Toàn bộ số tiền đã gửi được hoàn lại, trừ phí mạng.\n\nMở đơn trên web và xác nhận địa chỉ nhận hoàn.'],
  },
  more: {
    en: ['➕ Paid too much', () => '<b>You paid too much</b>\nYour order goes ahead. Only the excess is refunded, minus the network fee.\n\nOpen your order on the site and confirm your refund address.'],
    vi: ['➕ Trả dư', () => '<b>Bạn trả dư</b>\nĐơn vẫn được xử lý bình thường. Chỉ phần dư được hoàn lại, trừ phí mạng.\n\nMở đơn trên web và xác nhận địa chỉ nhận hoàn.'],
  },
  late: {
    en: ['⏰ Paid late', ({ minutes }) => `<b>You paid after the ${minutes} minutes</b>\nYour money is held for review. You can:\n• keep the order at the locked rate, if in stock\n• cancel it for a full refund\n• change the product: full refund, then a new order\n\nCheck your order below to tell us your choice.`],
    vi: ['⏰ Trả muộn', ({ minutes }) => `<b>Bạn trả sau ${minutes} phút</b>\nTiền của bạn đang được giữ để đối soát. Bạn có thể:\n• giữ đơn theo tỷ giá đã khóa, nếu còn hàng\n• hủy đơn và nhận hoàn toàn bộ\n• đổi sản phẩm: hoàn toàn bộ rồi tạo đơn mới\n\nBấm xem đơn ở dưới để báo lựa chọn của bạn.`],
  },
  refund: {
    en: ['↩️ Refunds', ({ required }) => `<b>Refunds</b>\n1. Confirm your refund address on the order page.\n2. The original payment reaches ${required} confirmations.\n3. The shop checks the address and sends the refund.\n\nThe network fee is deducted. Never send a refund address in chat: we only accept it on the site, after you log in.`],
    vi: ['↩️ Hoàn tiền', ({ required }) => `<b>Hoàn tiền</b>\n1. Bạn xác nhận địa chỉ nhận hoàn ở trang đơn.\n2. Khoản tiền gốc đủ ${required} xác nhận.\n3. Shop kiểm tra địa chỉ rồi gửi hoàn.\n\nPhí mạng trừ vào số tiền hoàn. Đừng gửi địa chỉ ví qua chat: shop chỉ nhận trên web, sau khi bạn đăng nhập.`],
  },
  safety: {
    en: ['🛡 Stay safe', ({ human }) => `<b>Stay safe</b>\nWe never ask for your seed phrase, private key, password or OTP.${human ? `\n\nThe only staff account is ${human}. Anyone else who messages you is not us.` : ''}`],
    vi: ['🛡 An toàn', ({ human }) => `<b>An toàn</b>\nShop không bao giờ hỏi seed phrase, khóa riêng, mật khẩu hay OTP.${human ? `\n\nTài khoản nhân viên duy nhất là ${human}. Ai khác nhắn cho bạn đều không phải shop.` : ''}`],
  },
}

const TEXT = {
  en: {
    welcome: '<b>Nghề Làng support</b>\nHello! Choose what you need help with.',
    menu: '« Menu', mine: '📦 Check my order', still: 'This did not help', person: '👤 Message a person', site: 'Open my order', ordersSite: 'Open my orders on the site', other: 'Tiếng Việt',
    human: '<b>Talk to a person</b>\nWhat is it about? I can answer most questions right away.',
    escalate: (human) => human ? `OK, please message our staff at ${human}. Give your order number and say what happened.\n\nNever share your seed phrase, private key, password or OTP.` : 'No staff account is available right now. Please try again later.',
    unlinked: 'To protect your privacy I only show orders to their owner. Log in on the site, open your order and press <b>Get help on Telegram</b>. I will then recognise you.',
    expired: 'This link has expired. Open your order on the site and press <b>Get help on Telegram</b> again.',
    none: 'You have no orders yet.', pick: 'Which order?', unknown: 'I only understand the buttons and commands below.', notYours: 'This order is not in your account.',
    noted: (id) => `Thank you. We passed your choice for order #${id} to the shop. You will see the decision on the order page.`,
    notedFail: 'I could not reach the shop. Please message our staff.', changed: 'This order is no longer waiting for a choice.',
    keep: 'Keep the order', cancel: 'Cancel, full refund', change: 'Change product',
    draft: (id) => `Hello, I need help with order #${id}.`, draftPlain: 'Hello, I need help with my Nghề Làng order.',
    address: 'Open the order on the site and confirm your refund address.',
    verifying: 'The shop is checking your refund address. If the address is wrong, message a person now.',
    sending: 'Your address is verified and the shop is sending the refund.',
    status: {
      PENDING_PAYMENT: (o) => `Waiting for your payment of <code>${formatEther(o.amount_eth_wei)}</code> ETH. ${o.left > 0 ? `${o.left} min left.` : 'The time is over, do not send now.'}`,
      RECEIVED: () => 'Payment detected. We are checking the time and amount.',
      CONFIRMING: (o) => `Paid on time, exact amount. ${o.confirmations}/${o.required} confirmations. Nothing to do, just wait.`,
      OVERPAID: (o) => `You paid more than needed. The order goes ahead: ${o.confirmations}/${o.required} confirmations.`,
      UNDERPAID: () => 'You paid less than needed. Do not top up. The full amount will be refunded.',
      EXPIRED: () => 'No payment arrived in time. Do not send to the old address, create a new order instead.',
      LATE_REVIEW: () => 'Your payment arrived after the deadline. What would you like to do?',
      LATE_CONFIRMING: (o) => `The shop accepted your late payment. ${o.confirmations}/${o.required} confirmations.`,
      LATE_REFUND: () => 'The order is cancelled. The full amount will be refunded.',
      NEEDS_REVIEW: () => 'This payment needs a manual check by a person.',
      COMPLETED: (o) => ({ SHIPPED: () => `Paid. Your parcel is on its way: ${parcel(o)}.`, DELIVERED: () => `Your parcel was delivered: ${parcel(o)}. If anything arrived broken, send us a photo within 7 days.` }[o.delivery_status]?.() ?? 'Paid and confirmed. We are packing your order.'),
      REFUNDED: () => 'Refund sent. The transaction is on the order page.',
    },
  },
  vi: {
    welcome: '<b>Hỗ trợ Nghề Làng</b>\nXin chào! Bạn cần giúp về việc gì?',
    menu: '« Menu', mine: '📦 Xem đơn của tôi', still: 'Vẫn chưa giải quyết được', person: '👤 Nhắn người thật', site: 'Mở đơn của tôi', ordersSite: 'Mở danh sách đơn trên web', other: 'English',
    human: '<b>Gặp người thật</b>\nBạn cần hỏi về việc gì? Phần lớn câu hỏi tôi trả lời được ngay.',
    escalate: (human) => human ? `Bạn nhắn nhân viên ở ${human} nhé. Nhớ ghi mã đơn và chuyện đã xảy ra.\n\nĐừng bao giờ gửi seed phrase, khóa riêng, mật khẩu hay OTP.` : 'Hiện chưa có nhân viên nhận tin. Bạn thử lại sau nhé.',
    unlinked: 'Để bảo mật, tôi chỉ cho xem đơn với đúng chủ đơn. Bạn đăng nhập trên web, mở đơn và bấm <b>Get help on Telegram</b>, tôi sẽ nhận ra bạn.',
    expired: 'Liên kết này đã hết hạn. Bạn mở đơn trên web và bấm <b>Get help on Telegram</b> lần nữa.',
    none: 'Bạn chưa có đơn nào.', pick: 'Bạn muốn xem đơn nào?', unknown: 'Tôi chỉ hiểu các nút và câu lệnh dưới đây.', notYours: 'Đơn này không thuộc tài khoản của bạn.',
    noted: (id) => `Cảm ơn bạn. Tôi đã chuyển lựa chọn cho đơn #${id} tới shop. Quyết định sẽ hiện ở trang đơn.`,
    notedFail: 'Tôi chưa báo được cho shop. Bạn nhắn nhân viên giúp nhé.', changed: 'Đơn này không còn chờ bạn chọn nữa.',
    keep: 'Giữ đơn', cancel: 'Hủy, hoàn toàn bộ', change: 'Đổi sản phẩm',
    draft: (id) => `Chào shop, tôi cần hỗ trợ đơn #${id}.`, draftPlain: 'Chào shop, tôi cần hỗ trợ đơn hàng Nghề Làng.',
    address: 'Bạn mở đơn trên web và xác nhận địa chỉ nhận hoàn.',
    verifying: 'Shop đang kiểm tra địa chỉ nhận hoàn. Nếu địa chỉ sai, hãy nhắn người thật ngay.',
    sending: 'Địa chỉ đã được xác minh, shop đang gửi hoàn.',
    status: {
      PENDING_PAYMENT: (o) => `Đang chờ bạn trả <code>${formatEther(o.amount_eth_wei)}</code> ETH. ${o.left > 0 ? `Còn ${o.left} phút.` : 'Đã hết giờ, đừng gửi nữa.'}`,
      RECEIVED: () => 'Đã thấy tiền, đang kiểm tra thời gian và số tiền.',
      CONFIRMING: (o) => `Trả đúng hạn, đúng số tiền. Đã có ${o.confirmations}/${o.required} xác nhận. Bạn chỉ cần chờ.`,
      OVERPAID: (o) => `Bạn trả dư. Đơn vẫn được xử lý: ${o.confirmations}/${o.required} xác nhận.`,
      UNDERPAID: () => 'Bạn trả thiếu. Đừng gửi bù, toàn bộ số tiền sẽ được hoàn lại.',
      EXPIRED: () => 'Không có tiền đến đúng hạn. Đừng gửi vào địa chỉ cũ, hãy tạo đơn mới.',
      LATE_REVIEW: () => 'Tiền của bạn đến sau hạn. Bạn muốn xử lý thế nào?',
      LATE_CONFIRMING: (o) => `Shop đã nhận khoản trả muộn. Đã có ${o.confirmations}/${o.required} xác nhận.`,
      LATE_REFUND: () => 'Đơn đã hủy. Toàn bộ số tiền sẽ được hoàn lại.',
      NEEDS_REVIEW: () => 'Khoản này cần người thật kiểm tra.',
      COMPLETED: (o) => ({ SHIPPED: () => `Đã thanh toán. Hàng đang trên đường giao: ${parcel(o)}.`, DELIVERED: () => `Đã giao hàng: ${parcel(o)}. Nếu hàng bị vỡ, bạn gửi ảnh cho shop trong 7 ngày.` }[o.delivery_status]?.() ?? 'Đã thanh toán xong. Shop đang đóng gói hàng.'),
      REFUNDED: () => 'Đã gửi hoàn. Mã giao dịch có ở trang đơn.',
    },
  },
}
const CHOICE_FOR_SHOP = { KEEP_ORDER: 'giữ đơn (KEEP_ORDER)', CANCEL: 'hủy và hoàn tiền (CANCEL)', CHANGE_PRODUCT: 'đổi sản phẩm (CHANGE_PRODUCT)' }

// Bot hỗ trợ khách. Bot chỉ đọc đơn, không đổi được trạng thái; mọi quyết định vẫn do người bán ghi trên web.
export function createSupport({ db, orders, telegram, config }) {
  const key = randomBytes(32) // đổi mỗi lần khởi động, cùng lúc CSDL được tạo lại
  const sign = (text) => createHmac('sha256', key).update(text).digest('hex').slice(0, 32)
  const now = () => Math.floor(Date.now() / 1000)
  const chats = new Map() // chat id -> { customerId, lang, minute, count }
  const human = config.telegramUrl ? '@' + config.telegramUrl.split('/').at(-1) : null
  const facts = { minutes: config.paymentWindowSec / 60, required: config.requiredConfirmations, human }

  // Khách bấm nút trên web khi đã đăng nhập, nên liên kết có chữ ký chứng minh đó là chủ đơn.
  function linkFor(customerId, orderId = 0) {
    const bot = telegram.url()
    if (!bot) return config.telegramUrl
    const payload = `${customerId}_${orderId}_${(now() + LINK_MAX_AGE).toString(36)}`
    return `${bot}?start=${payload}_${sign(payload)}`
  }
  function readLink(text) {
    const parts = text.split('_')
    if (parts.length !== 4) return null
    const expected = Buffer.from(sign(parts.slice(0, 3).join('_')))
    const actual = Buffer.from(parts[3])
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected) || parseInt(parts[2], 36) < now()) return null
    return { customerId: Number(parts[0]), orderId: Number(parts[1]) }
  }

  const go = (text, data) => ({ text, callback_data: data })
  const web = (text, path) => (config.siteUrl ? [[{ text, url: config.siteUrl + path }]] : [])
  const person = (t, orderId) => (config.telegramUrl
    ? [[{ text: t.person, url: `${config.telegramUrl}?text=${encodeURIComponent(orderId ? t.draft(orderId) : t.draftPlain)}` }]] : [])
  const pairs = (list) => list.reduce((rows, b, i) => (i % 2 ? rows.at(-1).push(b) : rows.push([b]), rows), [])
  const topicButtons = (lang) => pairs(Object.entries(TOPICS).map(([id, v]) => go(v[lang][0], `t:${id}`)))

  function menu(lang, text) {
    const t = TEXT[lang]
    return { text: text ?? t.welcome, rows: [[go(t.mine, 'orders')], ...topicButtons(lang), [go(t.other, `lang:${lang === 'en' ? 'vi' : 'en'}`)]] }
  }
  function topic(lang, id) {
    const t = TEXT[lang]
    const rows = id === 'safety' ? [] : [[go(t.mine, 'orders')], [go(t.still, `help:${id}`)]]
    return { text: TOPICS[id][lang][1](facts), rows: [...rows, [go(t.menu, 'menu')]] }
  }
  function escalate(lang, orderId) {
    const t = TEXT[lang]
    return { text: t.escalate(human), rows: [...person(t, orderId), [go(t.menu, 'menu')]] }
  }

  const owned = (chat, id) => {
    const order = orders.getOrder(id)
    return order && order.customer_id === chat.customerId ? order : null
  }
  function orderScreen(chat, id) {
    const t = TEXT[chat.lang]
    const order = owned(chat, id)
    if (!order) return { text: t.notYours, rows: [[go(t.menu, 'menu')]] }
    const txs = orders.liveTxs(id)
    const o = {
      ...order, required: config.requiredConfirmations, left: Math.ceil((order.expires_at - now()) / 60),
      confirmations: txs.length ? Math.min(config.requiredConfirmations, ...txs.map((x) => x.confirmations)) : 0,
    }
    const cases = orders.casesOf(id).map((c) => c.status)
    const lines = [`<b>#${id}</b> · ${eth(order.amount_eth_wei)}`, t.status[order.status](o)]
    const rows = []
    if (cases.some((c) => ['AWAITING_REFUND_ADDRESS', 'AWAITING_BUYER_CONFIRMATION'].includes(c))) lines.push(t.address)
    if (cases.includes('REFUND_IN_PROGRESS')) lines.push(t.sending)
    if (cases.includes('AWAITING_MERCHANT_VERIFICATION')) lines.push(t.verifying)
    if (cases.includes('AWAITING_CONTACT')) {
      rows.push([go(t.keep, `late:${id}:KEEP_ORDER`)], [go(t.cancel, `late:${id}:CANCEL`)], [go(t.change, `late:${id}:CHANGE_PRODUCT`)])
    }
    rows.push(...web(t.site, `/orders/${id}`))
    // Chỉ ba tình huống này cần người thật ngay; còn lại khách bấm "chưa giải quyết được" trước.
    if (cases.some((c) => ['AWAITING_CONTACT', 'AWAITING_MERCHANT_VERIFICATION', 'NEEDS_REVIEW'].includes(c)) || order.status === 'NEEDS_REVIEW') rows.push(...person(t, id))
    else rows.push([go(t.still, `help:order:${id}`)])
    return { text: lines.join('\n\n'), rows: [...rows, [go(t.menu, 'menu')]] }
  }
  function orderList(chat) {
    const t = TEXT[chat.lang]
    const back = [go(t.menu, 'menu')]
    if (!chat.customerId) return { text: t.unlinked, rows: [...web(t.ordersSite, '/orders'), back] }
    const list = db.all('SELECT order_id FROM orders WHERE customer_id = ? ORDER BY order_id DESC LIMIT 8', chat.customerId)
    if (!list.length) return { text: t.none, rows: [back] }
    if (list.length === 1) return orderScreen(chat, list[0].order_id)
    return { text: t.pick, rows: [...pairs(list.map((o) => go(`#${o.order_id}`, `o:${o.order_id}`))), back] }
  }
  function lateChoice(chat, id, choice) {
    const t = TEXT[chat.lang]
    const waiting = owned(chat, id) && CHOICE_FOR_SHOP[choice] && orders.casesOf(id).some((c) => c.status === 'AWAITING_CONTACT')
    if (!waiting) return { text: t.changed, rows: [[go(t.menu, 'menu')]] }
    const sent = telegram.send(`💬 Khách của đơn #${id} (trả muộn) muốn ${CHOICE_FOR_SHOP[choice]}.\nBạn ghi lựa chọn này ở trang người bán, mục Exception cases.`)
    return { text: sent ? t.noted(id) : t.notedFail, rows: [...(sent ? web(t.site, `/orders/${id}`) : person(t, id)), [go(t.menu, 'menu')]] }
  }

  function onText(chat, text) {
    const t = TEXT[chat.lang]
    const [, command, argument] = text.match(/^\/([a-z]+)(?:@\w+)?(?:\s+(\S+))?/i) ?? []
    if (command === 'start' && argument) {
      const link = readLink(argument)
      if (!link) return { text: t.expired, rows: [...web(t.ordersSite, '/orders'), [go(t.menu, 'menu')]] }
      chat.customerId = link.customerId
      return link.orderId ? orderScreen(chat, link.orderId) : menu(chat.lang)
    }
    if (command === 'start') return menu(chat.lang)
    if (command === 'orders') return orderList(chat)
    if (command === 'human') return { text: t.human, rows: [...topicButtons(chat.lang), [go(t.still, 'help')], [go(t.menu, 'menu')]] }
    if (command === 'language') { chat.lang = chat.lang === 'en' ? 'vi' : 'en'; return menu(chat.lang) }
    if (command && Object.hasOwn(TOPICS, command)) return topic(chat.lang, command)
    const number = text.match(/^\s*#?(\d{4,9})\s*$/)?.[1]
    if (number) return chat.customerId ? orderScreen(chat, Number(number)) : orderList(chat)
    return menu(chat.lang, t.unknown)
  }
  function onButton(chat, data) {
    const [kind, a, b] = data.split(':')
    if (kind === 'orders') return orderList(chat)
    if (kind === 'o') return orderScreen(chat, Number(a))
    if (kind === 't' && Object.hasOwn(TOPICS, a)) return topic(chat.lang, a)
    if (kind === 'help') return escalate(chat.lang, a === 'order' && owned(chat, Number(b)) ? Number(b) : null)
    if (kind === 'late') return lateChoice(chat, Number(a), b)
    if (kind === 'lang' && Object.hasOwn(TEXT, a)) chat.lang = a
    return menu(chat.lang)
  }

  async function onUpdate({ message, callback_query: press }) {
    const target = press?.message ?? message
    if (target?.chat.type !== 'private') return
    const id = target.chat.id
    const chat = chats.get(id) ?? { lang: (press ?? message).from?.language_code?.startsWith('vi') ? 'vi' : 'en' }
    if (chats.size >= 5000 && !chats.has(id)) chats.delete(chats.keys().next().value)
    chats.set(id, chat)
    const minute = Math.floor(Date.now() / 60_000)
    if (chat.minute !== minute) Object.assign(chat, { minute, count: 0 })
    if (++chat.count > PER_MINUTE) return

    const screen = press ? onButton(chat, press.data ?? '') : onText(chat, message.text ?? '')
    // Chủ shop đang cài đặt, chưa điền TELEGRAM_CHAT_ID: cho họ biết số cần điền.
    if (!telegram.hasOwner) screen.text += `\n\nChat id: <code>${id}</code>`
    const body = { chat_id: id, text: screen.text, parse_mode: 'HTML', reply_markup: { inline_keyboard: screen.rows } }
    if (!press) return telegram.call('sendMessage', body)
    await telegram.call('answerCallbackQuery', { callback_query_id: press.id }).catch(() => {}) // hết hạn khi máy chủ vừa thức dậy
    await telegram.call('editMessageText', { ...body, message_id: target.message_id }).catch((error) => {
      if (!/not modified/.test(error.message)) throw error
    })
  }

  return { linkFor, onUpdate, url: () => telegram.url() ?? config.telegramUrl }
}
