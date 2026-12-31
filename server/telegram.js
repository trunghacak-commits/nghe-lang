import { createHash } from 'node:crypto'
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net'
import { formatEther } from 'ethers'

// Node mặc định bỏ cuộc sau 250 ms cho mỗi địa chỉ IP. Từ Render Singapore tới Telegram ở châu Âu
// thường lâu hơn thế, nên kết nối lúc được lúc không.
setDefaultAutoSelectFamilyAttemptTimeout(3000)

const CASES = {
  UNDERPAID: 'trả thiếu, cần hoàn toàn bộ',
  OVERPAID_EXCESS: 'trả dư, cần hoàn phần dư',
  LATE_PAYMENT: 'trả muộn, cần hỏi khách muốn xử lý thế nào',
  EXTRA_PAYMENT: 'có thêm tiền gửi đến sau, cần hoàn',
  BALANCE_MISMATCH: 'có tiền đến qua hợp đồng, cần kiểm tra bằng tay',
}
export const paidText = (order) =>
  `✅ Đơn #${order.order_id} đã thanh toán xong\n${formatEther(order.amount_eth_wei)} ETH ($${(order.total_usd_cents / 100).toFixed(2)})`
export const lostText = (order) =>
  `⚠️ Đơn #${order.order_id}: mạng thay block (reorg) làm mất giao dịch của khách, đơn chuyển sang cần đối soát. Đừng giao hàng.`
export const caseText = (order, type, wei) =>
  `⚠️ Đơn #${order.order_id}: ${CASES[type]}\nSố tiền: ${formatEther(wei)} ETH\nXem ở trang người bán, mục Exception cases.`

// Đường nối với Telegram: gửi tin cho chủ shop và chuyển tin của khách cho phần hỗ trợ (support.js).
// Không có token thì không làm gì. Lỗi Telegram không ảnh hưởng tới đơn hàng.
export function createTelegram({ telegramBotToken: token, telegramChatId: chatId, siteUrl, telegramGapMs = 1100, fetchImpl = fetch }) {
  const stop = new AbortController()
  const queue = []
  let sending = null
  let handler = null
  let username = null
  const secret = createHash('sha256').update(`webhook:${token}`).digest('hex')

  async function call(method, body = {}, timeoutMs = 10_000) {
    const response = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([stop.signal, AbortSignal.timeout(timeoutMs)]),
    }).catch((error) => { throw new Error(`${method}: ${error.message} (${error.cause?.code ?? error.name})`) })
    const result = await response.json()
    if (!result.ok) throw new Error(`${method}: ${result.error_code} ${result.description}`)
    return result.result
  }
  const pause = (ms) => new Promise((resolve) => {
    const timer = setTimeout(done, ms)
    function done() { clearTimeout(timer); stop.signal.removeEventListener('abort', done); resolve() }
    stop.signal.addEventListener('abort', done)
  })

  async function drain() {
    while (queue.length && !stop.signal.aborted) {
      await call('sendMessage', { chat_id: chatId, text: queue.shift() })
        .catch((error) => stop.signal.aborted || console.warn('Không gửi được tin Telegram:', error.message))
      await pause(telegramGapMs) // Telegram giới hạn khoảng 1 tin mỗi giây cho một cuộc trò chuyện
    }
  }

  const handle = (update) => Promise.resolve(handler?.(update)).catch((error) => stop.signal.aborted || console.warn('Bot hỗ trợ lỗi:', error.message))

  // Chạy trên máy cá nhân, Telegram không gọi vào được nên phải tự hỏi.
  async function poll() {
    let offset = 0
    while (!stop.signal.aborted) {
      try {
        for (const update of await call('getUpdates', { offset, timeout: 10, allowed_updates: ['message', 'callback_query'] }, 20_000)) {
          offset = update.update_id + 1
          await handle(update)
        }
      } catch (error) {
        if (stop.signal.aborted) return
        console.warn('Bot Telegram lỗi:', error.message)
        await pause(10_000)
      }
    }
  }

  async function connect(commands) {
    for (let wait = 5000; !stop.signal.aborted; wait = Math.min(wait * 2, 300_000)) {
      try {
        username = (await call('getMe')).username
        for (const [language_code, list] of Object.entries(commands)) {
          await call('setMyCommands', { language_code, commands: list.map(([command, description]) => ({ command, description })) })
        }
        if (siteUrl) {
          // Webhook đánh thức được máy chủ Render đang ngủ, hỏi định kỳ thì không.
          await call('setWebhook', { url: `${siteUrl}/telegram/webhook`, secret_token: secret, allowed_updates: ['message', 'callback_query'] })
        } else {
          await call('deleteWebhook')
          poll()
        }
        console.log(`Bot Telegram @${username} sẵn sàng (${siteUrl ? 'webhook' : 'hỏi định kỳ'}), ${chatId ? 'có' : 'chưa có'} chat id của chủ shop`)
        return
      } catch (error) {
        if (stop.signal.aborted) return
        console.warn('Chưa nối được bot Telegram:', error.message)
        await pause(wait)
      }
    }
  }

  return {
    call,
    secret,
    handle,
    hasOwner: Boolean(chatId),
    url: () => (username ? `https://t.me/${username}` : null),
    start(onUpdate, commands) {
      if (!token) return
      handler = onUpdate
      connect(commands)
    },
    send(text) {
      // Trang mở cho mọi người, nên bỏ bớt khi có quá nhiều tin chờ gửi.
      if (!token || !chatId || queue.length >= 20) return false
      queue.push(text)
      sending ??= drain().finally(() => (sending = null))
      return true
    },
    async stop() {
      stop.abort()
      await sending
    },
  }
}
