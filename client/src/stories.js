// Bảy truyện làng nghề của trang /story. Thứ tự này cũng là con đường trên bản đồ, đi từ trung tâm Hà Nội ra ngoài.
// tale: truyện làng kể. record: điều có sử liệu, để khách biết đâu là truyền thuyết. Truyện viết lại từ các báo trong SOURCES.
// piece: tên tệp ảnh chính của món bày cuối truyện. km: đường chim bay từ Hồ Hoàn Kiếm.
// dot: vị trí thật của làng trên đĩa bản đồ (client/public/map-plate.svg, khung 900 x 900), tính từ kinh độ và vĩ độ. label: chỗ đặt tên, ngay dưới hình món nghề đã vẽ sẵn trên đĩa.
export const STORIES = [
  {
    id: 'ngu-xa', piece: 'incense-burner', dot: [471, 250], label: [366, 282], km: 2,
    title: 'Five villages in one name',
    tale: [
      'Bronze casters from five villages east of the capital came to Thăng Long to pour coins and altar pieces. They settled together on a spit of land by the lake and called it Ngũ Xã, “five villages”, to remember where they had come from.',
      'Their descendants cast a seated Buddha for the village pagoda in a single piece, almost four metres tall. When it was done, they moved it more than 500 metres from the foundry to its lotus throne with nothing but muscle and careful sums.',
    ],
    record: 'The bronze Trấn Vũ in the nearby Quán Thánh temple dates from 1677. It stands 3.95 metres tall and weighs about four tonnes. The Buddha was finished in the early 1950s; accounts differ on the year.',
  },
  {
    id: 'bat-trang', piece: 'crackle-vase', dot: [580, 362], label: [664, 398], km: 9,
    title: 'Seventy-two mounds of white clay',
    tale: [
      'More than six hundred years ago, five families, the Lê, Trần, Vương, Phạm and Nguyễn, came to a stretch of the Red River where the bank rose in seventy-two mounds of white clay. They built their kilns there and named the place Bạch Thổ, “white earth”.',
      'Word travelled. Potters from Bồ Bát, in Ninh Bình, packed up and joined them, until twenty clans lived side by side and every one of them knew the same rule.',
    ],
    record: 'A geography written by Nguyễn Trãi in the 15th century already lists Bát Tràng as a village that makes bowls and plates.',
  },
  {
    id: 'van-phuc', piece: 'silk-scarf', dot: [379, 351], label: [301, 393], km: 9,
    title: 'The bride who brought the loom',
    tale: [
      'More than a thousand years ago, a young woman from the mountains of Cao Bằng married into the village. Her name was A Lã Thị Nương, and she was known for her weaving.',
      'She did not keep it to herself. She taught her neighbours, house by house, until the whole village lived by the loom. They made her their guardian spirit, and they still carry her through the streets in procession.',
    ],
    record: 'Vạn Phúc silk was shown in France at the Marseille fair of 1931. The village was once called Vạn Bảo; it changed its name because the old one touched on a name forbidden under the Nguyễn kings.',
  },
  {
    id: 'ha-thai', piece: 'lacquer-box', dot: [509, 470], label: [435, 474], km: 14,
    title: 'The phoenix under the lacquer',
    tale: [
      'At the fine arts school in Hanoi, students were trying to paint with lacquer. Oil made it shiny, but the surface never dried flat.',
      'Then the painter Trần Văn Cẩn drew a phoenix in black lacquer and buried it under a coat of red, mixed with pine resin in place of oil. Đinh Văn Thành, a craftsman from Hạ Thái, waited for it to dry and began to rub. The phoenix came up through the red, sharp and perfectly smooth. Their French teacher was so happy that he smashed the bottles of oil.',
    ],
    record: 'This one is a memory, not a legend. The painter Lê Quốc Lộc wrote it down from Thành himself in 1975. It happened in the late 1920s or early 1930s, depending on who tells it.',
  },
  {
    id: 'quat-dong', piece: 'embroidery', dot: [524, 566], label: [446, 598], km: 21,
    title: 'The envoy in the tower',
    tale: [
      'In 1646 the court sent Trần Quốc Khái to China as an envoy. To test him, his hosts led him up a high tower and took the ladder away. He found an altar, a jar of water, two embroidered parasols, and three words sewn on a banner: “Buddha is within.”',
      'He thought about the words, broke a piece off the statue and tasted it. It was sweet dough. So he ate the statue, a little every day, and spent his time unpicking the parasols until he knew each stitch.',
      'One evening he watched bats glide past. He took hold of a parasol and jumped. He landed safely, went home, and taught the village to embroider.',
    ],
    record: 'Khái was a real mandarin, born in 1606 and later known as Lê Công Hành. Embroidery existed in Vietnam before him. A communal house on Yên Thái street in Hanoi still honours him as founder of the craft.',
  },
  {
    id: 'chuyen-my', piece: 'jewellery-box', dot: [508, 723], label: [427, 753], km: 32,
    title: 'The general who taught a village to cut shell',
    tale: [
      'The founder honoured here was a soldier. Trương Công Thành is said to have served as a deputy to Lý Thường Kiệt, the great general of the Lý kings.',
      'He came to low country, where the fields flood, and taught the people of the Chuôn hamlets to work with shell. They still do: grind the shell thin, saw each sliver to fit a drawing, set it into the wood and polish until your finger cannot find the edge.',
    ],
    record: 'The village’s own records put his first lessons at around 1050. His shrine is in Chuôn Ngọ, the hamlet best known for inlay.',
  },
  {
    id: 'phu-vinh', piece: 'rattan-basket', dot: [193, 419], label: [185, 530], km: 24,
    title: 'When the feathers ran out',
    tale: [
      'Four hundred years ago, so many egrets landed on one field here that the ground turned white with feathers. People picked them up and wove them into hats. The hats were light and strong, first given as presents, then sold.',
      'In time there were fewer feathers than buyers. So the weavers tried wild grass from the fields, then bamboo, then rattan. The feathers are gone. The weaving stayed.',
    ],
    record: 'Nobody knows who founded the craft, and the village says so. Today more than 80 percent of the households in the commune work with bamboo and rattan.',
  },
]

export const SOURCES = [
  ['Ngũ Xã', ['Báo Lào Cai', 'https://baolaocai.vn/500-nam-giu-lua-nghe-duc-dong-giua-long-ha-noi-post896071.html'], ['Asia News Network', 'https://asianews.network/ngu-xa-bronze-casting-preserving-an-age-old-artistic-legacy']],
  ['Bát Tràng', ['Báo Đầu tư', 'https://baodautu.vn/le-hoi-to-chuc-vao-mua-xuan-hoi-lang-bat-trang-d39498.html'], ['Hanoi Department of Tourism', 'https://tourism.hanoi.gov.vn/destinations/craft-village-tourism/bat-trang-pottery-village.html']],
  ['Vạn Phúc', ['Tạp chí Công Thương', 'https://tapchicongthuong.vn/lua-van-phuc-dep-mai-lang-nghe-44674.htm'], ['Báo Mới', 'https://baomoi.com/nghe-det-lua-van-phuc-qua-10-the-ky-khang-dinh-thuong-hieu-c52738743.epi']],
  ['Hạ Thái', ['Báo Đấu thầu', 'https://baodauthau.vn/vang-son-mot-thuo-post119131.html'], ['Nhân Dân', 'https://nhandan.vn/post-797186.html']],
  ['Quất Động', ['Znews', 'https://lifestyle.zingnews.vn/ong-to-nghe-theu-le-cong-hanh-va-chuyen-di-su-phuong-bac-post688106.html'], ['Tiền Phong', 'https://tienphong.vn/trung-bay-tranh-theu-co-tu-thoi-dong-duong-dip-419-nam-ong-to-nghe-theu-post1716360.tpo']],
  ['Chuyên Mỹ', ['Tạp chí Công Thương', 'https://tapchicongthuong.vn/lang-nghe-kham-trai-chuon-ngo-44671.htm'], ['Nhân Dân', 'https://nhandan.vn/doi-tay-tao-net-tinh-hoa-post1000380.html']],
  ['Phú Vinh', ['Báo Pháp luật Việt Nam', 'https://baophapluat.vn/may-tre-dan-phu-vinh-tram-nam-giu-lay-cot-cach-lang-nghe-post373745.html'], ['Nhân Dân', 'https://nhandan.vn/tam-huyet-giu-nghe-may-tre-dan-post1003153.html']],
]

// Ảnh từ Wikimedia Commons: [ảnh, tác giả, giấy phép, mã trang trên Commons]. Giấy phép CC BY và CC BY-SA bắt buộc ghi tên tác giả.
export const CREDITS = [
  ['Trấn Vũ statue', 'Richard Mortel', 'CC BY 2.0', 64218809],
  ['Bát Tràng workshop', '松岡明芳', 'CC BY-SA 3.0', 30830904],
  ['Vạn Phúc loom', 'Dragfyre', 'CC BY-SA 3.0', 16217240],
  ['Lacquer pot, Hanoi', 'Ji-Elle', 'CC BY-SA 4.0', 67269399],
  ['Rubbing lacquer, Hanoi', 'Ji-Elle', 'CC BY-SA 4.0', 67269377],
  ['Tonkin embroiderers, about 1900', 'New York Public Library', 'Public domain', 50091739],
  ['Phan Văn Khoan at Tết, 1890s', 'André Salles', 'Public domain', 162176380],
  ['Inlay workers, 1920s', 'photographer unknown', 'Public domain', 139706158],
  ['Inlaid picture, 1890', 'Daderot', 'CC0', 40558253],
  ['Baskets drying in Phú Vinh', 'Rin Mamori', 'CC BY-SA 4.0', 130022407],
  ['Rattan bowls in Phú Vinh', 'Rin Mamori', 'CC BY-SA 4.0', 130023067],
]
