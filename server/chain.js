import { JsonRpcProvider, Network, Transaction, Wallet, keccak256 } from 'ethers'
import { network } from 'hardhat'

const hex = (n) => '0x' + BigInt(n).toString(16)
const KEEP_SNAPSHOTS = 150

// ethers gọi thẳng vào Hardhat trong cùng tiến trình, không qua HTTP.
class InProcessProvider extends JsonRpcProvider {
  constructor(request, chainId) {
    super('http://in-process', chainId, { staticNetwork: Network.from(chainId), batchMaxCount: 1, cacheTimeout: -1 })
    this.request = request
  }
  send(method, params) {
    return this.request(method, params)
  }
}

export async function startChain({ chainId, blockTimeMs }) {
  const funder = Wallet.createRandom()
  const connection = await network.create({
    override: {
      chainId,
      accounts: [{ privateKey: funder.privateKey, balance: (10n ** 27n).toString() }],
    },
  })
  const rpc = (method, params = []) => connection.provider.request({ method, params })
  const provider = new InProcessProvider(rpc, chainId)

  // Mọi thao tác ghi (đào block, nhận giao dịch, giả lập reorg) xếp hàng ở đây.
  let tail = Promise.resolve()
  const exclusive = (fn) => {
    const result = tail.then(fn)
    tail = result.catch(() => {})
    return result
  }

  const rawByHash = new Map() // tx hash -> giao dịch đã ký, để đưa lại vào nhánh mới sau reorg
  const snapshots = new Map() // số block -> id ảnh chụp ngay sau khi đào block đó
  const height = async () => Number(await rpc('eth_blockNumber'))

  async function snapshot() {
    const n = await height()
    snapshots.set(n, await rpc('evm_snapshot'))
    for (const old of snapshots.keys()) {
      if (old > n - KEEP_SNAPSHOTS) break
      snapshots.delete(old)
    }
  }
  // Đặt giờ block tường minh. Nếu để Hardhat tự tính, mỗi lần evm_revert đồng hồ chuỗi lệch
  // thêm về tương lai và đơn trả đúng hạn sẽ bị coi là muộn.
  async function mineOne({ catchUp = false } = {}) {
    const previous = Number((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp)
    const now = Math.floor(Date.now() / 1000)
    await rpc('evm_mine', [catchUp ? previous + 1 : Math.max(previous + 1, now)])
    await snapshot()
  }
  await mineOne()

  const sendRaw = (raw) =>
    exclusive(async () => {
      const hash = await rpc('eth_sendRawTransaction', [raw])
      rawByHash.set(hash, raw)
      if (rawByHash.size > 5000) rawByHash.delete(rawByHash.keys().next().value)
      return hash
    })

  // Ví giữ ETH của mạng local: đóng vai vòi cấp ETH thử và ví nóng của sàn.
  let nextNonce = 0
  let funderTail = Promise.resolve()
  const sendFromFunder = ({ to = null, value = 0n, data = '0x', gasLimit = 21_000n }) => {
    const result = funderTail.then(async () => {
      const gasPrice = (BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).baseFeePerGas) * 2n) + 10n ** 9n
      const raw = await funder.signTransaction({ type: 0, chainId, nonce: nextNonce, to, value, data, gasLimit, gasPrice })
      const hash = await sendRaw(raw)
      nextNonce += 1
      return hash
    })
    funderTail = result.catch(() => {})
    return result
  }

  // Hợp đồng tối giản: nhận ETH rồi chuyển tiếp tới địa chỉ nằm trong calldata.
  // Dùng để tạo giao dịch nội bộ, loại mà lọc theo trường "to" không nhìn thấy.
  let forwarder = null
  async function sendViaContract(to, value) {
    if (!forwarder) {
      const hash = await sendFromFunder({ data: '0x695f5f5f5f345f355af1005f52600a6016f3', gasLimit: 200_000n })
      const receipt = await provider.waitForTransaction(hash, 1, 30_000)
      forwarder = receipt.contractAddress
    }
    return sendFromFunder({ to: forwarder, value, data: '0x' + to.slice(2).padStart(64, '0'), gasLimit: 100_000n })
  }

  // Giao dịch bị loại do chính ví này gửi: thay bằng giao dịch khác cùng nonce, đúng kiểu
  // double-spend, để các giao dịch sau của ví này không bị kẹt vì hổng nonce.
  async function replaceIfOurs(hash) {
    const lost = Transaction.from(rawByHash.get(hash))
    if (lost.from !== funder.address) return
    const raw = await funder.signTransaction({
      type: 0, chainId, nonce: lost.nonce, to: funder.address, value: 0n, gasLimit: 21_000n, gasPrice: lost.gasPrice,
    })
    const replacement = await rpc('eth_sendRawTransaction', [raw])
    rawByHash.set(replacement, raw)
  }

  // Giả lập reorg: quay chuỗi về trước block chứa giao dịch, dựng nhánh mới dài hơn nhánh cũ,
  // rồi đưa mọi giao dịch bị loại vào nhánh mới (trừ giao dịch bị "double-spend" nếu dropTarget).
  const simulateReorg = (txHash, { dropTarget = false } = {}) =>
    exclusive(async () => {
      const receipt = await rpc('eth_getTransactionReceipt', [txHash])
      if (!receipt) throw new Error('The transaction is no longer on the chain.')
      const fork = Number(receipt.blockNumber) - 1
      const snapshotId = snapshots.get(fork)
      const oldHead = await height()
      if (!snapshotId) throw new Error('This block is too deep for a simulated reorg.')

      const orphaned = []
      for (let n = fork + 1; n <= oldHead; n++) {
        const block = await rpc('eth_getBlockByNumber', [hex(n), false])
        orphaned.push(...block.transactions)
      }
      await rpc('evm_revert', [snapshotId])
      for (const n of snapshots.keys()) if (n >= fork) snapshots.delete(n)
      await snapshot()
      for (let n = fork; n < oldHead; n++) await mineOne({ catchUp: true })
      for (const hash of orphaned) {
        if (dropTarget && hash === txHash) {
          await replaceIfOurs(hash)
          continue
        }
        const raw = rawByHash.get(hash)
        if (!raw) continue
        // Ví vừa được cấp ETH trong chính đoạn bị thay: phải đào giao dịch cấp trước thì nút mới nhận giao dịch sau.
        await rpc('eth_sendRawTransaction', [raw]).catch(async () => {
          await mineOne({ catchUp: true })
          await rpc('eth_sendRawTransaction', [raw]).catch(() => {})
        })
      }
      await mineOne()
      return { fork, oldHead, newHead: await height(), orphanedBlocks: oldHead - fork }
    })

  const timer = setInterval(() => {
    exclusive(() => mineOne()).catch((error) => console.error('Lỗi khi đào block:', error.message))
  }, blockTimeMs)

  return {
    provider,
    rpc,
    sendRaw: (raw) => {
      const tx = Transaction.from(raw)
      if (tx.chainId !== BigInt(chainId)) throw new Error(`Wrong chainId, this network uses ${chainId}.`)
      if (keccak256(raw) !== tx.hash) throw new Error('Invalid transaction.')
      return sendRaw(raw)
    },
    sendFromFunder,
    sendViaContract,
    simulateReorg,
    async stop() {
      clearInterval(timer)
      await tail
      await connection.close()
    },
  }
}
