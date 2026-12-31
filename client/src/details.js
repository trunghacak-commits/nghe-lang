// Phần giới thiệu làng nghề và món hàng. Đây là chữ và ảnh tĩnh của giao diện, không nằm trong bảng products:
// tên, giá, mô tả ngắn và ảnh chính vẫn chỉ có một nguồn là CSDL. Khóa của DETAILS là tên tệp ảnh chính.

// Thứ tự này là thứ tự hiện ở trang chủ. Nền của mỗi làng: /photos/nen-<id>.webp, đã làm mờ và chỉnh tối sẵn.
export const VILLAGES = [
  { id: 'bat-trang', name: 'Bát Tràng', craft: 'Ceramics', place: 'south-east of central Hanoi, on the Red River', photo: '/photos/battrang.webp', focus: '50% 38%', alt: 'Shelves of unfired pots in a workshop', line: 'Unfired pots wait on every shelf until the kiln is full.' },
  { id: 'van-phuc', name: 'Vạn Phúc', craft: 'Silk', place: 'in the south-west of Hanoi', photo: '/photos/weaver.webp', focus: '50% 38%', alt: 'A weaver setting threads on a loom', line: 'Hundreds of threads are set by hand before the loom moves.' },
  { id: 'ha-thai', name: 'Hạ Thái', craft: 'Lacquer', place: 'in the south of Hanoi', photo: '/photos/goldbowl.webp', focus: '78% 50%', alt: 'Gold-painted lacquer bowls', line: 'Thin coats, each one dried and rubbed smooth before the next.' },
  { id: 'ngu-xa', name: 'Ngũ Xã', craft: 'Bronze', place: 'beside Trúc Bạch Lake in central Hanoi', photo: '/photos/bronze.webp', focus: '8% 50%', alt: 'Molten bronze being poured', line: 'Molten bronze goes into a clay mould in a single pour.' },
  { id: 'chuyen-my', name: 'Chuyên Mỹ', craft: 'Mother-of-pearl', place: 'in the south of Hanoi', photo: '/photos/pearl.webp', focus: '46% 50%', alt: 'Slivers of shell being set into carved wood', line: 'Each sliver of shell is cut to shape and set into the wood.' },
  { id: 'quat-dong', name: 'Quất Động', craft: 'Embroidery', place: 'in the south of Hanoi', photo: '/photos/embhands.webp', focus: '50% 42%', alt: 'Hands embroidering on a round frame', line: 'Close shades of thread, laid side by side, make the colour turn.' },
  { id: 'phu-vinh', name: 'Phú Vinh', craft: 'Rattan', place: 'in the south-west of Hanoi', photo: '/photos/baskethands.webp', focus: '58% 50%', alt: 'Hands weaving split cane', line: 'Split cane is soaked until it bends without breaking.' },
]
export const DEFAULT_VILLAGE = 'bat-trang' // nền chung của cả web

// Thứ tự các món ở đây là thứ tự "Featured".
// focus: phần ảnh giữ lại khi cắt dọc; wide: phần ảnh giữ lại ở ô rộng, không có thì món đó không nằm ô rộng.
// size: số minh họa, ước theo tỉ lệ trong ảnh, chưa ai đo hàng thật (cuối trang web có ghi rõ). Có số đo thì sửa ngay chuỗi này; bỏ trống thì trang không hiện gì.
const DETAILS = {
  'crackle-vase': {
    village: 'bat-trang', material: 'Glazed ceramic', size: '24 cm tall, 12 cm wide, 0.9 kg', focus: '50% 80%',
    story: 'The fine lines are not damage. The glaze shrinks more than the clay as the kiln cools, so it splits into a net of small cracks, and no two vases come out with the same pattern.',
    care: 'Wipe with a soft damp cloth. Avoid sudden changes of temperature.',
    more: [['/photos/crackle-detail.webp', 'Close-up of the crackle'], ['/photos/battrang.webp', 'Shelves of unfired pots in a workshop', '50% 40%']],
  },
  'blue-vase': {
    village: 'bat-trang', material: 'Glazed porcelain', size: '32 cm tall, 17 cm wide, 1.9 kg', focus: '50% 40%',
    story: 'The cobalt blue is painted onto the raw body before glazing. It looks grey at that point and only turns blue in the heat of the kiln.',
    care: 'Wipe with a soft damp cloth. Lift by the body, not by the neck.',
  },
  'lacquer-box': {
    village: 'ha-thai', material: 'Lacquered wood', size: '20 cm long, 20 cm wide, 7 cm tall, 0.6 kg',
    story: 'Lacquer goes on in thin coats. Each coat has to dry and be rubbed smooth before the next one, and the flowers and gold scrolls are painted by hand on the finished black ground.',
    care: 'Dust with a dry soft cloth and wipe up spills straight away. Keep away from direct sun, heat and the dishwasher.',
  },
  'tea-tray': {
    village: 'ha-thai', material: 'Lacquered wood', size: '30 cm across, 2 cm deep, 0.5 kg', wide: '50% 50%',
    story: 'The wooden base is sealed first, then lacquer goes on in thin coats. Each coat dries and is rubbed smooth before the next, which gives the tray its deep, even shine.',
    care: 'Dust with a dry soft cloth and wipe up spills straight away. Keep away from direct sun, heat and the dishwasher.',
  },
  'silk-scarf': {
    village: 'van-phuc', material: 'Mulberry silk', size: '180 cm long, 55 cm wide, 70 g',
    story: 'Silk is spun from the cocoons of silkworms fed on mulberry leaves. It is light, feels cool in summer and still keeps you warm in winter.',
    care: 'Hand wash in cool water with mild soap. Dry in the shade and iron on low.',
    more: [['/photos/weaver.webp', 'A weaver setting threads on a loom', '50% 35%']],
  },
  embroidery: {
    village: 'quat-dong', material: 'Silk thread on silk', size: '30 cm wide, 30 cm tall, 60 g, sold without a frame', focus: '72% 50%',
    story: 'The picture is stitched entirely by hand. Threads in close shades are laid side by side, which gives the petals and leaves their soft change of colour.',
    care: 'Frame behind glass. Keep dry and away from direct sun.',
    more: [['/photos/embhands.webp', 'Hands embroidering on a round frame', '50% 45%']],
  },
  'rattan-basket': {
    village: 'phu-vinh', material: 'Split rattan', size: '45 cm long, 30 cm wide, 28 cm tall, 1.2 kg', focus: '60% 50%', wide: '50% 42%',
    story: 'Rattan canes are split into thin strips and soaked until they bend without breaking. The basket is then woven from the base up and finished with a wrapped rim.',
    care: 'Dust with a soft brush. Keep dry to prevent mould.',
    more: [['/photos/baskethands.webp', 'Hands weaving split cane'], ['/photos/weavers.webp', 'Weavers at work in a courtyard', '20% 50%']],
  },
  'jewellery-box': {
    village: 'chuyen-my', material: 'Wood with mother-of-pearl inlay', size: '24 cm long, 16 cm wide, 9 cm tall, 0.9 kg', wide: '50% 100%',
    story: 'The pattern is drawn first, then the pieces are cut to shape, set into grooves in the wood and sanded level, so the surface feels flat under your hand.',
    care: 'Dust with a dry soft cloth. Do not soak or leave in direct sun.',
  },
  'incense-burner': {
    village: 'ngu-xa', material: 'Cast bronze', size: '14 cm wide, 12 cm tall, 1.1 kg',
    story: 'Molten bronze is poured into a clay mould, then the surface is filed, chased and polished by hand. Smoke from the incense rises through the openings in the lid.',
    care: 'Let it cool before emptying the ash. Polish with a dry cloth, not with water.',
  },
}
const ORDER = Object.keys(DETAILS)
export const CARE = [...new Map(Object.values(DETAILS).map((d) => [d.material, d.care]))]

export const keyOf = (product) => product.image_url.split('/').pop().replace(/\.\w+$/, '')
// Món do Merchant thêm hoặc đổi ảnh thì không có phần giới thiệu: trả về null.
export function detailsOf(product) {
  const found = DETAILS[keyOf(product)]
  return found ? { ...found, village: VILLAGES.find((v) => v.id === found.village) } : null
}
export const rankOf = (product) => (ORDER.indexOf(keyOf(product)) + 1) || ORDER.length + 1

// "Bát Tràng crackle-glaze vase" hiện thành "Crackle-glaze vase", vì tên làng đã ghi ngay bên dưới.
export function titleOf(product) {
  const village = detailsOf(product)?.village.name
  const rest = village && product.name.startsWith(`${village} `) ? product.name.slice(village.length + 1) : product.name
  return rest[0].toUpperCase() + rest.slice(1)
}
