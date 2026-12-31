import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { api } from './api.js'
import { nextQuantity } from './catalog.js'
import { Loading } from './ui.jsx'

const Store = createContext(null)
export const useStore = () => useContext(Store)

const readCart = () => {
  try {
    const saved = JSON.parse(localStorage.getItem('cart') || '{}')
    return Object.fromEntries(Object.entries(saved).filter(([, q]) => Number.isInteger(q) && q > 0 && q < 100))
  } catch { return {} }
}

export function StoreProvider({ children }) {
  const [cart, setCart] = useState(readCart) // giỏ chỉ lưu ở trình duyệt
  const [me, setMe] = useState(null)
  const [products, setProducts] = useState(null)
  const [config, setConfig] = useState(null)
  const [error, setError] = useState(null)
  const [expired, setExpired] = useState(false)

  const load = async () => {
    setError(null)
    try {
      const [m, p, c] = await Promise.all([api('/me'), api('/products'), api('/config')])
      setMe(m); setProducts(p); setConfig(c)
    } catch (e) { setError(e) }
  }
  useEffect(() => { load() }, [])
  // Phiên hết hạn giữa chừng: đọc lại phiên để các trang cần đăng nhập tự chuyển về trang đăng nhập.
  useEffect(() => {
    const onExpired = () => { setExpired(true); api('/me').then(setMe, () => {}) }
    window.addEventListener('session-expired', onExpired)
    return () => window.removeEventListener('session-expired', onExpired)
  }, [])
  useEffect(() => { localStorage.setItem('cart', JSON.stringify(cart)) }, [cart])

  const value = useMemo(() => {
    const lines = (products ?? []).filter((p) => cart[p.product_id]).map((p) => ({ ...p, quantity: cart[p.product_id] }))
    return {
      cart, setCart, me, expired, products, config, lines,
      count: lines.reduce((n, l) => n + l.quantity, 0),
      total: lines.reduce((n, l) => n + l.quantity * l.price_usd_cents, 0),
      setQuantity: (id, q) => setCart((c) => {
        const available = (products ?? []).find((p) => p.product_id === id)?.available ?? 0
        const next = { ...c, [id]: nextQuantity(c[id] ?? 0, q, available) }
        if (!(next[id] > 0)) delete next[id]
        return next
      }),
      reloadProducts: () => api('/products').then(setProducts, () => {}),
      reloadMe: async () => { setMe(await api('/me')); setExpired(false) },
    }
  }, [cart, me, products, config, expired])

  if (!me || !products || !config) return <main className="page"><Loading error={error} retry={load} /></main>
  return <Store.Provider value={value}>{children}</Store.Provider>
}

export function RequireBuyer({ children }) {
  const { me } = useStore()
  const { pathname } = useLocation()
  return me.buyer ? children : <Navigate to="/login" state={{ from: pathname }} replace />
}
export function RequireMerchant({ children }) {
  const { me } = useStore()
  const { pathname } = useLocation()
  return me.merchant ? children : <Navigate to="/merchant/login" state={{ from: pathname }} replace />
}
