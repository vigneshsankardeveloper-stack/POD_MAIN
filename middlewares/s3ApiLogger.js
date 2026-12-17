// Production-only API logger: buffers request/response logs and flushes them to S3.
const { appendLogsToS3 } = require("../utils/s3ApiLogStorage");

const REDACT = /auth|cookie|password|token|otp|secret|verificationcode/i;
let buffer = [];

const redact = (value) => {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, val]) => [key, REDACT.test(key) ? "[REDACTED]" : redact(val)])
    );
  }
  return value;
};

const flush = async () => {
  if (!buffer.length) return;
  const entries = buffer;
  buffer = [];
  try {
    await appendLogsToS3(entries);
  } catch (error) {
    console.error("S3 API log flush failed:", error.message);
    buffer = entries.concat(buffer);
  }
};

if (process.env.SERVER_NAME === "production") {
  const minutes = Number(process.env.S3_API_LOG_FLUSH_MINUTES) || 5;
  setInterval(flush, minutes * 60 * 1000).unref();
}

const s3ApiLogger = (req, res, next) => {
  const startedAt = Date.now();
  let responseBody;

  const originalJson = res.json.bind(res);
  res.json = (body) => {
    responseBody = body;
    return originalJson(body);
  };

  res.on("finish", () => {
    buffer.push({
      time: new Date().toISOString(),
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      durationMs: Date.now() - startedAt,
      userId: req.user ? req.user.userId : null,
      ip: req.ip,
      headers: redact(req.headers),
      body: redact(req.body),
      response: redact(responseBody),
    });
  });

  next();
};

module.exports = s3ApiLogger;
module.exports.flush = flush;
