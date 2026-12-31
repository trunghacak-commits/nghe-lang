// Mạng Hardhat chạy ngay trong tiến trình Node (không mở cổng 8545).
// automine tắt: server/chain.js tự đào 1 block mỗi giây.
export default {
  networks: {
    default: {
      type: 'edr-simulated',
      chainType: 'l1',
      chainId: 31337,
      mining: { auto: false, interval: 0 },
    },
  },
}
