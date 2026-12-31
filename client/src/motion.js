import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router-dom'

// Chuyển động bật sẵn, kể cả khi máy đã tắt hiệu ứng (Windows hay tắt để chạy nhẹ):
// chủ trang muốn người xem thấy nó. Nút tắt nằm ở cuối mọi trang.
const root = document.documentElement
const saved = localStorage.getItem('animations')
root.dataset.motion = saved ?? 'on'

export const motionOn = () => root.dataset.motion === 'on'
const listeners = new Set()
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }
export function useMotion() {
  const on = useSyncExternalStore(subscribe, motionOn)
  const toggle = () => {
    root.dataset.motion = on ? 'off' : 'on'
    localStorage.setItem('animations', root.dataset.motion)
    listeners.forEach((fn) => fn())
  }
  return [on, toggle]
}

// Ảnh sản phẩm bay vào nút giỏ hàng.
export function flyToCart(img) {
  const cart = document.querySelector('.cart-link')
  if (!img || !cart || !motionOn()) return
  const from = img.getBoundingClientRect()
  const to = cart.getBoundingClientRect()
  if (to.bottom < 0) return // trên điện thoại, giỏ đã cuộn khỏi màn hình
  const ghost = img.cloneNode()
  ghost.className = 'flying'
  Object.assign(ghost.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` })
  document.body.append(ghost)
  const dx = to.left + to.width / 2 - from.left - from.width / 2
  const dy = to.top + to.height / 2 - from.top - from.height / 2
  const flight = ghost.animate([
    { transform: 'none', opacity: 1, borderRadius: '14px' },
    { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 90}px) scale(0.45) rotate(-8deg)`, opacity: 1, borderRadius: '50%', offset: 0.5 },
    { transform: `translate(${dx}px, ${dy}px) scale(0.06) rotate(12deg)`, opacity: 0.4, borderRadius: '50%' },
  ], { duration: 750, easing: 'cubic-bezier(0.45, 0.05, 0.4, 1)' })
  flight.onfinish = () => ghost.remove()
  flight.oncancel = () => ghost.remove()
}

// Mở trang chi tiết: chính tấm ảnh vừa bấm lớn dần thành ảnh của trang mới.
export function useMorph() {
  const navigate = useNavigate()
  return (e, img, to) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return // mở thẻ mới như thường
    e.preventDefault()
    if (!img || !document.startViewTransition || !motionOn()) return navigate(to)
    // Mỗi lúc chỉ một ảnh được mang tên này: từ trang chi tiết sang món khác thì ảnh cũ phải nhường.
    const old = document.querySelector('.piece-photo')
    if (old) old.style.viewTransitionName = 'none'
    img.style.viewTransitionName = 'product-photo'
    const change = document.startViewTransition(async () => {
      navigate(to)
      for (let i = 0; i < 40 && !document.querySelector(`[data-page="${to}"]`); i++) await new Promise((done) => setTimeout(done, 10))
      img.style.viewTransitionName = ''
    })
    change.ready.catch(() => {})
  }
}

// Số đếm dần tới giá trị mới, cùng nhịp với thanh xác nhận.
export function useCount(target, ms = 900) {
  const [shown, setShown] = useState(target)
  const last = useRef(target)
  useEffect(() => {
    const from = last.current
    if (from === target) return
    if (!motionOn()) { last.current = target; setShown(target); return }
    const start = performance.now()
    let frame
    const tick = (now) => {
      const t = Math.min(1, Math.max(0, now - start) / ms)
      last.current = Math.round(from + (target - from) * (1 - (1 - t) ** 3))
      setShown(last.current)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, ms])
  return shown
}
