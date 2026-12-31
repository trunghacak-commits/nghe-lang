import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { OTHER, PRICES, SORTS, arrange, browse, capital, villageId, words } from '../catalog.js'
import { VILLAGES, detailsOf, keyOf, rankOf, titleOf } from '../details.js'
import { price } from '../format.js'
import { flyToCart, useMorph } from '../motion.js'
import { useStore } from '../store.jsx'
import { Backdrop } from '../ui.jsx'

// Chỉ báo số còn lại khi sắp hết, để khách kịp quyết định.
const stockFlag = (p) => (p.available === 0 ? 'Sold out' : p.available <= 3 ? `Only ${p.available} left` : null)

function Tile({ product: p, wide }) {
  const morph = useMorph()
  const page = `/products/${p.product_id}`
  const info = detailsOf(p)
  const flag = stockFlag(p)
  return (
    <Link className={wide ? 'ware wide' : 'ware'} to={page} onClick={(e) => morph(e, e.currentTarget.querySelector('img'), page)}>
      <span className="ware-photo">
        <img src={p.image_url} alt="" loading="lazy" style={{ '--focus': info?.focus, '--wide': info?.wide }} />
        {flag && <span className="flag">{flag}</span>}
      </span>
      <span className="ware-text">
        <span className="ware-name">{titleOf(p)}{info && <small>{info.village.name}</small>}</span>
        <span>{price(p.price_usd_cents)}</span>
      </span>
    </Link>
  )
}

// Mắt cửa: hai núm tròn chạm trên xà của cửa nhà cổ.
const Boss = () => <svg viewBox="0 0 28 28"><circle cx="14" cy="14" r="12.5" /><path d="M14 3.5a5.25 5.25 0 0 1 0 10.5a5.25 5.25 0 0 0 0 10.5a10.5 10.5 0 0 1 0-21z" /></svg>

// Bộ cửa bức bàn bảy cánh: cửa đóng thì trên là song, dưới là ván ghi tên làng; bấm cánh nào cánh đó mở rộng ra.
// Màn hình hẹp thì bảy cánh xếp chồng (xem .doors trong theme.css).
function VillagePicker() {
  const [at, setAt] = useState(0)
  const doors = useRef(null)
  const open = (i) => {
    setAt(i)
    // Xếp chồng: cánh đang mở ở trên khép lại sẽ kéo cánh vừa bấm lên, có khi khuất khỏi màn hình.
    requestAnimationFrame(() => {
      if (doors.current && getComputedStyle(doors.current).flexDirection === 'column') doors.current.children[i].scrollIntoView({ block: 'nearest' })
    })
  }
  return (
    <section className="villages" id="villages">
      <Backdrop village={VILLAGES[at].id} />
      <div className="villages-in">
        <h2>Seven villages. Choose one to see its craft.</h2>
        <div className="lintel" aria-hidden="true"><Boss /><Boss /></div>
        <div className="doors" ref={doors}>
          {VILLAGES.map((v, i) => (
            <div key={v.id} className={i === at ? 'door open' : 'door'}>
              <div className="door-photo"><img src={v.photo} alt={i === at ? v.alt : ''} loading="lazy" style={{ objectPosition: v.focus }} /></div>
              <div className="door-board">
                <button type="button" aria-expanded={i === at} onClick={() => open(i)}><b>{v.name}</b><span>{v.craft}</span></button>
                {i === at && <div className="door-more"><p>{v.line}</p><Link className="btn line" to={`/shop?village=${v.id}`}>Shop {v.name}</Link></div>}
              </div>
            </div>
          ))}
        </div>
        <div className="sill" aria-hidden="true" />
      </div>
    </section>
  )
}

export function Home() {
  const { products, config } = useStore()
  const [params] = useSearchParams()
  const morph = useMorph()
  if (params.get('q')) return <Navigate to={`/shop?q=${encodeURIComponent(params.get('q'))}`} replace /> // đường dẫn tìm kiếm cũ
  const minutes = config.windowSec / 60
  const list = [...products].sort((a, b) => rankOf(a) - rankOf(b))
  const [lead, second, ...rest] = list
  const info = lead && detailsOf(lead)
  const crackle = lead && keyOf(lead) === 'crackle-vase'
  const page = lead && `/products/${lead.product_id}`
  return (
    <main className="craft">
      <section className="hero">
        <div className="frame"><div>
          <h1>Hanoi’s craft villages, on your table</h1>
          <p>Pieces made by hand in seven villages, from Bát Tràng blue-and-white to Phú Vinh rattan.</p>
          <Link className="btn" to="/shop">Shop all pieces</Link>
        </div></div>
      </section>

      {lead && <section className="frame feature">
        <Link className="feature-photo" to={page} onClick={(e) => morph(e, e.currentTarget.querySelector('img'), page)}>
          <img src={lead.image_url} alt="" />
          <strong>{titleOf(lead)}</strong>
          <span>{price(lead.price_usd_cents)}{info && `, from ${info.village.name}`}</span>
        </Link>
        <div>
          <div className="feature-text">
            <h2>{crackle ? 'The lines are where the glaze let go' : titleOf(lead)}</h2>
            <p>{crackle ? 'As the kiln cools, glaze shrinks more than clay and splits into a fine net. No two vases come out with the same one.' : info?.story ?? lead.description}</p>
          </div>
          {second && <div className="feature-side"><Tile product={second} /></div>}
        </div>
      </section>}

      <VillagePicker />

      {rest.length > 0 && <section className="frame shelf-section">
        <div className="shelf-head"><h2>Pieces for the house</h2><Link to="/shop">See all {words(products.length)}</Link></div>
        <ul className="shelf five">{rest.slice(0, 5).map((p) => <li key={p.product_id}><Tile product={p} /></li>)}</ul>
      </section>}

      <section className="story" id="story">
        <img src="/photos/weavers.webp" alt="Three elderly weavers at work in a courtyard, one smoking a bamboo pipe" loading="lazy" />
        <div>
          <h2>A whole village learns one thing well</h2>
          <p>In a craft village, neighbours share a trade: one house shapes, the next one finishes. We sell their work and tell you which village it comes from.</p>
          <Link className="btn line dark" to="/story">Read the seven stories</Link>
        </div>
      </section>

      <section className="frame paying">
        <h2>Priced in dollars, paid in ETH</h2>
        <ul className="panel">
          <li><b>The price holds for {minutes} minutes.</b> We convert your total to ETH once, when you place the order.</li>
          <li><b>You pay an address made for your order.</b> Use MetaMask, or scan the QR code with another wallet.</li>
          <li><b>We pack after {config.required} confirmations.</b> You can follow the parcel from your order page.</li>
          <li><b>If it arrives broken, we exchange it.</b> Send us a photo within 7 days of delivery.</li>
        </ul>
      </section>
    </main>
  )
}

export function Shop() {
  const { products } = useStore()
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState(false) // bộ lọc gập lại trên điện thoại
  const chosen = { q: params.get('q') ?? '', villages: params.getAll('village'), prices: params.getAll('price'), inStock: params.has('stock'), sort: params.get('sort') ?? '' }
  const change = (edit) => setParams((now) => { const next = new URLSearchParams(now); edit(next); return next }, { replace: true })
  const toggle = (name, id) => change((next) => {
    const kept = next.getAll(name).filter((v) => v !== id)
    const had = next.getAll(name).length > kept.length
    next.delete(name)
    for (const v of had ? kept : [...kept, id]) next.append(name, v)
  })
  const shown = browse(products, chosen)
  const active = chosen.villages.length + chosen.prices.length + chosen.inStock
  const box = (key, label, count, checked, onChange) => (
    <label key={key}><input type="checkbox" checked={checked} onChange={onChange} />{label}<span>{count}</span></label>
  )
  const from = (id) => products.filter((p) => villageId(p) === id).length
  const homes = new Set(products.map(villageId).filter((id) => id !== OTHER)).size
  return (
    <main className="craft frame shop">
      <header>
        <h1>All pieces</h1>
        <p>{capital(words(products.length))} {products.length === 1 ? 'piece' : 'pieces'} from {words(homes)} {homes === 1 ? 'village' : 'villages'} around Hanoi.</p>
      </header>
      <form className={open ? 'panel filters open' : 'panel filters'} aria-label="Filter pieces" onSubmit={(e) => e.preventDefault()}>
        <button type="button" className="bare filters-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>Filter{active > 0 && ` (${active})`}<span aria-hidden="true">{open ? '−' : '+'}</span></button>
        <fieldset><legend>Village</legend>
          {VILLAGES.map((v) => box(v.id, v.name, from(v.id), chosen.villages.includes(v.id), () => toggle('village', v.id)))}
          {from(OTHER) > 0 && box(OTHER, 'Other', from(OTHER), chosen.villages.includes(OTHER), () => toggle('village', OTHER))}
        </fieldset>
        <fieldset><legend>Price</legend>
          {PRICES.map(([id, label, fits]) => box(id, label, products.filter((p) => fits(p.price_usd_cents)).length, chosen.prices.includes(id), () => toggle('price', id)))}
        </fieldset>
        <fieldset><legend className="sr">Stock</legend>
          {box('stock', 'In stock only', products.filter((p) => p.available > 0).length, chosen.inStock, () => change((next) => (chosen.inStock ? next.delete('stock') : next.set('stock', '1'))))}
        </fieldset>
      </form>
      <div className="results">
        <div className="panel results-bar">
          <span role="status">{shown.length} {shown.length === 1 ? 'piece' : 'pieces'}{chosen.q.trim() && ` for “${chosen.q.trim()}”`}</span>
          <label>Sort by <select value={chosen.sort} onChange={(e) => change((next) => (e.target.value ? next.set('sort', e.target.value) : next.delete('sort')))}>{SORTS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        </div>
        {shown.length
          ? <ul className="shelf grid">{arrange(shown).map(({ product, wide }) => <li key={product.product_id} className={wide ? 'wide' : undefined}><Tile product={product} wide={wide} /></li>)}</ul>
          : <div className="panel nothing"><p>No piece matches this search.</p><button type="button" className="btn line" onClick={() => setParams({}, { replace: true })}>Show all pieces</button></div>}
      </div>
    </main>
  )
}

export function Product() {
  const { id } = useParams()
  const { products } = useStore()
  const product = products.find((p) => String(p.product_id) === id)
  if (!product) return <main className="craft frame plain"><section className="panel"><h1>Piece not found</h1><p>It may have been taken off sale.</p><Link className="btn" to="/shop">See all pieces</Link></section></main>
  // key: chuyển sang sản phẩm khác thì số lượng đang chọn quay về 1.
  return <ProductDetail key={id} product={product} />
}

const Fold = ({ title, open, children }) => <details className="fold" open={open}><summary>{title}</summary><div>{children}</div></details>

function ProductDetail({ product: p }) {
  const { products, cart, setQuantity, config } = useStore()
  const [quantity, setCount] = useState(1)
  const photo = useRef(null)
  const inBag = cart[p.product_id] ?? 0
  const room = Math.min(99, p.available) - inBag
  const info = detailsOf(p)
  const title = titleOf(p)
  const more = info?.more ?? []
  const all = [...products].sort((a, b) => rankOf(a) - rankOf(b))
  const at = all.indexOf(p)
  const others = [...all.slice(at + 1), ...all.slice(0, at)].slice(0, 4)
  // Khách khác vừa mua mất thì số đang chọn không được lớn hơn số còn lại.
  useEffect(() => { if (quantity > 1 && quantity > room) setCount(Math.max(1, room)) }, [room, quantity])
  const add = () => {
    setQuantity(p.product_id, inBag + quantity)
    setCount(1)
    flyToCart(photo.current)
  }
  return (
    <main className="craft" data-page={`/products/${p.product_id}`}>
      <nav className="frame crumbs" aria-label="Breadcrumb"><Link to="/shop">Shop</Link> / {info && <><Link to={`/shop?village=${info.village.id}`}>{info.village.name}</Link> / </>}<span aria-current="page">{title}</span></nav>
      <div className="frame piece">
        <div className="gallery">
          <img ref={photo} className="piece-photo" src={p.image_url} alt={title} style={{ objectPosition: info?.focus }} />
          {more.map(([src, alt, focus]) => <img key={src} src={src} alt={alt} loading="lazy" style={{ objectPosition: focus }} />)}
        </div>
        <section className="panel buy-box">
          <h1>{title}</h1>
          <p className="lead">{p.description.replace(/\.$/, '')}.{info && ` From ${info.village.name}, ${info.village.place}.`}</p>
          <p className="cost"><strong>{price(p.price_usd_cents)}</strong> <span>about {(p.price_usd_cents / config.rate.cents).toFixed(4)} ETH today</span></p>
          <div className="add">
            <div className="qty">
              <button type="button" className="bare" aria-label="One less" disabled={quantity <= 1} onClick={() => setCount(quantity - 1)}>−</button>
              <output aria-label="Quantity">{quantity}</output>
              <button type="button" className="bare" aria-label="One more" disabled={quantity >= room} onClick={() => setCount(quantity + 1)}>+</button>
            </div>
            <button type="button" className="btn" disabled={room < quantity} onClick={add}>{p.available ? 'Add to bag' : 'Sold out'}</button>
          </div>
          {inBag > 0 && <p role="status">{inBag} in your bag{room <= 0 && ', and that is all we have'}. <Link to="/cart">View bag</Link></p>}
          <p className="arrival">{p.available
            ? `${p.available <= 3 ? `Only ${p.available} left` : `${p.available} in stock`}. Order today and it reaches Hanoi in 1–2 days, other provinces in 3–5. Delivery is included in the price.`
            : 'Sold out for now. We cannot take an order for this piece until it is back in stock.'}</p>
          <div className="folds">
            {info && <Fold title={info.size ? 'Size and material' : 'Material'} open>{info.size && <>{info.size}.<br /></>}{info.material}. Each piece varies slightly in shape and pattern.</Fold>}
            {info && <Fold title="How it is made">{info.story}</Fold>}
            {info && <Fold title="Care">{info.care}</Fold>}
            <Fold title="Delivery and exchanges" open>Packed after {config.required} block confirmations. If it arrives broken, send a photo within 7 days and we exchange it.</Fold>
            <Fold title="Paying with ETH">The ETH amount is fixed for {config.windowSec / 60} minutes when you place the order. You pay an address made only for that order.</Fold>
          </div>
        </section>
      </div>
      {others.length > 0 && <section className="beside"><div className="frame">
        <h2>Sits well beside</h2>
        <ul className="shelf four">{others.map((o) => <li key={o.product_id}><Tile product={o} /></li>)}</ul>
      </div></section>}
    </main>
  )
}
