import { toHtml, toText } from './emails.js'

const MAX_ATTEMPTS = 5

// Gửi email thật bằng Gmail của shop, qua một Google Apps Script (docs/gmail.gs). Render gói miễn phí
// chặn cổng SMTP nên phải đi bằng HTTPS. Địa chỉ của script chính là chìa khóa, chỉ để ở biến môi trường.
// Chưa cấu hình thì thư nằm ở trạng thái QUEUED và chỉ hiện trên trang Emails.
export function createMailer({ db, supportUrl, config }) {
  const { mailUrl, siteUrl, mailRetryMs = 60_000, fetchImpl = fetch } = config
  const stop = new AbortController()
  let working = null
  let timer = null

  async function call(options) {
    const response = await fetchImpl(mailUrl, { ...options, signal: AbortSignal.any([stop.signal, AbortSignal.timeout(30_000)]) })
      .catch((error) => { throw new Error(`${error.message} (${error.cause?.code ?? error.name})`) })
    const text = await response.text()
    let result
    try { result = JSON.parse(text) } catch { throw new Error(`Apps Script trả về HTTP ${response.status}, không phải JSON. Kiểm tra mục Who has access là Anyone.`) }
    if (!result.ok) throw new Error(result.error || 'Apps Script báo lỗi')
    return result
  }

  const send = (to, { subject, body, link }) => {
    const extra = { link, supportUrl: supportUrl() }
    return call({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ to, subject, text: toText(body, extra), html: toHtml(subject, body, extra) }),
    })
  }

  async function drain() {
    const waiting = db.all("SELECT n.*, c.email FROM email_notifications n JOIN orders o USING (order_id) JOIN customers c USING (customer_id) WHERE n.status <> 'SENT' AND n.attempt_count < ? ORDER BY notification_id", MAX_ATTEMPTS)
    for (const n of waiting) {
      if (stop.signal.aborted) return
      const mail = { subject: n.subject, body: JSON.parse(n.body) }
      const link = siteUrl && { label: `Open order #${n.order_id}`, url: `${siteUrl}/orders/${n.order_id}` }
      const error = await send(n.email, { ...mail, link }).then(() => null, (e) => e)
      if (stop.signal.aborted) return
      db.run('UPDATE email_notifications SET status = ?, attempt_count = attempt_count + 1, sent_at = ? WHERE notification_id = ?',
        error ? 'FAILED' : 'SENT', error ? null : Math.floor(Date.now() / 1000), n.notification_id)
      if (error) console.warn(`Không gửi được email ${n.email_type}:`, error.message)
    }
  }
  let again = false
  function kick() {
    if (!mailUrl || stop.signal.aborted) return
    again = true
    // Chờ giao dịch CSDL đang mở kết thúc rồi mới đọc thư chờ gửi.
    working ??= new Promise((resolve) => setImmediate(resolve))
      .then(async () => { while (again) { again = false; await drain() } })
      .catch((error) => console.warn('Hàng đợi email lỗi:', error.message))
      .finally(() => (working = null))
  }

  return {
    enabled: Boolean(mailUrl),
    send,
    kick,
    start() {
      if (!mailUrl) return
      timer = setInterval(kick, mailRetryMs)
      call({}).then(
        (r) => console.log(`Email sẵn sàng, hôm nay còn gửi được ${r.left} thư`),
        (error) => stop.signal.aborted || console.warn('Chưa nối được dịch vụ email:', error.message),
      )
    },
    async stop() {
      clearInterval(timer)
      stop.abort()
      await working
    },
  }
}
