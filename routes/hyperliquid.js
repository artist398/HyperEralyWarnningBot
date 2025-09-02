var express = require('express');
var router = express.Router();
require('dotenv').config();

const getLogger = require('../logs/logger');
const logger = getLogger('hyperRouter.log');

// 处理 Telegram 机器人消息传递
const { formatEther } = require("viem");
const { TIERS, EXPLORER, MESSAGE_DELAY_MS } = require("../.config.js");
const { getHypePrice, formatUSD } = require("../price/hyperPriceService.js");
const { webhookAuthMiddleware } = require("../middleware/webhook_security.js");

// bot
const { Telegraf } = require('telegraf');
// init
const bot = new Telegraf(process.env.earlywarningBot_token);
// interact
bot.hears("hi", (ctx) => {
    ctx.reply(`hi, I'm early warnning bot.`);
})
// load bot
router.use("/earlywarningBot", bot.webhookCallback());


/**
 * Format an address for display
 * 格式化地址以进行显示
 */
function formatAddress(address) {
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

/**
 * Format transaction hash for display
 * 格式化交易哈希以进行显示
 */
function formatTxHash(hash) {
    return `${hash.slice(0, 10)}...`;
}

/**
 * Display time
 * 显示时间
 */
function getTime(timestamp) {
    //JS 的 Date 构造函数要的单位是 毫秒；常见的 Unix 时间戳是 秒，所以需要乘以1000
    //生成一个 Date 对象，代表你本机/服务器所在 时区的那个时刻。
    const date = new Date(timestamp * 1000);
    return date.toLocaleString("en-US");    // 转换成美式格式的字符串
}

/**
 * Create formatted Telegram message for a transfer
 * 为转账创建格式化的 Telegram 消息
 */
async function createMessage(transfer) {
    const tierConfig = TIERS[transfer.tier];
    const formattedValue = formatEther(BigInt(transfer.value));
    const hypePrice = await getHypePrice();
    const usdValue = formatUSD(formattedValue, hypePrice);

    // Create message with Markdown formatting
    // 使用 Markdown 格式创建消息
    const message = `
${tierConfig.emoji} **${tierConfig.label} ALERT** ${tierConfig.emoji}

当前 HYPE 价格：$${hypePrice || "N/A"}

💰 **Amount:** \`${parseFloat(formattedValue).toLocaleString("en-US", {
        maximumFractionDigits: 2,
    })} HYPE\` ${usdValue}

📤 **From:** [${formatAddress(transfer.from)}](${EXPLORER.address}${transfer.from})
📥 **To:** [${formatAddress(transfer.to)}](${EXPLORER.address}${transfer.to})
🔗 **TX:** [${formatTxHash(transfer.transactionHash)}](${EXPLORER.tx}${transfer.transactionHash }) 
📦 **Block:** [#${transfer.blockNumber}](${EXPLORER.block}${transfer.blockNumber})
⏰ **Time:** ${getTime(transfer.timestamp)}
`;

    return message;
}

/**
 * Send message to Telegram with retry logic
 * 使用重试逻辑向 Telegram 发送消息
 */
async function sendMessage(message, retries = 3) {
    for (let i = 0; i < retries; i++) {
        try {
            await bot.telegram.sendMessage(process.env.telegram_channel_ID, message, {
                parse_mode: "Markdown",
                disable_web_page_preview: true,
            });
            logger.info("✅ 消息已成功发送到 Telegram");
            return true;
        } catch (error) {
            logger.error(`❌ Telegram 发送尝试 ${i + 1} 失败：`, error.message);

            if (i < retries - 1) {
                // 在重试之前等待（指数退避）
                await new Promise((resolve) =>
                    setTimeout(resolve, 1000 * Math.pow(2, i))
                );
            }
        }
    }

    return false;
}

/**
 * Process and send alerts to Telegram
 * 处理警报并将其发送到 Telegram
 */
async function processAlerts(transfers) {
    logger.info(`📨 正在处理 ${transfers.length} 个用于 Telegram 的转账...`);

    for (const transfer of transfers) {
        const message = await createMessage(transfer);
        const sent = await sendMessage(message);

        if (!sent) {
            logger.error(
                "未能发送转账消息：",
                transfer.transactionHash
            );
        }

        // Rate limiting between messages
        // 消息之间的速率限制
        if (transfers.indexOf(transfer) < transfers.length - 1) {
            await new Promise((resolve) => setTimeout(resolve, MESSAGE_DELAY_MS));
        }
    }

    // Send summary if there are multiple transfers
    // 如果有多个转账，则发送摘要
    if (transfers.length > 3) {
        const summaryMessage = `
📊 **Batch Summary**

Total transfers: ${transfers.length}

🐋 Whales: ${transfers.filter((t) => t.tier === "whale").length}
** 鲸鱼：** ${transfers.filter((t) => t.tier === "whale").length}
🐬 Dolphins: ${transfers.filter((t) => t.tier === "dolphin").length}
** 海豚：** ${transfers.filter((t) => t.tier === "dolphin").length}
🐟 Fish: ${transfers.filter((t) => t.tier === "small_fish").length}
** 鱼：** ${transfers.filter((t) => t.tier === "small_fish").length}

Block: #${transfers[0].blockNumber}
** 区块：** #${transfers[0].blockNumber}
`;
        await sendMessage(summaryMessage);
    }
}


/* GET users listing. */
router.get('/', function (req, res, next) {
    res.send('why?');
});


router.post('/earlywarnning_webhook', webhookAuthMiddleware, function (req, res, next) {
    // 处理webhook
    // logger.info(JSON.stringify(req.body, null, 2));

    try {
        processAlerts(req.body.largeTransfers || []);
    } catch (error) {
        logger.error(`处理警报时出错：, ${error}`);
    }

    res.status(200).send("ok");
})


module.exports = router;
