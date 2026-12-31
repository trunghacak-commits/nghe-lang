import { formatEther } from 'ethers'

export const usd = (cents) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
// Giá niêm yết ở trang mua hàng: "$89" thay cho "$89.00".
export const price = (cents) => usd(cents).replace(/\.00$/, '')
// Đủ 18 chữ số thập phân, không làm tròn.
export const ethFull = (wei) => {
  const [whole, frac = ''] = formatEther(wei).split('.')
  return `${whole}.${frac.padEnd(18, '0')}`
}
// Ô tổng quan: cắt xuống 6 chữ số, không làm tròn lên.
export const eth6 = (wei) => ethFull(wei).slice(0, -12)
export const short = (hash) => `${hash.slice(0, 6)}…${hash.slice(-4)}`
export const caseId = (id) => `C-${String(id).padStart(4, '0')}`
export const block = (n) => `#${Number(n).toLocaleString('en-US')}`
export const hms = (sec) => new Date(sec * 1000).toLocaleTimeString('en-GB')
export const dayTime = (sec) => new Date(sec * 1000).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '')
export const longDay = (sec) => new Date(sec * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
export const mmss = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
export const zone = () => {
  const h = -new Date().getTimezoneOffset() / 60
  return `UTC${h < 0 ? '−' : '+'}${Math.abs(h)}`
}

// 12 trạng thái đơn, Bảng 7.12. Khách thấy tên dễ hiểu, người bán thấy mã gốc.
export const ORDER_STATUS = {
  PENDING_PAYMENT: 'Waiting for payment',
  RECEIVED: 'Payment detected',
  CONFIRMING: 'Confirming',
  OVERPAID: 'Overpaid – excess refund',
  UNDERPAID: 'Underpaid – full refund',
  EXPIRED: 'Expired',
  LATE_REVIEW: 'Late payment – review',
  LATE_CONFIRMING: 'Late – accepted, confirming',
  LATE_REFUND: 'Late – full refund',
  NEEDS_REVIEW: 'Needs review',
  COMPLETED: 'Completed',
  REFUNDED: 'Refunded',
}
// 9 trạng thái khoản: 8 mã ở Bảng 7.14 và CLOSED
export const CASE_STATUS = {
  AWAITING_CONTACT: 'Awaiting contact',
  AWAITING_REFUND_ADDRESS: 'Awaiting your address',
  AWAITING_BUYER_CONFIRMATION: 'Awaiting your address',
  AWAITING_MERCHANT_VERIFICATION: 'Awaiting Merchant verification',
  REFUND_IN_PROGRESS: 'Refund in progress',
  REFUNDED: 'Refunded',
  NEEDS_REVIEW: 'Case: needs review',
  LATE_ACCEPTED: 'Late payment accepted',
  CLOSED: 'Closed',
}
export const CASE_NAME = {
  UNDERPAID: 'underpayment', OVERPAID_EXCESS: 'overpayment', LATE_PAYMENT: 'late payment',
  BALANCE_MISMATCH: 'balance mismatch', EXTRA_PAYMENT: 'extra payment',
}
export const SOURCE = {
  METAMASK_SELF_CUSTODY: ['MetaMask or my own wallet', 'If you need a refund, we suggest the address you paid from. You confirm it first.', 'MetaMask / own wallet'],
  EXCHANGE: ['An exchange', 'The sending address belongs to the exchange, so you give us your own address for any refund.', 'an exchange'],
  OTHER: ['Another wallet, or not sure', 'You enter a refund address only if one is needed. We check it by hand.', 'another source'],
}
export const LATE_CHOICE = {
  KEEP_ORDER: 'KEEP_ORDER – buy at the locked rate',
  CANCEL: 'CANCEL – full refund',
  CHANGE_PRODUCT: 'CHANGE_PRODUCT – full refund, then a new order',
}
export const BUYER_TURN = ['AWAITING_CONTACT', 'AWAITING_REFUND_ADDRESS', 'AWAITING_BUYER_CONFIRMATION']

export const windowMinutes = (order) => Math.round((order.expires_at - order.created_at) / 60)

export const telegramName = (url) => '@' + url.split('/').at(-1)
