import { existsSync } from 'node:fs'

if (existsSync('.env')) process.loadEnvFile('.env') // phải nạp trước config.js
const { start } = await import('./start.js')

if (process.env.MASTER_MNEMONIC) console.warn('Máy chủ không dùng MASTER_MNEMONIC nữa. Hãy xóa nó khỏi cấu hình của máy chủ, chỉ để ở ví ký.')
let app
try {
  app = await start({ counterPath: process.env.COUNTER_PATH || 'data/counter.json' })
} catch (error) {
  console.error('Không khởi động được:', error.code === 'EADDRINUSE' ? `cổng ${error.port} đang có chương trình khác dùng.` : error.message)
  process.exit(1)
}
console.log(`Shop chạy ở http://localhost:${app.server.address().port} (chainId ${app.config.chainId}, ${app.config.requiredConfirmations} xác nhận)`)

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => app.stop().finally(() => process.exit(0)))
}
