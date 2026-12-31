import { config as defaults } from './config.js'
import { createApp } from './app.js'
import { createArchive } from './archive.js'
import { startChain } from './chain.js'
import { openDb } from './db.js'
import { createCounter } from './counter.js'
import { createAddressService } from './hd.js'
import { createOrderService } from './orders.js'
import { createMailer } from './mailer.js'
import { createRateService } from './rate.js'
import { caseText, createTelegram, lostText, paidText } from './telegram.js'
import { COMMANDS, createSupport } from './support.js'
import { createWatcher } from './watcher.js'

export async function start(overrides = {}) {
  const config = { ...defaults, ...overrides }
  const addresses = createAddressService(config.xpub) // thiếu hoặc sai xpub thì dừng ngay, chưa mở gì cả
  const counter = createCounter(config.counterPath, config.xpub)
  const chain = await startChain(config)
  const db = openDb(config.dbPath)
  const archive = createArchive({ db, config })
  await archive.load()

  const rates = createRateService(config)
  const telegram = createTelegram(config)
  const merchantAlerts = {
    paid: (order) => telegram.send(paidText(order)),
    paymentLost: (order) => telegram.send(lostText(order)),
    caseOpened: (order, type, wei) => telegram.send(caseText(order, type, wei)),
  }
  const orders = createOrderService({ db, addresses, provider: chain.provider, rates, merchantAlerts, onEmail: () => mailer.kick(), counter,
    lastOrderId: Math.max(archive.lastOrderId(), counter.lastOrderId), firstIndex: Math.max(archive.nextIndex(), counter.nextIndex), config })
  const support = createSupport({ db, orders, telegram, config })
  const mailer = createMailer({ db, supportUrl: support.url, config })
  mailer.start()
  telegram.start(support.onUpdate, COMMANDS)
  const watcher = createWatcher({ db, provider: chain.provider, orders, config })
  watcher.start()
  archive.start()

  const app = createApp({ db, chain, addresses, orders, watcher, rates, telegram, support, mailer, archive, config })
  const server = await new Promise((resolve, reject) => {
    const s = app.listen(config.port, '0.0.0.0', () => resolve(s))
    s.on('error', reject)
  })
  return {
    config, chain, db, orders, archive, watcher, telegram, support, server,
    async stop() {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
      await watcher.stop()
      await telegram.stop()
      await mailer.stop()
      await archive.stop()
      await chain.stop()
      db.close()
    },
  }
}
