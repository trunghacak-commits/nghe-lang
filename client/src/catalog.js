import { detailsOf, rankOf } from './details.js'

// Phần tính toán của trang mua hàng, không đụng tới React để chạy được trong npm test.

// Gõ "bat trang" vẫn tìm ra "Bát Tràng".
export const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase()

export const PRICES = [
  ['under-50', 'Under $50', (cents) => cents < 5000],
  ['50-150', '$50 to $150', (cents) => cents >= 5000 && cents <= 15000],
  ['over-150', 'Over $150', (cents) => cents > 15000],
]
export const SORTS = [['', 'Featured'], ['low', 'Price, low to high'], ['high', 'Price, high to low']]
export const OTHER = 'other' // món không ghi làng
export const villageId = (product) => detailsOf(product)?.village.id ?? OTHER

export function browse(products, { q = '', villages = [], prices = [], inStock = false, sort = '' } = {}) {
  const words = plain(q.trim())
  const bands = PRICES.filter(([id]) => prices.includes(id))
  const found = products.filter((p) =>
    plain(`${p.name} ${p.description} ${detailsOf(p)?.village.name ?? ''} ${detailsOf(p)?.village.craft ?? ''}`).includes(words)
    && (!villages.length || villages.includes(villageId(p)))
    && (!bands.length || bands.some(([, , fits]) => fits(p.price_usd_cents)))
    && (!inStock || p.available > 0))
  const by = { low: (a, b) => a.price_usd_cents - b.price_usd_cents, high: (a, b) => b.price_usd_cents - a.price_usd_cents }[sort]
  return found.sort(by ?? ((a, b) => rankOf(a) - rankOf(b)))
}

// Lưới ba cột, xen ô rộng và ô hẹp. Món có ảnh ngang được ô rộng khi hàng còn đủ hai cột.
export function arrange(products) {
  let left = 3
  return products.map((product) => {
    const wide = left >= 2 && Boolean(detailsOf(product)?.wide)
    left -= wide ? 2 : 1
    if (left === 0) left = 3
    return { product, wide }
  })
}

// Mọi nút thêm hàng đều đi qua đây: không bao giờ tăng quá số còn lại.
// Vẫn cho giảm từng chiếc khi giỏ đang nhiều hơn số còn, vì khách khác vừa mua mất.
export const nextQuantity = (current, wanted, available) =>
  wanted > current ? Math.min(99, wanted, Math.max(current, available)) : Math.max(0, wanted)

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
export const words = (n) => WORDS[n] ?? String(n)
export const capital = (s) => s[0].toUpperCase() + s.slice(1)
