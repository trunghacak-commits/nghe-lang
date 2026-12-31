import { formatEther } from 'ethers'

const eth = (wei) => `${formatEther(wei)} ETH`
const time = (sec) => `${new Date(sec * 1000).toLocaleString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh' })} (UTC+7)`

const SAFETY = 'We never ask for your seed phrase, private key, password or OTP.'
const GAS = 'The network fee is deducted from the refund.'

// Nội dung dựng một lần lúc xếp thư vào hàng đợi rồi lưu lại, để thư cũ không đổi theo dữ liệu mới.
export function renderEmail(type, order, kase) {
  const id = `#${order.order_id}`
  const amount = kase ? eth(kase.amount_wei) : ''
  const next = `Open order ${id} on the Shop site to confirm your refund address.`
  const minutes = Math.round((order.expires_at - order.created_at) / 60)
  switch (type) {
    case 'LATE_PAYMENT_NOTICE':
      return {
        subject: `Order ${id}: your payment arrived after the ${minutes}-minute deadline`,
        body: [`We received ${amount} for order ${id}, but the transaction reached a block after the deadline ${time(order.expires_at)}.`,
          'Contact us on the official Telegram channel and tell us whether to keep the order, cancel it or change the product. Until then the money is held for review.', SAFETY],
      }
    case 'UNDERPAID_NOTICE':
      return {
        subject: `Order ${id}: the amount received is too low`,
        body: [`The order needs ${eth(order.amount_eth_wei)} and we received ${amount}. The full amount will be refunded. Do not send a top-up.`, next, GAS, SAFETY],
      }
    case 'OVERPAID_NOTICE':
      return {
        subject: `Order ${id}: you paid ${amount} more than needed`,
        body: [`Your order goes ahead as usual. The excess of ${amount} will be refunded.`, next, GAS, SAFETY],
      }
    case 'EXTRA_PAYMENT_NOTICE':
      return {
        subject: `Order ${id}: we received an extra payment of ${amount}`,
        body: [`We received ${amount} for order ${id}, which was not waiting for this payment. It does not change the order. The extra ${amount} will be refunded.`, next, GAS, SAFETY],
      }
    case 'BALANCE_MISMATCH_NOTICE':
      return {
        subject: `Order ${id}: we are checking a payment of ${amount}`,
        body: [`The address of order ${id} received ${amount}, but not as a direct payment. This happens when an exchange or a contract sends the ETH. The Merchant is checking it.`, next, GAS, SAFETY],
      }
    case 'REMINDER':
      return {
        subject: `Order ${id} is waiting for you`,
        body: [`We are holding ${amount} from order ${id} and need your answer to continue.`,
          kase?.refund_address_status === 'REJECTED' && 'The shop could not accept the refund address you entered. Check it and enter it again.',
          kase?.status === 'AWAITING_CONTACT' ? 'Contact us on the official Telegram channel.' : next, SAFETY].filter(Boolean),
      }
    case 'REFUND_COMPLETED':
      return {
        subject: `Order ${id}: refund sent`,
        body: [`We sent ${eth(kase.refund_received_wei)} to ${kase.refund_address}. Network fee deducted: ${eth(kase.refund_gas_fee_wei)}.`,
          `Refund transaction: ${kase.refund_tx_hash}`],
      }
    case 'REFUND_NOT_POSSIBLE':
      return {
        subject: `Order ${id}: the refund is smaller than the network fee`,
        body: [`The amount of ${amount} is not larger than the network fee, so it cannot be sent on the chain. We will contact you to settle it another way.`, SAFETY],
      }
  }
}

export const codeEmail = (code, purpose) => ({
  subject: `${code} is your Nghề Làng verification code`,
  body: [`Enter ${code} on the Nghề Làng site to ${purpose === 'register' ? 'finish creating your account' : 'set a new password'}. It works for 10 minutes.`,
    'Our staff never ask for this code. If you did not request it, ignore this email.'],
})

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

export const toText = (body, { link, supportUrl }) =>
  [...body, link && `${link.label}: ${link.url}`, supportUrl && `Support: ${supportUrl}`, 'Nghề Làng'].filter(Boolean).join('\n\n')

export const toHtml = (subject, body, { link, supportUrl }) => `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#efe6d8;font-family:Arial,sans-serif;color:#241812">
<div style="max-width:560px;margin:0 auto;background:#fffaf2;border-radius:12px;overflow:hidden">
<div style="background:#241812;color:#e3bd6b;padding:18px 24px;font-size:18px;font-weight:bold">Nghề Làng</div>
<div style="padding:24px;font-size:15px;line-height:1.55;word-break:break-word"><h1 style="margin:0 0 16px;font-size:20px;line-height:1.3">${escape(subject)}</h1>
${body.map((line) => `<p style="margin:0 0 14px">${escape(line)}</p>`).join('\n')}
${link ? `<p style="margin:20px 0"><a href="${escape(link.url)}" style="background:#8a3b1e;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${escape(link.label)}</a></p>` : ''}
${supportUrl ? `<p style="margin:20px 0 0;font-size:13px;color:#6d5b4a">Need help? Message our <a href="${escape(supportUrl)}" style="color:#8a3b1e">support on Telegram</a>.</p>` : ''}</div></div></body></html>`
