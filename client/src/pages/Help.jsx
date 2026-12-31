import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api.js'
import { CARE } from '../details.js'
import { telegramName } from '../format.js'
import { useStore } from '../store.jsx'

// Nguồn ảnh đang dùng trong client/public, chép từ docs/photos.md. [tác giả, mã ảnh trên Pexels, dùng ở đâu]
const PHOTOS = [
  ['Sóc Năng Động', 36462130, 'home page'], ['Lucas Tran', 27850849, 'Bát Tràng workshop'], ['Quang Nguyen Vinh', 33326532, 'Vạn Phúc'],
  ['icon0 com', 1313656, 'Hạ Thái'], ['Bence Szemerey', 6804260, 'Ngũ Xã'], ['Tahir Xəlfəquliyev', 35645699, 'Chuyên Mỹ'],
  ['Alexander Mass', 39872255, 'Quất Động'], ['HOANG LONG', 32403975, 'Phú Vinh'], ['Vietnam Hidden Light', 28305526, 'weavers in a courtyard'],
  ['曾小米', 8479191, 'crackle-glaze vase, placed on the workshop photo'], ['YI REN', 29423155, 'blue-and-white vase'], ['Arezu Sajadi', 34217384, 'lacquer box'],
  ['Travel with Lenses', 35042573, 'tea tray'], ['kaboompics', 4863035, 'silk'], ['Đậu Photograph', 30947452, 'rattan basket'],
  ['Nanda Mends', 38545075, 'jewellery box'], ['Mahmoud Atashi', 17860008, 'incense burner'],
]

export function Help() {
  const { config, me } = useStore()
  const [link, setLink] = useState(null)
  // Đã đăng nhập thì bot nhận ra khách và cho xem đơn của họ.
  useEffect(() => {
    if (me.buyer) api('/support-link').then((r) => setLink(r.url), () => {})
    else setLink(null)
  }, [me.buyer])
  const url = link ?? config.telegramUrl
  return (
    <main className="craft frame help">
      <header><h1>Help</h1></header>
      <div>
        <section className="panel" id="telegram">
          <h2>Contact us on Telegram</h2>
          <p>Our support bot answers questions about paying, late or wrong amounts and refunds, and shows the status of your orders. If it cannot solve your problem, it connects you to a person.</p>
          {url
            ? <div className="telegram">
                <div className="qr"><QRCodeSVG value={url} size={148} fgColor="#241812" title="Telegram QR code" /></div>
                <div><p>Scan the code, or open the chat on this device.</p><a className="btn" href={url} target="_blank" rel="noreferrer">Message {telegramName(config.telegramUrl)}</a>
                  <p>{me.buyer ? 'This link is yours only and works for one hour. Do not share it.' : <><Link to="/login" state={{ from: '/help' }}>Log in</Link> first if you want the bot to show your orders.</>}</p></div>
              </div>
            : <p className="arrival">Telegram support is not available right now. Please try again later.</p>}
          <p className="arrival"><b>We never ask for your seed phrase, private key, password or OTP.</b> Refund addresses are only accepted on this site, after you log in.</p>
        </section>
        <section className="panel" id="paying">
          <h2>Paying with ETH</h2>
          <p>The ETH amount is fixed for {config.windowSec / 60} minutes when you place the order. You pay an address made only for that order, and we pack after {config.required} block confirmations.</p>
          <dl>
            <div><dt>Too low</dt><dd>No top-up. The full amount is refunded after {config.required} confirmations.</dd></div>
            <div><dt>Too high</dt><dd>The order goes ahead. Only the excess is refunded.</dd></div>
            <div><dt>Too late</dt><dd>Held for review. You choose to keep the order, cancel it or change the product.</dd></div>
            <div><dt>Network fee</dt><dd>Deducted from every refund.</dd></div>
          </dl>
        </section>
      </div>
      <div>
        <section className="panel" id="delivery">
          <h2>Delivery</h2>
          <p>1–2 days in Hanoi, 3–5 days elsewhere in Vietnam. Delivery is included in the price. Once your payment is confirmed, <Link to="/orders">your order page</Link> shows when we pack it, the carrier and the parcel number.</p>
        </section>
        <section className="panel" id="exchanges">
          <h2>Exchanges</h2>
          <p>If a piece arrives broken, send us a photo on Telegram within 7 days of delivery and we exchange it.</p>
        </section>
        <section className="panel" id="care">
          <h2>Care for each material</h2>
          <dl>{CARE.map(([material, care]) => <div key={material}><dt>{material}</dt><dd>{care}</dd></div>)}</dl>
        </section>
        <section className="panel" id="photos">
          <h2>Photo credits</h2>
          <p>Photos are for illustration and may not show pieces from the village named. Sizes and weights are sample figures. From Pexels: {PHOTOS.map(([name, id, use], i) => <span key={id}>{i > 0 && ', '}<a href={`https://www.pexels.com/photo/${id}/`} target="_blank" rel="noreferrer">{name}</a> ({use})</span>)}. The embroidery photo is from Unsplash. Bronze drum: Bình Giang, Wikimedia Commons. Photos on <Link to="/story">Our story</Link> are credited at the end of that page.</p>
        </section>
      </div>
    </main>
  )
}
