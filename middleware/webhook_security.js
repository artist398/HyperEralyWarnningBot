// security.js
// 验证来自 QuickNode 的传入 webhook 签名
const crypto = require("crypto");

const getLogger = require('../logs/logger');
const logger = getLogger('security.log');
/**
 * Validates the webhook signature from QuickNode
 * 验证来自 QuickNode 的 webhook 签名
 * Based on QuickNode's HMAC-SHA256 signature validation
 * 基于 QuickNode 的 HMAC-SHA256 签名验证
 *
 * @param {string} secretKey - The webhook secret key
 * @param {string} secretKey - webhook 密钥
 * @param {string} payload - The request body as string
 * @param {string} payload - 作为字符串的请求正文
 * @param {string} nonce - The nonce from headers
 * @param {string} nonce - 来自 headers 的 nonce
 * @param {string} timestamp - The timestamp from headers
 * @param {string} timestamp - 来自 headers 的时间戳
 * @param {string} givenSignature - The signature from headers
 * @param {string} givenSignature - 来自 headers 的签名
 * @returns {boolean} Whether the signature is valid
 * @returns {boolean} 签名是否有效
 */
function validateWebhookSignature(
  secretKey,
  payload,
  nonce,
  timestamp,
  givenSignature
) {
  if (!secretKey || !nonce || !timestamp || !givenSignature) {
    console.warn("⚠️  Missing required parameters for signature validation");
    console.warn("⚠️  缺少签名验证的必需参数");
    return false;
  }

  try {
    // Concatenate nonce + timestamp + payload as strings
    // 将 nonce + timestamp + payload 连成字符串
    const signatureData = nonce + timestamp + payload;

    // Convert to bytes
    // 转换为字节
    const signatureBytes = Buffer.from(signatureData);

    // Create HMAC with secret key converted to bytes
    // 使用转换为字节的密钥创建 HMAC
    const hmac = crypto.createHmac("sha256", Buffer.from(secretKey));
    hmac.update(signatureBytes);
    const computedSignature = hmac.digest("hex");

    // Use timing-safe comparison to prevent timing attacks
    // 使用时间安全比较来防止时间攻击
    const isValid = crypto.timingSafeEqual(
      Buffer.from(computedSignature, "hex"),
      Buffer.from(givenSignature, "hex")
    );

    if (isValid) {
      logger.info("✅ Webhook 签名已成功验证");
    } else {
      logger.error("❌ 无效的 webhook 签名");
    }

    return isValid;
  } catch (error) {
    logger.error("验证 webhook 签名时出错：", error);
    return false;
  }
}

/**
 * Middleware for Express to validate webhook signatures
 * 用于 Express 的中间件，用于验证 webhook 签名
 * QuickNode sends nonce, timestamp, and signature in headers
 * QuickNode 在 headers 中发送 nonce、时间戳和签名
 */
function webhookAuthMiddleware(req, res, next) {
  // Skip validation if no secret is configured
  // 如果未配置密钥，则跳过验证
  const secretKey = process.env.WEBHOOK_SECRET_TOKEN;
  if (!secretKey) {
    logger.info("ℹ️  Webhook secret not configured, skipping validation");
    logger.info("ℹ️  未配置 Webhook 密钥，跳过验证");
    return next();
  }

  // Get QuickNode headers
  // 获取 QuickNode headers
  const nonce = req.headers["x-qn-nonce"];
  const timestamp = req.headers["x-qn-timestamp"];
  const givenSignature = req.headers["x-qn-signature"];

  if (!nonce || !timestamp || !givenSignature) {
    logger.error("🚫 缺少必需的 QuickNode headers");
    return res.status(400).json({
      error: "Missing required headers",
      message:
        "x-qn-nonce, x-qn-timestamp, and x-qn-signature headers are required",
        // 需要 x-qn-nonce、x-qn-timestamp 和 x-qn-signature headers
    });
  }

  // Get the raw body as string
  // 以字符串形式获取原始正文
  // Note: Express's JSON middleware already parsed the body, so we need to stringify it back
  // 注意：Express 的 JSON 中间件已经解析了正文，因此我们需要将其字符串化
  const payloadString = JSON.stringify(req.body);

  // Validate the signature
  // 验证签名
  const isValid = validateWebhookSignature(
    secretKey,
    payloadString,
    nonce,
    timestamp,
    givenSignature
  );

  if (!isValid) {
    logger.error("🚫 Webhook 验证失败");
    return res.status(401).json({
      error: "Invalid signature",
      message: "The webhook signature could not be validated",
      // 无法验证 webhook 签名
    });
  }

  next();
}

module.exports = {
  validateWebhookSignature,
  webhookAuthMiddleware,
};