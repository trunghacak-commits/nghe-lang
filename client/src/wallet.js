import { JsonRpcProvider, Wallet, toQuantity } from 'ethers'
import { api } from './api.js'

const KEY = 'local-wallet-key'
export const rpcUrl = () => `${location.origin}/rpc`

let provider
export const getProvider = (chainId) =>
  (provider ??= new JsonRpcProvider(rpcUrl(), chainId, { staticNetwork: true, cacheTimeout: -1, pollingInterval: 2000 }))

// Ví thử của trình duyệt, đóng vai ví tự quản lý. Chỉ dùng trên mạng local.
export function localWallet(chainId) {
  let key = localStorage.getItem(KEY)
  if (!/^0x[0-9a-f]{64}$/.test(key ?? '')) {
    key = Wallet.createRandom().privateKey
    localStorage.setItem(KEY, key)
  }
  return new Wallet(key, getProvider(chainId))
}

export async function fund(address, chainId) {
  const { txHash } = await api('/network/faucet', { address })
  await getProvider(chainId).waitForTransaction(txHash, 1, 20_000)
}

// Trả bằng ví thử: tự nạp ETH thử nếu ví chưa đủ, rồi ký và gửi ngay trong trình duyệt.
export async function payFromLocalWallet(to, wei, chainId) {
  const wallet = localWallet(chainId)
  const reserve = 10n ** 16n
  for (let i = 0; i < 20 && (await wallet.provider.getBalance(wallet.address)) < BigInt(wei) + reserve; i++) await fund(wallet.address, chainId)
  return (await wallet.sendTransaction({ to, value: BigInt(wei) })).hash
}

const fail = (message, code) => { throw Object.assign(new Error(message), { code }) }

// Các trạng thái lỗi (a) đến (d) của W4: chưa cài, sai mạng, từ chối ký, không đủ ETH.
export async function payWithMetaMask(order, chainId) {
  const { ethereum } = window
  if (!ethereum) fail('MetaMask was not found in this browser. Pay from any other wallet: scan the QR or copy the address and amount.', 'MISSING')
  const wanted = toQuantity(chainId)
  try {
    const [from] = await ethereum.request({ method: 'eth_requestAccounts' })
    if ((await ethereum.request({ method: 'eth_chainId' })) !== wanted) {
      try {
        await ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: wanted }] })
      } catch (error) {
        if (error.code === 4001) throw error
        await ethereum.request({
          method: 'wallet_addEthereumChain',
          params: [{ chainId: wanted, chainName: 'Hardhat Local (Nghề Làng)', rpcUrls: [rpcUrl()], nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 } }],
        })
      }
      if ((await ethereum.request({ method: 'eth_chainId' })) !== wanted) fail(`Your wallet is on another network. Switch to Hardhat Local (${chainId}) and try again.`)
    }
    // Đọc số dư từ chính máy chủ này để biết MetaMask có trỏ đúng mạng local không.
    const balance = await getProvider(chainId).getBalance(from)
    if (balance <= BigInt(order.amount_eth_wei)) fail('MetaMask: insufficient funds for amount + gas fee. Nothing was sent; the order is unchanged.', { needsFunds: from })
    return await ethereum.request({
      method: 'eth_sendTransaction',
      params: [{ from, to: order.address, value: toQuantity(BigInt(order.amount_eth_wei)) }],
    })
  } catch (error) {
    if (error.code === 4001) fail('You rejected the request in MetaMask. Nothing was sent; the order is unchanged.')
    if (error.code === -32002) fail('MetaMask is waiting for your answer to an earlier request. Open MetaMask to continue.')
    throw error
  }
}
