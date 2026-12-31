import { Link } from 'react-router-dom'
import { words } from '../catalog.js'
import { VILLAGES, detailsOf, keyOf, titleOf } from '../details.js'
import { price } from '../format.js'
import { useStore } from '../store.jsx'
import { CREDITS, SOURCES, STORIES } from '../stories.js'
import { Backdrop } from '../ui.jsx'

const villageOf = (id) => VILLAGES.find((v) => v.id === id)
const Out = ({ to, children }) => <a href={to} target="_blank" rel="noreferrer">{children}</a>
const LICENSE = { 'CC BY 2.0': 'by/2.0', 'CC BY-SA 3.0': 'by-sa/3.0', 'CC BY-SA 4.0': 'by-sa/4.0' }

// Đĩa men lam là tệp hình tĩnh. Tên làng, chấm và vùng bấm vẽ đè lên ở đây để dùng được phông chữ của web và phóng to trên điện thoại.
function VillageMap() {
  return (
    <div className="story-map">
      <img src="/map-plate.svg" alt="" width="900" height="900" />
      <svg viewBox="0 0 900 900" role="group" aria-label="Map of the seven villages around Hanoi, painted like a blue-and-white plate">
        <path id="river-line" d="M594 528L602 561L614 595L627 627L644 658L663 695L675 724L696 745" fill="none" />
        <text className="river"><textPath href="#river-line" startOffset="8%">Red River</textPath></text>
        {STORIES.map(({ id, dot, label, km }) => {
          const { name, craft } = villageOf(id)
          return (
            <Link key={id} to={`/story#${id}`} aria-label={`${name}, ${craft}, ${km} km from Hoàn Kiếm Lake`}>
              <rect className="hit" x={label[0] - 68} y={label[1] - 90} width="136" height="118" />
              <circle className="hit" cx={dot[0]} cy={dot[1]} r="20" /><circle className="dot" cx={dot[0]} cy={dot[1]} r="6.5" />
              <text className="far" x={label[0]} y={label[1]} dy="1.16em"><tspan className="craft-name">{craft}, </tspan>{km} km</text>
              <text className="name" x={label[0]} y={label[1]}>{name}</text>
            </Link>
          )
        })}
      </svg>
    </div>
  )
}

const Photo = ({ name, alt, caption, className }) => (
  <figure className={className}><img src={`/photos/story-${name}.webp`} alt={alt} loading="lazy" />{caption && <figcaption>{caption}</figcaption>}</figure>
)

const Tale = ({ of: { id, title, tale }, children }) => (
  <div className="tale">
    <h2>{title.split(/(\S+-\S+)/).map((part, i) => (i % 2 ? <span key={part}>{part}</span> : part))}</h2>
    <p className="soft">{villageOf(id).name}, {villageOf(id).place}</p>
    {tale.map((text) => <p key={text}>{text}</p>)}
    {children}
  </div>
)

// Điều có sử liệu, rồi món hàng của chính làng đó. Món bị ẩn hoặc đổi ảnh thì lấy món khác cùng làng; không còn món nào thì thôi.
function Record({ of: { id, record, piece } }) {
  const { products } = useStore()
  const ours = products.filter((p) => detailsOf(p)?.village.id === id)
  const p = ours.find((one) => keyOf(one) === piece) ?? ours[0]
  return (
    <div className="record">
      <h3>On record</h3>
      <p>{record}</p>
      {p && <Link className="story-piece" to={`/products/${p.product_id}`}>
        <img src={p.image_url} alt="" loading="lazy" style={{ objectPosition: detailsOf(p).focus }} />
        <span><b>{titleOf(p)}</b><span>{price(p.price_usd_cents)}. {p.available === 0 ? 'Sold out for now' : p.available <= 3 ? `Only ${p.available} left` : `${p.available} in stock`}</span><u>See this piece</u></span>
      </Link>}
      {ours.length > 1 && <Link to={`/shop?village=${id}`}>{ours.length === 2 ? 'Both' : `All ${ours.length}`} pieces from {villageOf(id).name}</Link>}
    </div>
  )
}

// Mỗi làng một cách xếp ảnh và chữ; phần xếp nằm ở theme.css theo tên lớp của làng.
const LAYOUT = {
  'ngu-xa': (s) => <><Photo name="tran-vu" alt="Black bronze statue of Trấn Vũ in a red and gold temple" caption="Trấn Vũ in the Quán Thánh temple, cast in 1677" /><div className="panel"><Tale of={s} /><Record of={s} /></div></>,
  'bat-trang': (s) => <div className="frame">
    <Photo name="bat-trang" alt="Clay moulds and pots stacked in a brick workshop in Bát Tràng" />
    <div className="panel"><Tale of={s}><blockquote>First the bone, second the skin, third the kiln.</blockquote><p className="soft">The potters’ rule: the body matters most, then the glaze, then the fire.</p></Tale></div>
    <div className="panel"><Record of={s} /></div>
  </div>,
  'van-phuc': (s) => <div className="frame"><div className="panel"><Tale of={s} /><Record of={s} /></div><Photo name="van-phuc" alt="A weaver at a silk loom, thousands of threads rising in front of her" caption="At a silk loom in Vạn Phúc" /></div>,
  'ha-thai': (s) => <div className="frame"><Photo name="son" alt="A pot of black lacquer in front of a basket of eggshells" /><div className="panel"><Tale of={s} /><Record of={s} /></div><Photo name="mai" alt="Hands rubbing a black lacquer panel under water" />
    <p className="caption">Black lacquer waiting in its pot, and a panel being rubbed under water, in a Hanoi workshop</p></div>,
  'quat-dong': (s) => <div className="frame"><Photo name="tho-theu" alt="Old postcard: embroiderers at their frames, silk dragons on the wall behind them" caption="Embroiderers in Tonkin, on a postcard from about 1900" /><Tale of={s} />
    <Photo name="phan-van-khoan" alt="An embroiderer sits beside his family altar" caption="The Hanoi embroiderer Phan Văn Khoan at home at Tết, 1890s" /><Record of={s} /></div>,
  'chuyen-my': (s) => <><Photo name="cua-trai" className="banner" alt="Two men sawing and filing mother-of-pearl at low benches" caption="Inlay workers cutting copper and shell, 1920s" />
    <div className="frame"><div className="panel"><Tale of={s} /></div><div><Photo name="tranh-kham" alt="A dark wooden panel inlaid with a boat, flowers and four round landscapes" caption="Inlaid picture from 1890, National Museum of Vietnamese History" /><div className="panel"><Record of={s} /></div></div></div></>,
  'phu-vinh': (s) => <><div className="pair-photos"><Photo name="phu-vinh" alt="A woman in a conical hat laying out hundreds of yellow baskets to dry" /><Photo name="gio" alt="Round rattan bowls drying in rows" caption="Baskets drying in the sun in Phú Vinh" /></div><div className="panel"><Tale of={s} /><Record of={s} /></div></>,
}

export function Story() {
  const { products } = useStore()
  return (
    <main className="craft stories">
      <section className="frame story-top">
        <div>
          <h1>Seven villages, seven stories</h1>
          <p>A hungry envoy, a bride with a loom, a field white with feathers. This is how the villages around Hanoi say their crafts began, and next to each tale, what the books can confirm.</p>
          <p className="soft">Pick a village on the map, or scroll and follow the road.</p>
        </div>
        <VillageMap />
      </section>
      {STORIES.map((s) => (
        <section key={s.id} id={s.id} className={`chapter ${s.id}`}>
          {s.id !== 'quat-dong' && <Backdrop village={s.id} />}
          {LAYOUT[s.id](s)}
        </section>
      ))}
      <section className="frame story-end">
        <div><h2>Take one of these stories home</h2><Link className="btn" to="/shop">See all {words(products.length)} pieces</Link></div>
        <div className="panel">
          <details className="fold"><summary>Where these stories come from</summary><div>
            <ul>{SOURCES.map(([name, ...links]) => <li key={name}>{name}: {links.map(([text, url], i) => <span key={url}>{i > 0 && ', '}<Out to={url}>{text}</Out></span>)}</li>)}</ul>
            <p>Retold in our own words. Map drawn by us from <Out to="https://www.openstreetmap.org/copyright">OpenStreetMap</Out> data; distances are straight lines from Hoàn Kiếm Lake.</p>
          </div></details>
          <details className="fold"><summary>Photo credits</summary><div>
            <ul>{CREDITS.map(([what, who, license, id]) => <li key={id}><Out to={`https://commons.wikimedia.org/?curid=${id}`}>{what}</Out>: {who}, {LICENSE[license] ? <Out to={`https://creativecommons.org/licenses/${LICENSE[license]}/`}>{license}</Out> : license}</li>)}</ul>
            <p>From Wikimedia Commons, cropped and toned. The lacquer and embroidery photos were not taken in Hạ Thái or Quất Động.</p>
          </div></details>
        </div>
      </section>
    </main>
  )
}
