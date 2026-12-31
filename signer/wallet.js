import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { HDKey } from '@scure/bip32'
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { Wallet, hexlify } from 'ethers'

// Ví của người bán. Chỉ chương trình trong thư mục signer/ và tools/setup.js được dùng tệp này;
// máy chủ web không bao giờ nạp nó.
export const WALLET_FILE = fileURLToPath(new URL('./wallet.env', import.meta.url))

export function openWallet(mnemonic) {
  if (!validateMnemonic(mnemonic, wordlist)) throw new Error('Cụm từ khôi phục không hợp lệ theo BIP39.')
  const account = HDKey.fromMasterSeed(mnemonicToSeedSync(mnemonic)).derive("m/44'/60'/0'")
  const external = account.deriveChild(0)
  return {
    xpub: account.publicExtendedKey,
    walletAt: (index, provider) => new Wallet(hexlify(external.deriveChild(index).privateKey), provider),
  }
}

export function readMnemonic(file = WALLET_FILE) {
  if (!existsSync(file)) throw new Error('Chưa có ví. Chạy "npm run setup" trước.')
  const found = readFileSync(file, 'utf8').match(/^MASTER_MNEMONIC="?([a-z ]+?)"?\s*$/m)
  if (!found) throw new Error('Tệp signer/wallet.env không có dòng MASTER_MNEMONIC.')
  return found[1].trim()
}

// Chỉ tạo khi chưa có, không bao giờ ghi đè: mất cụm từ là mất tiền ở mọi địa chỉ đơn.
export function createWalletFile(file = WALLET_FILE) {
  if (existsSync(file)) return false
  writeFileSync(file, `# Ví của người bán. Ai có 12 từ này thì lấy được tiền ở mọi địa chỉ đơn.\n# Không gửi cho ai, không chụp ảnh, không đưa lên GitHub. Chỉ dùng cho mạng thử.\nMASTER_MNEMONIC="${generateMnemonic(wordlist)}"\n`, { mode: 0o600, flag: 'wx' })
  return true
}
