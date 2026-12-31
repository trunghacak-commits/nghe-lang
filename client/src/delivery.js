import { plain } from './catalog.js'

// Giao hàng chỉ có ở đơn COMPLETED và tách khỏi 12 trạng thái thanh toán (server/orders.js, setDelivery).
export const DELIVERY = { PACKING: 'Packing', SHIPPED: 'On its way', DELIVERED: 'Delivered' }
const DAY = 86_400
export const DAMAGE_DAYS = 7

// Chỉ xem phần cuối của địa chỉ, vì "đường Hà Nội, Huế" không phải ở Hà Nội. Không chắc thì tính là tỉnh khác.
export function isHanoi(address) {
  const parts = plain(address).replace(/[.\s]+/g, ' ').split(',').map((s) => s.trim())
    .filter((s) => s && !/^(viet ?nam|vn|\d+)$/.test(s))
  return /(^| )ha ?noi( \d+)?$/.test((parts.at(-1) ?? '').replace(/ viet ?nam$/, ''))
}
// Hạn muộn nhất đã hứa với khách: 2 ngày ở Hà Nội, 5 ngày ở tỉnh khác, tính từ lúc trả tiền xong.
export const expectedBy = (order) => order.completed_at + (isHanoi(order.ship_address) ? 2 : 5) * DAY
export const reportBy = (order) => order.delivered_at + DAMAGE_DAYS * DAY

// Máy chủ giữ địa chỉ thành một dòng. Biểu mẫu tách ba ô để tỉnh, thành luôn đứng cuối và tính đúng ngày giao.
export const joinAddress = ({ street, ward, city }) => [street, ward, city].map((s) => s.trim().replace(/[\s,]+$/, '')).join(', ')
export function splitAddress(address) {
  const parts = address.split(',').map((s) => s.trim()).filter(Boolean)
  if (parts.length < 3) return { street: address, ward: '', city: '' }
  return { street: parts.slice(0, -2).join(', '), ward: parts.at(-2), city: parts.at(-1) }
}
