import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { api, useAction } from '../api.js'
import { capital, words } from '../catalog.js'
import { isHanoi, joinAddress, splitAddress } from '../delivery.js'
import { detailsOf, titleOf } from '../details.js'
import { SOURCE, price } from '../format.js'
import { useStore } from '../store.jsx'
import { ErrorLine, Note, Receipt, Stage, Tag } from '../ui.jsx'

const EmptyCart = () => (
  <main className="craft frame plain"><section className="panel"><h1>Your bag is empty</h1><p>Pick a few pieces from the shop first.</p><Link className="btn" to="/shop">See all pieces</Link></section></main>
)

export function Cart() {
  const { lines, total, count, config, setQuantity } = useStore()
  if (!lines.length) return <EmptyCart />
  const short = lines.some((l) => l.quantity > l.available)
  return (
    <main className="craft frame stage">
      <header><h1>Your bag</h1><p className="stage-sub">{capital(words(count))} {count === 1 ? 'piece' : 'pieces'}. We hold them for you once you place the order.</p></header>
      <div className="stage-cols">
        <ul className="panel bag">{lines.map((l) => (
          <li key={l.product_id}>
            <Link to={`/products/${l.product_id}`} tabIndex={-1} aria-hidden="true"><img src={l.image_url} alt="" style={{ objectPosition: detailsOf(l)?.focus }} /></Link>
            <div>
              <h2><Link to={`/products/${l.product_id}`}>{titleOf(l)}</Link></h2>
              <p>{detailsOf(l)?.village.name ?? l.description}</p>
              {l.quantity > l.available && <Tag tone="red">{l.available ? `Only ${l.available} left` : 'Sold out'}</Tag>}
            </div>
            <div className="qty">
              <button type="button" className="bare" aria-label={`One less ${l.name}`} onClick={() => setQuantity(l.product_id, l.quantity - 1)}>−</button>
              <output aria-label={`Quantity of ${l.name}`}>{l.quantity}</output>
              <button type="button" className="bare" aria-label={`One more ${l.name}`} disabled={l.quantity >= Math.min(99, l.available)} onClick={() => setQuantity(l.product_id, l.quantity + 1)}>+</button>
            </div>
            <div className="bag-price"><strong>{price(l.price_usd_cents * l.quantity)}</strong><button type="button" className="text" aria-label={`Remove ${l.name}`} onClick={() => setQuantity(l.product_id, 0)}>Remove</button></div>
          </li>
        ))}</ul>
        <aside className="paper" aria-label="Order summary">
          <h2>Order summary</h2>
          <dl><dt>Pieces ({count})</dt><dd>{price(total)}</dd><dt>Delivery</dt><dd>Included</dd></dl>
          <p className="paper-total"><span>Total</span><strong>{price(total)}</strong></p>
          <p className="paper-note">About {(total / config.rate.cents).toFixed(4)} ETH at today’s rate. The exact amount is fixed when you place the order.</p>
          {short
            ? <Note tone="amber">Some pieces are no longer in stock. Lower the quantity or remove them to continue.</Note>
            : <Link className="btn" to="/checkout">Checkout</Link>}
          <Link className="btn line dark" to="/shop">Continue shopping</Link>
        </aside>
      </div>
    </main>
  )
}

export function Checkout() {
  const { lines, total, config, setCart, me } = useStore()
  const [source, setSource] = useState('METAMASK_SELF_CUSTODY')
  const [read, setRead] = useState(false)
  const [ship, setShip] = useState({ name: '', phone: '', street: '', ward: '', city: '' })
  // Điền sẵn địa chỉ của đơn gần nhất, trừ khi khách đã bắt đầu gõ.
  useEffect(() => { api('/shipping').then((last) => last && setShip((s) => (Object.values(s).some(Boolean) ? s : { name: last.name, phone: last.phone, ...splitAddress(last.address) })), () => {}) }, [])
  const field = (name) => ({ value: ship[name], onChange: (e) => setShip({ ...ship, [name]: e.target.value }) })
  const { busy, error, run } = useAction()
  const navigate = useNavigate()
  if (!lines.length) return <EmptyCart />
  const minutes = config.windowSec / 60
  const submit = (e) => {
    e.preventDefault()
    run('create', async () => {
      const shipping = { name: ship.name, phone: ship.phone, address: joinAddress(ship) }
      const { orderId } = await api('/orders', { sourceType: source, shipping, items: lines.map((l) => ({ productId: l.product_id, quantity: l.quantity })) })
      navigate(`/orders/${orderId}/pay`)
      setCart({})
    })
  }
  return (
    <Stage title="Where is it going?" sub="Tell us the address, then we fix your price in ETH." at={0}
      notes={['Address and wallet', `${minutes} minutes to pay`, `After ${config.required} confirmations`, '1–2 days in Hanoi', '7 days to report damage']}
      paper={<Receipt title="Your order" items={lines} total={total} note={`About ${(total / config.rate.cents).toFixed(4)} ETH at today’s rate. The exact amount comes next.`} />}>
      <form className="stage-form" onSubmit={submit}>
        <section>
          <h2>Where should we deliver?</h2>
          <div className="pair">
            <Field label="Full name" autoComplete="name" minLength={2} maxLength={100} {...field('name')} />
            <Field label="Phone number" type="tel" autoComplete="tel" maxLength={20} placeholder="0912 345 678" {...field('phone')} />
          </div>
          <Field label="House number and street" autoComplete="address-line1" minLength={3} maxLength={170} {...field('street')} />
          <div className="pair">
            <Field label="Ward or district" autoComplete="address-level2" minLength={2} maxLength={60} {...field('ward')} />
            <Field label="City or province" autoComplete="address-level1" minLength={2} maxLength={50} placeholder="Hà Nội" {...field('city')} />
          </div>
          <p className="soft">{ship.city.trim() && (isHanoi(ship.city) ? 'Hanoi address: delivered in 1–2 days after your payment is confirmed. ' : 'Outside Hanoi: delivered in 3–5 days after your payment is confirmed. ')}Only the shop sees this. Payment notices go to {me.buyer}.</p>
        </section>
        <fieldset className="choices">
          <legend>Where will you pay from?</legend>
          {Object.entries(SOURCE).map(([code, [label, help]]) => (
            <label key={code}>
              <input type="radio" name="source" value={code} checked={source === code} onChange={() => setSource(code)} />
              <span><strong>{label}</strong><small>{help}</small></span>
            </label>
          ))}
        </fieldset>
        <section>
          <h2>Before you pay</h2>
          <ul className="rules">
            <li>You pay in ETH on Hardhat Local, chain ID {config.chainId}, to an address made only for this order.</li>
            <li>The ETH amount is fixed for {minutes} minutes, counted by the block time.</li>
            <li>If you send too little, it cannot be topped up. We refund it.</li>
            <li>A payment that lands after the deadline is held until you decide.</li>
            <li>The network fee comes out of any refund.</li>
          </ul>
          <label className="check"><input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} />I have read these payment rules</label>
        </section>
        <ErrorLine>{error}</ErrorLine>
        <button className="btn big" disabled={busy || !read}>{busy ? 'Creating order…' : 'Place order and get the ETH amount'}</button>
        <p><Link to="/cart">Back to bag</Link></p>
      </form>
    </Stage>
  )
}

// Ô mật khẩu có nút đèn: bật lên thì một vệt sáng quét qua và chữ hiện ra.
function Field({ label, type, ...rest }) {
  const [lit, setLit] = useState(false)
  if (type !== 'password') return <label className="field">{label}<input required type={type} {...rest} /></label>
  return (
    <div className={lit ? 'secret lit' : 'secret'}>
      <label className="field">{label}<input required type={lit ? 'text' : 'password'} {...rest} /></label>
      <button type="button" className="text" aria-label={lit ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`} aria-pressed={lit} onClick={() => setLit(!lit)}>{lit ? 'Hide' : 'Show'}</button>
    </div>
  )
}

const MODES = {
  login: ['Log in', '/login'],
  register: ['Create account', '/register'],
  confirm: ['Confirm email', '/register/confirm'],
  forgot: ['Email me a code', '/password/forgot'],
  reset: ['Save new password', '/password/reset'],
}

export function Login() {
  const { config, me, reloadMe, expired } = useStore()
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ email: '', password: '', again: '', code: '' })
  const { busy, error, setError, run } = useAction()
  const { state } = useLocation()
  const target = state?.from ?? '/orders'
  if (me.buyer) return <Navigate to={target} replace />
  const open = (next) => { setMode(next); setError(''); setForm((f) => ({ ...f, code: '', ...(next === 'reset' && { password: '', again: '' }) })) }
  const [label, path] = MODES[mode]
  const newPassword = ['register', 'reset'].includes(mode)
  const submit = (e) => {
    e.preventDefault()
    if (newPassword && form.password !== form.again) return setError('The two passwords do not match.')
    const { email, password, code } = form
    run('login', async () => {
      const r = await api(path, { email, password, code })
      if (r.codeSent) open(mode === 'forgot' ? 'reset' : 'confirm')
      else await reloadMe()
    })
  }
  const field = (name) => ({ value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) })
  const tab = (key, text) => <button type="button" aria-pressed={mode === key} onClick={() => open(key)}>{text}</button>
  const link = (key, text) => <button type="button" className="text" onClick={() => open(key)}>{text}</button>
  return (
    <main className="craft frame login">
      <section>
        <h1>Vietnamese heritage, made by hand</h1>
        <p>Log in to place an order and follow your parcel. Your email is the only channel we use to contact you if a payment needs review or a refund.</p>
        <p><b>Our staff never ask for your seed phrase, private key, password or any code</b>, by email, Telegram or phone.</p>
      </section>
      <section className="panel login-form">
          <div className="switch">{tab('login', 'Log in')}{tab('register', 'Sign up')}</div>
          {error ? <ErrorLine>{error}</ErrorLine> : mode === 'login' && state?.from && <Note tone="amber">{expired ? 'Your session expired. Log in again to continue.' : 'Please log in to continue.'} Your bag is kept in this browser.</Note>}
          {mode === 'confirm' && <p>We sent a 6-digit code to <b>{form.email}</b>. Enter it to finish. Check the spam folder too.</p>}
          {mode === 'forgot' && <p>Enter your account email. We will send you a code to set a new password.</p>}
          {mode === 'reset' && <p>If <b>{form.email}</b> has an account, a 6-digit code is on its way. Check the spam folder too.</p>}
          <form key={mode} onSubmit={submit}>
            {['login', 'register', 'forgot'].includes(mode) && <Field label="Email" type="email" autoComplete="email" {...field('email')} />}
            {['confirm', 'reset'].includes(mode) && <Field label="Verification code" inputMode="numeric" autoComplete="one-time-code" pattern="\s*\d{6}\s*" title="6 digits" autoFocus {...field('code')} />}
            {(mode === 'login' || newPassword) && <Field label={mode === 'reset' ? 'New password' : 'Password'} type="password" minLength={8} autoComplete={newPassword ? 'new-password' : 'current-password'} {...field('password')} />}
            {newPassword && <Field label="Confirm password" type="password" minLength={8} autoComplete="new-password" {...field('again')} />}
            {newPassword && <p className="hint">At least 8 characters. Do not reuse a password from another site.</p>}
            <button className="btn wide" disabled={busy}>{busy ? 'One moment…' : label}</button>
          </form>
          {mode === 'login' && config.emailCodes && <p className="center">{link('forgot', 'Forgot password?')}</p>}
          {mode === 'confirm' && <p className="center">{link('register', 'Change email or send a new code')}</p>}
          {mode === 'reset' && <p className="center">{link('forgot', 'Send a new code')}</p>}
          <p className="center"><Link to="/">Back to shop</Link></p>
      </section>
    </main>
  )
}
