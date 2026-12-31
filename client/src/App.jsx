import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom'
import { api } from './api.js'
import { RequireBuyer, RequireMerchant, useStore } from './store.jsx'
import { DEFAULT_VILLAGE, detailsOf } from './details.js'
import { Backdrop, MotionButton } from './ui.jsx'
import { Home, Product, Shop } from './pages/Catalog.jsx'
import { Help } from './pages/Help.jsx'
import { Story } from './pages/Story.jsx'
import { Cart, Checkout, Login } from './pages/Shop.jsx'
import { Inbox, Orders, OrderPage, Pay } from './pages/Buyer.jsx'
import { Simulator } from './pages/Simulator.jsx'
import { CaseDetail, Cases, Dashboard, MerchantLogin, MerchantOrder, Transactions } from './pages/Merchant.jsx'
import { Products } from './pages/Products.jsx'

const Brand = ({ merchant }) => (
  <Link to={merchant ? '/merchant' : '/'} className="brand">
    <img src="/logo.svg" alt="" width="48" height="48" />
    <span><b>Nghề Làng</b><small>{merchant ? 'Merchant console' : 'Vietnamese handicrafts'}</small></span>
  </Link>
)

const Icon = ({ children }) => <svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true">{children}</svg>
const NAV = [['/shop', 'Shop'], ['/#villages', 'Villages'], ['/story', 'Our story'], ['/help', 'Help']]

// Ô tìm kiếm mở ra dưới đầu trang. Gõ tới đâu danh sách lọc tới đó.
function SearchBar({ close }) {
  const [params, setParams] = useSearchParams()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const here = pathname === '/shop'
  const q = here ? params.get('q') ?? '' : ''
  // Giữ chữ đang gõ ở đây, vì địa chỉ trang cập nhật chậm hơn tay gõ nhanh.
  const [text, setText] = useState(q)
  const moved = useRef(false)
  useEffect(() => { if (!q) setText('') }, [q])
  const type = (value) => {
    setText(value)
    if (!here) { navigate(`/shop?q=${encodeURIComponent(value)}`, { replace: moved.current }); moved.current = true; return }
    setParams((now) => { const next = new URLSearchParams(now); if (value) next.set('q', value); else next.delete('q'); return next }, { replace: true })
  }
  return (
    <form className="searchbar" role="search" onSubmit={(e) => { e.preventDefault(); if (!here) navigate('/shop') }}>
      <input type="search" autoFocus aria-label="Search pieces" placeholder="Search by name, village or craft"
        value={text} onChange={(e) => type(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') close() }} />
      <button type="button" className="bare" onClick={close}>Close</button>
    </form>
  )
}

// Bảng nhỏ thả xuống từ một biểu tượng. Bấm ra ngoài, nhấn Escape hoặc sang trang khác thì đóng.
function Drop({ label, className, icon, children }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  const { key } = useLocation()
  useEffect(() => setOpen(false), [key])
  useEffect(() => {
    if (!open) return
    const outside = (e) => { if (!box.current.contains(e.target)) setOpen(false) }
    const escape = (e) => { if (e.key === 'Escape') { setOpen(false); box.current.querySelector('button').focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])
  return (
    <div className={`drop ${className}`} ref={box}>
      <button type="button" className="bare" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}><Icon>{icon}</Icon></button>
      {open && <div className="drop-in">{children}</div>}
    </div>
  )
}

function Header({ over }) {
  const { me, count, reloadMe } = useStore()
  const { pathname, search } = useLocation()
  const [searching, setSearching] = useState(pathname === '/shop' && new URLSearchParams(search).has('q'))
  const navigate = useNavigate()
  const logout = async () => {
    await api('/logout', {}).catch(() => {})
    await reloadMe()
    navigate('/')
  }
  // Mục Villages là một phần của trang chủ nên không bao giờ sáng lên.
  const links = NAV.map(([to, text]) => <Link key={to} to={to} aria-current={pathname === to || (to === '/shop' && pathname.startsWith('/products/')) ? 'page' : undefined}>{text}</Link>)
  const account = me.buyer
    ? <><span>{me.buyer}</span><Link to="/orders">My orders</Link><Link to="/inbox">Emails sent to you</Link><button type="button" className="bare" onClick={logout}>Log out</button></>
    : <><Link to="/login">Log in or sign up</Link><Link to="/orders">My orders</Link></>
  return (
    <div className={over ? 'head over' : 'head'}>
      <header className="top">
        <div className="frame">
          <nav aria-label="Main">{links}{me.buyer && <Link to="/orders" aria-current={pathname.startsWith('/orders') ? 'page' : undefined}>My orders</Link>}</nav>
          <Brand />
          <div className="tools">
            <button type="button" className="bare" aria-label="Search" aria-expanded={searching} onClick={() => setSearching(!searching)}><Icon><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></Icon></button>
            <Drop label="Your account and orders" className="account" icon={<><circle cx="12" cy="8" r="4" /><path d="M4.5 20c1.200-4 4-6 7.500-6s6.300 2 7.500 6" /></>}>{account}</Drop>
            <Link to="/cart" className="cart-link" aria-label={`Bag, ${count} ${count === 1 ? 'piece' : 'pieces'}`}><Icon><path d="M4.500 9h15l-1.300 11.500H5.800Z" /><path d="M8.500 9c0-3 1.300-5 3.500-5s3.500 2 3.500 5" /></Icon><span key={count} className="bump">{count}</span></Link>
            <Drop label="Menu" className="menu" icon={<path d="M4 7h16M4 12h16M4 17h16" />}>{links}<hr />{account}</Drop>
          </div>
        </div>
        {searching && <SearchBar close={() => setSearching(false)} />}
      </header>
    </div>
  )
}

function DeskHeader() {
  const { me, reloadMe } = useStore()
  const navigate = useNavigate()
  const logout = async () => {
    await api('/merchant/logout', {}).catch(() => {})
    await reloadMe()
    navigate('/merchant/login')
  }
  return (
    <header className="desk">
      <div className="bar">
        <Brand merchant />
        <nav aria-label="Main">{me.merchant && <>
          <NavLink to="/merchant" end>Dashboard</NavLink>
          <NavLink to="/merchant/transactions">Transactions</NavLink>
          <NavLink to="/merchant/cases">Exception cases</NavLink>
          <NavLink to="/merchant/products">Products</NavLink>
          <NavLink to="/merchant/simulator">Simulator</NavLink>
        </>}</nav>
        <div className="who">{me.merchant
          ? <><span>{me.merchant}</span><button type="button" className="text gold" onClick={logout}>Log out</button></>
          : <span>Not signed in</span>}</div>
      </div>
    </header>
  )
}

function Footer() {
  const { config } = useStore()
  return (
    <footer className="foot">
      <img className="drum" src="/drum.webp" alt="" loading="lazy" />
      <div className="frame">
        <div className="foot-in">
          <div><p className="foot-name">Nghề Làng</p><p>Ceramics, silk, lacquer, bronze, mother-of-pearl, embroidery and rattan from the craft villages around Hanoi.</p></div>
          <div><h2>Shop</h2><Link to="/shop">All pieces</Link><Link to="/#villages">By village</Link><Link to="/cart">Your bag</Link><Link to="/orders">My orders</Link></div>
          <div><h2>Help</h2><Link to="/help#delivery">Delivery</Link><Link to="/help#exchanges">Exchanges</Link><Link to="/help#care">Care for each material</Link><Link to="/help#paying">Paying with ETH</Link></div>
          <div><h2>Nghề Làng</h2><Link to="/story">Our story</Link><Link to="/help#telegram">Contact on Telegram</Link><Link to="/help#photos">Photo credits</Link><MotionButton /></div>
        </div>
        <div className="legal">
          <p><b>We never ask for your seed phrase, private key or OTP.</b></p>
          <p>Student project by Group 2, Topic 1: crypto payment gateway with a dynamic HD wallet. Payments run on Hardhat Local, chain ID {config.chainId}: do not send ETH from Ethereum mainnet. Photos are for illustration and may not show pieces from the village named. Sizes and weights are sample figures.</p>
        </div>
      </div>
    </footer>
  )
}

const TITLES = [
  [/^\/$/, 'Vietnamese handicrafts'], [/^\/shop/, 'All pieces'], [/^\/story/, 'Our story'], [/^\/help/, 'Help'], [/^\/cart/, 'Your bag'], [/^\/login/, 'Log in'], [/^\/checkout/, 'Checkout'],
  [/^\/orders\/(\d+)\/pay/, 'Pay for order #$1'], [/^\/orders\/(\d+)/, 'Order #$1'], [/^\/orders/, 'My orders'], [/^\/inbox/, 'Emails'],
  [/^\/merchant\/login/, 'Merchant sign in'], [/^\/merchant\/orders\/(\d+)/, 'Order #$1 · Merchant'], [/^\/merchant\/transactions/, 'Transactions'],
  [/^\/merchant\/cases\/\d+/, 'Exception case'], [/^\/merchant\/cases/, 'Exception cases'], [/^\/merchant\/products/, 'Products'], [/^\/merchant\/simulator/, 'Simulator'], [/^\/merchant/, 'Dashboard'],
]
const pageTitle = (pathname, products) => {
  const product = products.find((p) => pathname === `/products/${p.product_id}`)
  if (product) return product.name
  const [pattern, text] = TITLES.find(([re]) => re.test(pathname)) ?? []
  return text ? pathname.match(pattern)[0].replace(pattern, text) : 'Page not found'
}

const NotFound = () => <main className="craft frame plain"><section className="panel"><h1>Page not found</h1><p>The address may be mistyped, or the page has moved.</p><Link className="btn" to="/shop">See all pieces</Link></section></main>

export default function App() {
  const { pathname, hash, key } = useLocation()
  const how = useNavigationType()
  const started = useRef(false)
  const { products, reloadProducts } = useStore()
  // Số hàng còn đổi theo đơn của người khác, nên đọc lại mỗi khi vào trang mua hàng.
  useEffect(() => { if (/^\/($|shop|story|products|cart|checkout)/.test(pathname)) reloadProducts() }, [pathname])
  useEffect(() => { document.title = `${pageTitle(pathname, products)} · Nghề Làng` }, [pathname, products])
  // Bấm nút quay lại của trình duyệt thì để trình duyệt trả về đúng chỗ đang xem.
  useEffect(() => { if (how !== 'POP' && !hash) window.scrollTo({ top: 0, behavior: 'instant' }) }, [pathname, hash])
  useEffect(() => {
    if (hash && (how !== 'POP' || !started.current)) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
    started.current = true
  }, [key])
  const product = products.find((p) => pathname === `/products/${p.product_id}`)
  const village = (product && detailsOf(product)?.village.id) ?? DEFAULT_VILLAGE
  const buyer = (page) => <RequireBuyer>{page}</RequireBuyer>
  const merchant = (page) => <RequireMerchant>{page}</RequireMerchant>
  const staff = pathname.startsWith('/merchant')
  return <>
    <Backdrop village={village} />
    {staff ? <DeskHeader /> : <Header over={pathname === '/'} />}
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/shop" element={<Shop />} />
      <Route path="/products/:id" element={<Product />} />
      <Route path="/story" element={<Story />} />
      <Route path="/help" element={<Help />} />
      <Route path="/cart" element={<Cart />} />
      <Route path="/login" element={<Login />} />
      <Route path="/checkout" element={buyer(<Checkout />)} />
      <Route path="/orders" element={buyer(<Orders />)} />
      <Route path="/orders/:id" element={buyer(<OrderPage />)} />
      <Route path="/orders/:id/status" element={buyer(<OrderPage />)} />
      <Route path="/orders/:id/pay" element={buyer(<Pay />)} />
      <Route path="/inbox" element={buyer(<Inbox />)} />
      <Route path="/merchant/login" element={<MerchantLogin />} />
      <Route path="/merchant" element={merchant(<Dashboard />)} />
      <Route path="/merchant/orders/:id" element={merchant(<MerchantOrder />)} />
      <Route path="/merchant/transactions" element={merchant(<Transactions />)} />
      <Route path="/merchant/cases" element={merchant(<Cases />)} />
      <Route path="/merchant/cases/:id" element={merchant(<CaseDetail />)} />
      <Route path="/merchant/products" element={merchant(<Products />)} />
      <Route path="/merchant/simulator" element={merchant(<Simulator />)} />
      <Route path="*" element={<NotFound />} />
    </Routes>
    <Footer />
  </>
}
