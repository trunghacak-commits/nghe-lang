import { HDKey } from '@scure/bip32'
import { computeAddress, hexlify } from 'ethers'

export const ACCOUNT_PATH = "m/44'/60'/0'"

// Máy chủ chỉ có xpub của tài khoản: tính được mọi địa chỉ nhận tiền nhưng không ký được giao dịch.
// Mnemonic và việc ký hoàn tiền nằm ở thư mục signer/, chạy thành chương trình riêng.
export function createAddressService(xpub) {
  if (!xpub) throw new Error('Thiếu MERCHANT_XPUB. Chạy "npm run setup" để tạo ví và điền xpub vào .env.')
  let account
  try { account = HDKey.fromExtendedKey(xpub) } catch { throw new Error('MERCHANT_XPUB không đúng định dạng xpub theo BIP32.') }
  if (account.privateKey) throw new Error('Máy chủ chỉ được nhận xpub, không nhận xprv.')
  if (account.depth !== 3) throw new Error(`MERCHANT_XPUB phải là khóa cấp tài khoản ${ACCOUNT_PATH}.`)
  const external = account.deriveChild(0)
  return {
    addressAt: (index) => computeAddress(hexlify(external.deriveChild(index).publicKey)),
    pathAt: (index) => `${ACCOUNT_PATH}/0/${index}`,
  }
}
