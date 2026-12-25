// Production-only API logger: buffers request/response logs and flushes them to S3.
import type { NextFunction, Request, Response } from "express";
import { appendLogsToS3 } from "../utils/s3ApiLogStorage";

const REDACT = /auth|cookie|password|token|otp|secret|verificationcode/i;
let buffer: Record<string, unknown>[] = [];

const redact = (value: unknown): unknown => {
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

const s3ApiLogger = (req: Request, res: Response, next: NextFunction) => {
  const startedAt = Date.now();
  let responseBody: unknown;

  const originalJson = res.json.bind(res);
  res.json = (body: unknown) => {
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

export default s3ApiLogger;
export { flush };
