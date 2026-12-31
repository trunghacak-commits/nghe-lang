import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createWalletFile, openWallet, readMnemonic } from '../signer/wallet.js'

// Chạy lần đầu: tạo ví ở signer/wallet.env, rồi chỉ chép xpub sang .env của máy chủ. Chạy lại không đổi gì.
const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 13) || major >= 25) {
  console.error(`Cần Node.js 22.13 đến 24, máy đang có ${process.versions.node}.`)
  process.exit(1)
}
if (createWalletFile()) console.log('Đã tạo ví mới ở signer/wallet.env. Giữ kín tệp này, không đưa lên GitHub.')
const { xpub } = openWallet(readMnemonic())

const ENV = '.env'
if (!existsSync(ENV)) {
  writeFileSync(ENV, `# Cấu hình của máy chủ web. Không để cụm từ khôi phục hay khóa riêng ở đây.
MERCHANT_XPUB=${xpub}
MERCHANT_EMAIL=owner@moclam.local
MERCHANT_PASSWORD=${randomBytes(9).toString('base64url')}

# Tài khoản khách tạo sẵn cho buổi demo, bỏ trống thì khách tự đăng ký.
BUYER_EMAIL=
BUYER_PASSWORD=

# Thông số nghiệp vụ
REQUIRED_CONFIRMATIONS=40
PAYMENT_WINDOW_SECONDS=900
WATCHER_INTERVAL_MS=10000
BLOCK_TIME_MS=1000

# Dịch vụ ngoài, bỏ trống thì tắt
MAIL_URL=
TELEGRAM_URL=
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
SUPABASE_URL=
SUPABASE_SECRET_KEY=
`)
  console.log('Đã tạo .env. Email và mật khẩu của người bán nằm trong tệp này.')
} else {
  const text = readFileSync(ENV, 'utf8')
  const current = text.match(/^MERCHANT_XPUB=(.*)$/m)?.[1].trim()
  if (!current) {
    writeFileSync(ENV, /^MERCHANT_XPUB=/m.test(text) ? text.replace(/^MERCHANT_XPUB=.*$/m, `MERCHANT_XPUB=${xpub}`) : `MERCHANT_XPUB=${xpub}\n${text}`)
    console.log('Đã điền MERCHANT_XPUB vào .env.')
  } else if (current !== xpub) {
    console.warn('CẢNH BÁO: MERCHANT_XPUB trong .env không khớp với ví ở signer/wallet.env. Ví này sẽ không ký hoàn được.')
  }
}
if (process.argv.includes('--xpub')) console.log(`\nMERCHANT_XPUB để điền trên Render:\n${xpub}`)
