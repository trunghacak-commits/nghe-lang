import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

// Chuỗi Hardhat và CSDL được tạo lại mỗi lần khởi động, nhưng index đã cấp thì không bao giờ được dùng lại (BR01).
// Vì vậy index và số đơn kế tiếp nằm ở một tệp riêng. Đổi sang ví khác thì index đếm lại từ 0.
export function createCounter(path, xpub) {
  const wallet = xpub.slice(-16)
  let saved = {}
  if (path) try { saved = JSON.parse(readFileSync(path, 'utf8')) } catch { /* lần chạy đầu */ }
  const whole = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0)
  return {
    nextIndex: saved.wallet === wallet ? whole(saved.nextIndex) : 0,
    lastOrderId: whole(saved.lastOrderId),
    save(index, orderId) {
      if (!path) return
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, JSON.stringify({ wallet, nextIndex: index + 1, lastOrderId: orderId }))
    },
  }
}
