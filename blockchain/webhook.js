  // QuickNode Stream Filter for Tiered Wrapped HYPE Token Transfers
// 用于分层包装 HYPE Token 转账的 QuickNode Stream 过滤器
function main(payload) {
  const {
    data,
    metadata,
  } = payload;

  // --- Configuration ---
  // The specific token contract address for Wrapped HYPE
  // 包装 HYPE 的特定 token 合约地址
  const WHYPE_ADDRESS = "0x5555555555555555555555555555555555555555";

  // Define the thresholds for each tier (with 18 decimals)
  // 定义每个级别的阈值（具有 18 位小数）
  const TIER_THRESHOLDS = {
    whale: BigInt("100000000000000000000000"), // 100,000 HYPE
    dolphin: BigInt("50000000000000000000000"), // 50,000 HYPE
    small_fish: BigInt("10000000000000000000000"), // 10,000 HYPE
  };

  // --- Static Data ---
  // 静态数据
  const TRANSFER_SIGNATURE =
    "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

  const block = data[0].block;
  const receipts = data[0].receipts || [];

  const categorizedTransfers = [];

  const blockNumber = parseInt(block.number, 16);
  const blockTimestamp = parseInt(block.timestamp, 16);

  for (const receipt of receipts) {
    for (const log of receipt.logs || []) {
      // Primary filter: Is this a Transfer event from the W-HYPE contract?
      // 主要过滤器：这是否是来自 W-HYPE 合约的 Transfer 事件？
      if (
        log.address.toLowerCase() === WHYPE_ADDRESS &&
        log.topics[0] === TRANSFER_SIGNATURE
      ) {
        const transferValue = BigInt(log.data);
        let tier = null;

        // Tiering Logic: Check from the highest threshold down to the lowest.
        // 分层逻辑：从最高阈值降到最低阈值进行检查。
        if (transferValue >= TIER_THRESHOLDS.whale) {
          tier = "whale";
        } else if (transferValue >= TIER_THRESHOLDS.dolphin) {
          tier = "dolphin";
        } else if (transferValue >= TIER_THRESHOLDS.small_fish) {
          tier = "small_fish";
        }

        // If the transfer meets any of our thresholds, process it.
        // 如果转账满足我们任何阈值，请对其进行处理。
        if (tier) {
          const fromAddress = "0x" + log.topics[1].slice(-40);
          const toAddress = "0x" + log.topics[2].slice(-40);

          categorizedTransfers.push({
            tier: tier,
            tokenContract: log.address,
            from: fromAddress,
            to: toAddress,
            value: transferValue.toString(),
            transactionHash: receipt.transactionHash,
            blockNumber: blockNumber,
            timestamp: blockTimestamp,
          });
        }
      }
    }
  }

  if (categorizedTransfers.length > 0) {
    return {
      largeTransfers: categorizedTransfers,
    };
  }

  return null;
}

