import { useState } from 'react'
import { api, useAction, usePoll } from '../api.js'
import { SOURCE, block, eth6, short, usd } from '../format.js'
import { useStore } from '../store.jsx'
import { Badge, ErrorLine, Loading, Note } from '../ui.jsx'
import { localWallet, payFromLocalWallet } from '../wallet.js'

// Đóng vai ví của khách và mạng lưới trên mạng local. Chỉ chủ shop thấy.
export function Simulator() {
  const { data, error, refresh } = usePoll('/merchant/simulator', 3)
  const [picked, setPicked] = useState(null)
  if (!data) return <main className="page"><Loading error={error} retry={refresh} /></main>
  const order = data.orders.find((o) => o.order_id === picked) ?? data.orders[0]
  return (
    <main className="page">
      <div className="title"><h1>Simulator</h1><span className="aside">{error && 'Connection lost. '}Hardhat Local is at block <b key={data.height} className="tick">{block(data.height)}</b></span></div>
      <Note>Send a payment or trigger a network event for any order, then watch how the system reacts. Buyers never see this page.</Note>
      {order ? <>
        <section className="card scroll"><table className="list">
          <thead><tr><th>Order</th><th>Buyer</th><th>Total</th><th>Paying from</th><th>Status</th></tr></thead>
          <tbody>{data.orders.map((o) => (
            <tr key={o.order_id} className={o === order ? 'picked' : ''}>
              <td><button type="button" className="text" aria-pressed={o === order} onClick={() => setPicked(o.order_id)}>#{o.order_id}</button></td>
              <td>{o.email}</td><td>{usd(o.total_usd_cents)}</td><td>{SOURCE[o.payment_source_type][2]}</td><td><Badge code={o.status} raw /></td>
            </tr>
          ))}</tbody>
        </table></section>
        <Actions key={order.order_id} order={order} onChange={refresh} />
      </> : <section className="card empty"><p>No orders yet. Place an order in the shop, then come back here.</p></section>}
    </main>
  )
}

function Actions({ order, onChange }) {
  const { config } = useStore()
  const [contract, setContract] = useState(false)
  const [message, setMessage] = useState('')
  const { busy, error, run } = useAction()
  const exchange = order.payment_source_type !== 'METAMASK_SELF_CUSTODY'
  const due = BigInt(order.amount_eth_wei)
  const confirming = order.transactions.some((t) => t.chain_status === 'CONFIRMING')

  const act = (name, fn) => run(name, async () => { setMessage(''); setMessage(await fn()); onChange() })
  const pay = (name, wei) => act(name, async () => {
    const hash = exchange
      ? (await api('/merchant/simulator/exchange-withdraw', { to: order.address, amountWei: wei.toString(), viaContract: contract })).txHash
      : await payFromLocalWallet(order.address, wei, config.chainId)
    return `Sent ${eth6(wei)} ETH, tx ${short(hash)}. The watcher scans every ${config.watcherSec} s.`
  })
  const reorg = (mode) => act(mode, async () => {
    const r = await api(`/merchant/simulator/orders/${order.order_id}/reorg`, { mode })
    return `Replaced the last ${r.orphanedBlocks} blocks with a new branch; the chain is now at block ${block(r.newHead)}. The watcher will notice on its next scan.`
  })
  const expire = () => act('expire', async () => {
    await api(`/merchant/simulator/orders/${order.order_id}/expire`, {})
    return 'Skipped past the payment deadline. A payment sent now is a late payment.'
  })
  const button = (name, label, onClick, disabled) => (
    <button type="button" className="ghost small" disabled={!!busy || disabled} onClick={onClick}>{busy === name ? 'Working…' : label}</button>
  )
  return (
    <section className="sim" aria-labelledby="sim-title">
      <div>
        <h2 id="sim-title">Order #{order.order_id}</h2>
        <p>Needs <b className="mono">{eth6(order.amount_eth_wei)}</b> ETH at <span className="mono">{short(order.address)}</span></p>
      </div>
      <div>
        <h3>{exchange ? 'Withdraw from an exchange' : `Pay from wallet ${short(localWallet(config.chainId).address)}`}</h3>
        <div className="actions">
          {button('exact', 'Pay exact amount', () => pay('exact', due))}
          {button('less', 'Pay 40% less', () => pay('less', (due * 6n) / 10n))}
          {button('more', 'Pay 25% more', () => pay('more', (due * 5n) / 4n))}
        </div>
        {exchange && <label className="check"><input type="checkbox" checked={contract} onChange={(e) => setContract(e.target.checked)} />Exchange sends through a contract (internal transaction)</label>}
      </div>
      <div>
        <h3>Time and network</h3>
        <div className="actions">
          {button('expire', 'Skip past the deadline', expire, order.status !== 'PENDING_PAYMENT')}
          {button('reinclude', 'Reorg: tx moves to a new block', () => reorg('reinclude'), !confirming)}
          {button('drop', 'Reorg: tx is lost', () => reorg('drop'), !confirming)}
        </div>
      </div>
      <p className="sim-message" role="status">{message}</p>
      <ErrorLine>{error}</ErrorLine>
    </section>
  )
}
