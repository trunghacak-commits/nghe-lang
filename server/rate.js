// Nguồn giá công khai, không cần API key. Hỏi lần lượt, nguồn nào trả lời đúng thì dùng.
const SOURCES = [
  ['Coinbase', 'https://api.coinbase.com/v2/prices/ETH-USD/spot', (b) => b.data.amount],
  ['Kraken', 'https://api.kraken.com/0/public/Ticker?pair=ETHUSD', (b) => Object.values(b.result)[0].c[0]],
  // Gói không key của CoinGecko hay trả HTTP 429 cho máy chủ dùng chung IP như Render nên để cuối.
  ['CoinGecko', 'https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd', (b) => b.ethereum.usd],
]

export function createRateService({ fallbackRateCents, rateCacheMs, fetchImpl = fetch }) {
  let last = null // { cents, source, provider, at }
  let pending = null

  async function refresh() {
    for (const [provider, url, read] of SOURCES) {
      try {
        const response = await fetchImpl(url, { signal: AbortSignal.timeout(3000) })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const cents = Math.round(Number(read(await response.json())) * 100)
        if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error('giá trả về không hợp lệ')
        if (last?.provider !== provider) console.log(`Tỷ giá lấy từ ${provider}: 1 ETH = ${cents / 100} USD`)
        return (last = { cents, source: 'API', provider, at: Date.now() })
      } catch (error) {
        console.warn(`Không lấy được tỷ giá từ ${provider}: ${error.message}`)
      }
    }
    console.warn('Mọi nguồn tỷ giá đều lỗi, dùng tỷ giá dự phòng.')
    return (last = { cents: fallbackRateCents, source: 'FALLBACK', provider: null, at: Date.now() })
  }

  return {
    get() {
      if (last && Date.now() - last.at < rateCacheMs) return Promise.resolve(last)
      pending ??= refresh().finally(() => (pending = null))
      return pending
    },
  }
}

// Làm tròn lên để Shop không bao giờ nhận thiếu 1 wei.
export function centsToWei(totalCents, rateCents) {
  const n = BigInt(totalCents) * 10n ** 18n
  const d = BigInt(rateCents)
  return (n + d - 1n) / d
}
