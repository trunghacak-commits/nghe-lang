import { getAddress } from 'ethers'

// Payment Watcher (mục 7.6.4): mỗi chu kỳ kiểm tra reorg, quét block mới, cập nhật xác nhận,
// xử lý đơn hết hạn rồi đối chiếu số dư. Lỗi RPC giữa chừng không làm đổi trạng thái đơn.
const REWIND = 40 // số block quét lại khi phát hiện chuỗi đã đổi nhánh

export function createWatcher({ db, provider, orders, config }) {
  const reorgs = new Map() // tx hash -> số lần đổi block, để giao diện giải thích vì sao đếm lại
  const contractSenders = new Set()
  let running = null
  let timer = null

  const saveScan = (head, hash) =>
    db.run('UPDATE scan_state SET last_scanned_block = ?, last_scanned_hash = ?, latest_seen_block = ?, last_success_at = ?, last_error = NULL WHERE id = 1',
      head, hash, head, Math.floor(Date.now() / 1000))

  // Block đã quét bị thay (reorg) thì lùi lại quét nhánh mới, nếu không sẽ bỏ sót giao dịch nằm trong
  // block mới có số nhỏ hơn. Giao dịch đã ghi không bị ghi trùng vì tx_hash là UNIQUE.
  async function firstBlock(head) {
    const { last_scanned_block: last, last_scanned_hash: hash } = db.get('SELECT * FROM scan_state WHERE id = 1')
    const same = !hash || (last <= head && (await provider.getBlock(last))?.hash === hash)
    return same ? last + 1 : Math.max(1, Math.min(last, head) + 1 - Math.max(REWIND, config.requiredConfirmations))
  }

  async function checkReorgs(head) {
    for (const tx of db.all("SELECT * FROM transactions WHERE chain_status = 'CONFIRMING'")) {
      const block = tx.block_number <= head ? await provider.getBlock(tx.block_number) : null
      if (block?.hash === tx.block_hash) continue
      const receipt = await provider.getTransactionReceipt(tx.tx_hash)
      if (receipt) {
        const moved = await provider.getBlock(receipt.blockNumber)
        // Giữ nguyên phân loại đúng hạn/muộn: khách đã trả đúng hạn, reorg là việc của mạng.
        db.run('UPDATE transactions SET block_number = ?, block_hash = ?, block_timestamp = ?, confirmations = 0 WHERE tx_id = ?',
          receipt.blockNumber, receipt.blockHash, moved.timestamp, tx.tx_id)
        reorgs.set(tx.tx_hash, (reorgs.get(tx.tx_hash) ?? 0) + 1)
      } else {
        db.tx(() => {
          db.run("UPDATE transactions SET chain_status = 'DROPPED', confirmations = 0 WHERE tx_id = ?", tx.tx_id)
          orders.paymentLost(tx.order_id, tx)
        })
      }
    }
  }

  async function scanBlocks(from, head, headHash) {
    const known = new Map(db.all('SELECT address, order_id FROM payment_addresses').map((r) => [r.address, r.order_id]))
    const found = []
    for (let n = from; n <= head; n++) {
      const block = await provider.getBlock(n, true)
      for (const tx of block.prefetchedTransactions) {
        const orderId = tx.to && known.get(getAddress(tx.to))
        if (!orderId || tx.value === 0n) continue
        const receipt = await provider.getTransactionReceipt(tx.hash)
        if (receipt?.status !== 1) continue
        if ((await provider.getCode(tx.from)) !== '0x') contractSenders.add(tx.from)
        found.push({ orderId, tx, block })
      }
    }
    db.tx(() => {
      const fresh = new Map()
      const back = new Map()
      for (const { orderId, tx, block } of found) {
        const existing = db.get('SELECT * FROM transactions WHERE tx_hash = ?', tx.hash)
        if (existing && existing.chain_status !== 'DROPPED') continue
        if (existing) {
          db.run("UPDATE transactions SET block_number = ?, block_hash = ?, block_timestamp = ?, chain_status = 'CONFIRMING', case_id = NULL WHERE tx_id = ?",
            block.number, block.hash, block.timestamp, existing.tx_id)
        } else {
          db.run('INSERT INTO transactions (tx_hash, order_id, from_address, amount_wei, block_number, block_hash, block_timestamp, timing) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            tx.hash, orderId, tx.from, tx.value.toString(), block.number, block.hash, block.timestamp,
            block.timestamp <= orders.getOrder(orderId).expires_at ? 'ON_TIME' : 'LATE')
        }
        const target = existing ? back : fresh
        target.set(orderId, [...(target.get(orderId) ?? []), db.get('SELECT * FROM transactions WHERE tx_hash = ?', tx.hash)])
      }
      for (const [orderId, txs] of back) orders.classify(orderId, txs, contractSenders)
      for (const [orderId, txs] of fresh) orders.classify(orderId, txs, contractSenders)
      saveScan(head, headHash)
    })
  }

  function updateConfirmations(head) {
    db.tx(() => {
      for (const tx of db.all("SELECT * FROM transactions WHERE chain_status = 'CONFIRMING'")) {
        const confirmations = Math.max(0, head - tx.block_number + 1)
        const done = confirmations >= config.requiredConfirmations
        db.run('UPDATE transactions SET confirmations = ?, chain_status = ? WHERE tx_id = ?', confirmations, done ? 'CONFIRMED' : 'CONFIRMING', tx.tx_id)
        if (done) orders.settleIfConfirmed(tx.order_id)
      }
      db.run("UPDATE transactions SET confirmations = ? - block_number + 1 WHERE chain_status = 'CONFIRMED'", head)
    })
  }

  // Chỉ đánh dấu hết hạn khi chính chuỗi đã đi qua thời điểm hết hạn mà không có giao dịch nào.
  function expireOrders(chainTime) {
    db.tx(() => {
      for (const { order_id } of db.all("SELECT order_id FROM orders WHERE status = 'PENDING_PAYMENT' AND expires_at < ?", chainTime)) orders.setStatus(order_id, 'EXPIRED')
    })
  }

  async function reconcile(head) {
    for (const row of db.all('SELECT * FROM payment_addresses')) {
      const balance = await provider.getBalance(row.address, head)
      if (balance.toString() === row.last_balance_wei) continue
      db.tx(() => {
        db.run('UPDATE payment_addresses SET last_balance_wei = ? WHERE address_id = ?', balance.toString(), row.address_id)
        orders.reconcileBalance(row.order_id, balance)
      })
    }
  }

  async function cycle() {
    try {
      const head = await provider.getBlockNumber()
      const headBlock = await provider.getBlock(head)
      await checkReorgs(head)
      await scanBlocks(await firstBlock(head), head, headBlock.hash)
      // Chuỗi bị thay ngay giữa chu kỳ thì bỏ phần còn lại, chu kỳ sau kiểm tra lại từ đầu.
      if ((await provider.getBlock(head))?.hash !== headBlock.hash) return
      updateConfirmations(head)
      expireOrders(headBlock.timestamp)
      await reconcile(head)
    } catch (error) {
      console.error('Watcher lỗi, thử lại ở chu kỳ sau:', error.message)
      db.run('UPDATE scan_state SET last_error = ? WHERE id = 1', String(error.message).slice(0, 300))
    }
  }

  const run = () => (running ??= cycle().finally(() => (running = null)))
  return {
    run,
    reorgCount: (txHash) => reorgs.get(txHash) ?? 0,
    start() {
      timer = setInterval(run, config.watcherIntervalMs)
    },
    async stop() {
      clearInterval(timer)
      await running
    },
  }
}
