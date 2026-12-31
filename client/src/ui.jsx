import { useEffect, useState, useSyncExternalStore } from 'react'
import { DELIVERY } from './delivery.js'
import { detailsOf, titleOf } from './details.js'
import { useMotion } from './motion.js'
import { CASE_STATUS, ORDER_STATUS, dayTime, ethFull, hms, price, short, usd } from './format.js'

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

// Bề ngang mà bố cục chuyển sang kiểu điện thoại, trùng với @media trong theme.css.
const narrow = window.matchMedia('(max-width: 900px)')
const watchNarrow = (fn) => { narrow.addEventListener('change', fn); return () => narrow.removeEventListener('change', fn) }
export const useNarrow = () => useSyncExternalStore(watchNarrow, () => narrow.matches)

// Nền ảnh làng nghề đứng yên phía sau nội dung. Tệp ảnh đã làm mờ sẵn nên không cần filter lúc chạy.
// Giữ lại ảnh của các làng đã xem để nền cũ mờ đi trong lúc nền mới hiện lên.
export function Backdrop({ village }) {
  const [seen, setSeen] = useState([village])
  if (!seen.includes(village)) setSeen([...seen, village])
  return <div className="backdrop" aria-hidden="true">{seen.map((id) => <i key={id} className={id === village ? 'on' : undefined} style={{ backgroundImage: `url(/photos/nen-${id}.webp)` }} />)}</div>
}

// raw: người bán xem mã gốc trong CSDL.
export const Badge = ({ code, raw }) => <span className={`badge s-${code}`}>{raw ? code : ORDER_STATUS[code]}</span>
export const CaseBadge = ({ code, raw }) => <span className={raw ? `badge c-${code}` : 'badge line'}>{raw ? code : CASE_STATUS[code]}</span>
export const Tag = ({ tone, children }) => <span className={`badge ${tone}`}>{children}</span>

// Mỗi vạch là một block xác nhận.
export function Bar({ value, total, tone = 'blue', label }) {
  const n = Math.min(value, total)
  return (
    <div className={`meter ${tone}`} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={n} aria-label={label}
      style={{ '--part': n / total, '--steps': total }}><i /></div>
  )
}

export function MotionButton() {
  const [on, toggle] = useMotion()
  return <button type="button" className="text gold motion" onClick={toggle}>{on ? 'Pause animations' : 'Play animations'}</button>
}

export function CopyButton({ value, label = 'Copy' }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 1500)
    return () => clearTimeout(t)
  }, [done])
  return (
    <button type="button" className="copy" aria-label={`${label} ${value}`} onClick={() => navigator.clipboard.writeText(value).then(() => setDone(true), () => {})}>
      {done ? 'Copied' : 'Copy'}
    </button>
  )
}
export const Address = ({ value }) => <div className="address"><code>{value}</code><CopyButton value={value} /></div>
export const Hash = ({ value }) => <code title={value}>{short(value)}</code>
export const Note = ({ tone = 'blue', children }) => <div className={`note ${tone}`}>{children}</div>
export const ErrorLine = ({ children }) => (children ? <div className="note red" role="alert">{children}</div> : null)
export const Row = ({ label, children }) => <div className="row"><dt>{label}</dt><dd>{children}</dd></div>

export const DeliverTo = ({ order }) => <dl><Row label="Deliver to"><b>{order.ship_name}</b> · {order.ship_phone}<br />{order.ship_address}</Row></dl>

// Các bước của một đơn hàng, từ lúc điền thông tin tới lúc nhận hàng. at: bước đang làm, bằng 5 là xong hết.
export const Journey = ({ at, notes = [] }) => (
  <ol className="journey" aria-label="Progress of your order">
    {['Details', 'Payment', 'Packing', 'On its way', 'Delivered'].map((name, i) => (
      <li key={name} className={i < at ? 'done' : i === at ? 'now' : undefined} aria-current={i === at ? 'step' : undefined}><strong>{name}</strong><span>{notes[i] ?? (i < at ? 'Done' : i === at ? 'Now' : 'Next')}</span></li>
    ))}
  </ol>
)

// Khung chung của đặt hàng, trả ETH và đơn hàng: tiêu đề, năm bước, khung nội dung bên trái, phiếu giấy bên phải.
export const Stage = ({ title, sub, at, notes, paper, children }) => (
  <main className="craft frame stage">
    <header><h1>{title}</h1><div className="stage-sub">{sub}</div></header>
    {at !== undefined && <Journey at={at} notes={notes} />}
    <div className="stage-cols"><div className="panel stage-main">{children}</div>{paper}</div>
  </main>
)
// items: món trong giỏ (price_usd_cents) hoặc món của đơn (unit_price_usd_cents, giá lúc đặt).
export const Receipt = ({ title, items, total, top, note, children }) => (
  <aside className="paper" aria-label={title}>
    <h2>{title}</h2>
    {top}
    <ul>{items.map((i) => (
      <li key={i.product_id}>
        <img src={i.image_url} alt="" style={{ objectPosition: detailsOf(i)?.focus }} />
        <span>{titleOf(i)}<small>{[detailsOf(i)?.village.name, `quantity ${i.quantity}`].filter(Boolean).join(', ')}</small></span>
        <span>{price((i.unit_price_usd_cents ?? i.price_usd_cents) * i.quantity)}</span>
      </li>
    ))}</ul>
    <dl><dt>Pieces</dt><dd>{price(total)}</dd><dt>Delivery</dt><dd>Included</dd></dl>
    <p className="paper-total"><span>Total</span><strong>{price(total)}</strong></p>
    {note && <p className="paper-note">{note}</p>}
    {children}
  </aside>
)

// state: done, now, lock, off, todo
export const Steps = ({ items, numbered }) => (
  <ol className="steps">
    {items.map(([state, title, detail], i) => (
      <li key={i} className={state}>
        <span className="dot" aria-hidden="true">{numbered ? i + 1 : state === 'done' ? '✓' : ''}</span>
        <div><strong>{title}</strong>{detail && <small>{detail}</small>}</div>
      </li>
    ))}
  </ol>
)

export function Loading({ error, retry }) {
  if (!error) return <p className="loading" role="status">Loading…</p>
  return (
    <Note tone="red">
      <h1 className="error-title">{error.message}</h1>
      {retry && <button type="button" className="ghost small" onClick={retry}>Try again</button>}
    </Note>
  )
}
export function Ago({ at }) {
  const now = useNow()
  return <>{hms(at / 1000)} ({Math.max(0, Math.round((now - at) / 1000))} s ago)</>
}
export const Tabs = ({ tabs, value, onChange, tone = '' }) => (
  <div className={`tabs ${tone}`} role="group" aria-label="Filter">
    {tabs.map(([key, label, count]) => (
      <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{label} ({count})</button>
    ))}
  </div>
)

// Đơn của những lần chạy trước của máy chủ. Chuỗi cũ không còn nên chỉ xem lại được.
export function PastOrders({ orders, merchant }) {
  if (!orders?.length) return null
  return (
    <section className="card past">
      <h2>Earlier orders</h2>
      <p className="hint">Saved records from before the local network last restarted. They are not part of the current balance.</p>
      <div className="scroll"><table className="list order-list">
        <thead><tr><th>Order</th><th>Items</th><th>Total</th><th>ETH amount</th><th>Status</th><th>{merchant ? 'Buyer · deliver to' : 'Deliver to'}</th></tr></thead>
        <tbody>{orders.map((o) => (
          <tr key={`${o.order_id}-${o.created_at}`}>
            <td><strong>#{o.order_id}</strong><small>{dayTime(o.created_at)}</small></td>
            <td className="wrap">{o.items.map((i) => i.name + (i.quantity > 1 ? ` × ${i.quantity}` : '')).join(', ')}</td>
            <td data-label="Total">{usd(o.total_usd_cents)}</td><td className="mono" data-label="ETH amount">{ethFull(o.amount_eth_wei)}</td>
            <td><Badge code={o.status} />{o.closed && <small>Closed when the network restarted</small>}{o.delivery_status && <small>{DELIVERY[o.delivery_status]}{o.carrier && ` · ${o.carrier} ${o.tracking_code}`}</small>}</td>
            <td className="wrap">{merchant && <>{o.email}<br /></>}{o.ship_name} · {o.ship_phone}<br />{o.ship_address}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </section>
  )
}
