import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { JsonRpcProvider, formatEther, getAddress } from 'ethers'
import { openWallet } from './wallet.js'

const GAS = 21_000n

// Đọc dòng "refund:chainId:mã khoản:index:địa chỉ đơn:địa chỉ hoàn:số wei" chép từ trang khoản ngoại lệ.
export function parseRequest(text) {
  const m = String(text).trim().match(/^refund:(\d+):(C\d+):(\d+):(0x[0-9a-fA-F]{40}):(0x[0-9a-fA-F]{40}):(\d+)$/)
  if (!m) throw new Error('Dòng yêu cầu hoàn không đúng. Bấm Copy ở mục Refund request rồi dán lại nguyên dòng.')
  return { chainId: Number(m[1]), caseId: m[2], index: Number(m[3]), from: getAddress(m[4]), to: getAddress(m[5]), amount: BigInt(m[6]) }
}

// Ví ký không tin máy chủ: tự sinh lại địa chỉ từ index, tự đọc số dư và mạng, rồi mới lập giao dịch.
export async function prepareRefund({ mnemonic, request, rpcUrl, sentFile = null }) {
  const r = typeof request === 'string' ? parseRequest(request) : request
  const provider = new JsonRpcProvider(rpcUrl, r.chainId, { staticNetwork: true, cacheTimeout: -1, pollingInterval: 500 })
  try {
    const chainId = Number(await provider.send('eth_chainId', []).catch(() => { throw new Error(`Không nối được mạng ở ${rpcUrl}. Web đã chạy chưa?`) }))
    if (chainId !== r.chainId) throw new Error(`Yêu cầu này cho mạng ${r.chainId}, nhưng đang nối tới mạng ${chainId}.`)
    const wallet = openWallet(mnemonic).walletAt(r.index, provider)
    if (wallet.address !== r.from) throw new Error(`Địa chỉ đơn không phải địa chỉ số ${r.index} của ví này. Không ký.`)
    if (r.to === r.from) throw new Error('Địa chỉ hoàn trùng với địa chỉ đơn. Không ký.')
    if ((await provider.getCode(r.to)) !== '0x') throw new Error('Địa chỉ hoàn là hợp đồng, không phải ví thường. Không ký.')

    // Chạy lại cùng một yêu cầu không được gửi tiền lần hai. Khóa có mã block 0 vì chuỗi thử được tạo mới mỗi lần khởi động.
    const key = `${(await provider.getBlock(0)).hash}:${r.caseId}`
    const sent = sentFile && existsSync(sentFile) ? JSON.parse(readFileSync(sentFile, 'utf8')) : {}
    if (sent[key] && (await provider.getTransaction(sent[key]))) {
      throw Object.assign(new Error(`Khoản ${r.caseId} đã được gửi hoàn trước đó. Mã giao dịch: ${sent[key]}`), { txHash: sent[key] })
    }

    const gasPrice = (await provider.getBlock('latest')).baseFeePerGas * 2n + 10n ** 9n
    const fee = GAS * gasPrice
    const value = r.amount - fee
    const balance = await provider.getBalance(r.from)
    if (value <= 0n) throw new Error('Số phải hoàn không lớn hơn phí gas. Không ký.')
    if (balance < r.amount) throw new Error(`Địa chỉ đơn chỉ còn ${formatEther(balance)} ETH, ít hơn số phải hoàn. Không ký.`)
    return {
      ...r, fee, value, balance,
      async send() {
        const nonce = await provider.getTransactionCount(r.from, 'pending')
        const tx = await wallet.sendTransaction({ type: 0, chainId, nonce, to: r.to, value, gasLimit: GAS, gasPrice })
        if (sentFile) writeFileSync(sentFile, JSON.stringify({ ...sent, [key]: tx.hash }, null, 2))
        await tx.wait(1, 60_000)
        return tx.hash
      },
      close: () => provider.destroy(),
    }
  } catch (error) {
    provider.destroy()
    throw error
  }
}
