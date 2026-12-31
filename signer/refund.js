import { spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { formatEther } from 'ethers'
import { prepareRefund } from './sign.js'
import { readMnemonic } from './wallet.js'

// Chương trình ký hoàn tiền, chạy tách khỏi web: npm run refund, hoặc bấm đúp refund.bat.
const rl = createInterface({ input: process.stdin, output: process.stdout })
const rpcUrl = process.env.RPC_URL || process.argv[2] || 'http://localhost:3000/rpc'
let plan
try {
  const mnemonic = readMnemonic()
  console.log(`\nVÍ KÝ HOÀN TIỀN - Nghề Làng\nMạng: ${rpcUrl}\n`)
  plan = await prepareRefund({
    mnemonic, rpcUrl, request: await rl.question('Dán dòng Refund request từ trang khoản ngoại lệ:\n> '),
    sentFile: fileURLToPath(new URL('./sent.json', import.meta.url)),
  })
  console.log(`
Khoản            ${plan.caseId}
Từ địa chỉ đơn   ${plan.from}  (index ${plan.index}, ví này sinh lại được đúng địa chỉ)
Hoàn về          ${plan.to}
Số phải hoàn     ${formatEther(plan.amount)} ETH
Phí gas          ${formatEther(plan.fee)} ETH
Khách nhận       ${formatEther(plan.value)} ETH
`)
  if ((await rl.question('Đối chiếu với trang web. Gõ YES để ký và gửi: ')).trim().toUpperCase() !== 'YES') {
    console.log('Đã hủy, chưa gửi gì.')
  } else {
    const hash = await plan.send()
    console.log(`\nĐã gửi. Mã giao dịch hoàn:\n${hash}`)
    if (process.platform === 'win32' && spawnSync('clip', { input: hash }).status === 0) console.log('(đã chép vào bộ nhớ tạm)')
    console.log('Dán mã này vào ô "Refund tx hash" trên web rồi bấm "Check on chain and record".')
  }
} catch (error) {
  console.error(`\n${error.message}`)
  process.exitCode = 1
} finally {
  plan?.close()
  rl.close()
}
