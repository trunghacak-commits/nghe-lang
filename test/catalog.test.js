import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrange, browse, nextQuantity } from '../client/src/catalog.js'
import { expectedBy, isHanoi, joinAddress, reportBy, splitAddress } from '../client/src/delivery.js'
import { VILLAGES, detailsOf, titleOf } from '../client/src/details.js'
import { CREDITS, SOURCES, STORIES } from '../client/src/stories.js'
import { PRODUCTS } from '../server/products.js'

const shop = PRODUCTS.map((p, i) => ({ product_id: i + 1, name: p.name, description: p.description, image_url: p.image, price_usd_cents: p.cents, available: p.stock }))
const names = (list) => list.map(titleOf)

test('Giỏ hàng: không thêm được món đã hết, không vượt số còn lại', () => {
  assert.equal(nextQuantity(0, 1, 0), 0)
  assert.equal(nextQuantity(1, 2, 1), 1)
  assert.equal(nextQuantity(0, 5, 3), 3)
  assert.equal(nextQuantity(0, 500, 1000), 99)
  // Khách khác vừa mua mất: giỏ có 10, chỉ còn 8. Giảm từng chiếc được, tăng thì không.
  assert.equal(nextQuantity(10, 11, 8), 10)
  assert.equal(nextQuantity(10, 9, 8), 9)
  assert.equal(nextQuantity(1, 0, 8), 0)
})

test('Danh sách: lọc theo làng, giá, còn hàng, tìm không dấu và sắp xếp', () => {
  assert.equal(browse(shop).length, 9)
  assert.deepEqual(names(browse(shop, { villages: ['bat-trang'] })), ['Crackle-glaze vase', 'Blue-and-white vase'])
  assert.deepEqual(names(browse(shop, { villages: ['bat-trang'], prices: ['over-150'] })), ['Blue-and-white vase'])
  assert.equal(browse(shop, { prices: ['under-50', '50-150', 'over-150'] }).length, 9)
  assert.ok(!names(browse(shop, { inStock: true })).includes('Bronze incense burner'))
  assert.deepEqual(names(browse(shop, { q: ' phu vinh ' })), ['Rattan basket'])
  const cents = browse(shop, { sort: 'low' }).map((p) => p.price_usd_cents)
  assert.deepEqual(cents, [...cents].sort((a, b) => a - b))
})

test('Danh sách: món Merchant tự thêm không có làng vẫn hiện, và lưới không hở ô giữa chừng', () => {
  const added = { product_id: 99, name: 'Bamboo lamp', description: 'New', image_url: '/api/products/99/image?v=1', price_usd_cents: 6000, available: 2 }
  const list = browse([...shop, added])
  assert.equal(list.at(-1), added)
  assert.equal(titleOf(added), 'Bamboo lamp')
  assert.deepEqual(browse([...shop, added], { villages: ['other'] }), [added])
  let column = 0
  for (const { wide } of arrange(list)) { column += wide ? 2 : 1; assert.ok(column <= 3); column %= 3 }
  // Mọi món có sẵn đều thuộc một làng có nền riêng.
  for (const p of shop) assert.ok(VILLAGES.includes(detailsOf(p).village))
})

test('Kích thước: cả chín món đều có số đo và cân nặng', () => {
  for (const p of shop) assert.match(detailsOf(p).size, /^\d+ cm .*\d cm .*\d (kg|g)\b/, p.name)
})

test('Our story: mỗi làng một truyện, có nguồn, có món đang bán đúng của làng đó', () => {
  assert.deepEqual(STORIES.map((s) => s.id).sort(), VILLAGES.map((v) => v.id).sort())
  assert.deepEqual(SOURCES.map(([name]) => name).sort(), VILLAGES.map((v) => v.name).sort())
  for (const s of STORIES) {
    const product = shop.find((p) => p.image_url === `/products/${s.piece}.webp`)
    assert.equal(detailsOf(product).village.id, s.id)
    assert.ok(s.tale.length >= 2 && s.record)
    assert.ok(Math.hypot(s.dot[0] - 450, s.dot[1] - 450) < 340, `${s.id} nằm ngoài lòng đĩa bản đồ`)
  }
  // Giấy phép CC BY bắt buộc ghi tên tác giả.
  for (const [what, who, license] of CREDITS) assert.ok(who && license, what)
})

test('Ngày giao dự kiến: 2 ngày ở Hà Nội, 5 ngày ở tỉnh khác hoặc khi không chắc', () => {
  for (const yes of ['12 Hàng Gai, Hoàn Kiếm, Hà Nội', '1 Test Street, Hoai Duc, Hanoi', '5 Phố Huế, Ha Noi, Vietnam', '5 Phố Huế, TP. Hà Nội, 100000, Việt Nam', '9 Cầu Giấy Hà Nội']) assert.equal(isHanoi(yes), true, yes)
  for (const no of ['20 Hà Nội, Phú Hội, Huế', '1 Lê Lợi, Quận 1, TP. Hồ Chí Minh', '3 Trần Phú, Đà Nẵng', '']) assert.equal(isHanoi(no), false, no)
  assert.equal(expectedBy({ completed_at: 1000, ship_address: '12 Hàng Gai, Hà Nội' }), 1000 + 2 * 86_400)
  assert.equal(expectedBy({ completed_at: 1000, ship_address: '20 Hà Nội, Huế' }), 1000 + 5 * 86_400)
  assert.equal(reportBy({ delivered_at: 1000 }), 1000 + 7 * 86_400)
})

test('Địa chỉ giao hàng: ghép ba ô thành một dòng rồi tách lại không mất chữ', () => {
  const parts = { street: 'Số 5, ngõ 12, đường Cầu Giấy', ward: 'Dịch Vọng', city: 'Hà Nội' }
  const line = joinAddress({ ...parts, ward: ' Dịch Vọng, ' })
  assert.equal(line, 'Số 5, ngõ 12, đường Cầu Giấy, Dịch Vọng, Hà Nội')
  assert.deepEqual(splitAddress(line), parts)
  assert.equal(isHanoi(line), true)
  // Địa chỉ cũ ít hơn ba phần thì để nguyên ở ô đầu, khách tự điền tiếp.
  assert.deepEqual(splitAddress('12 Hàng Gai Hà Nội'), { street: '12 Hàng Gai Hà Nội', ward: '', city: '' })
})
