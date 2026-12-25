import crypto from "crypto";

// SHA-256 hex digest (same output as crypto-hash's sha256).
const hashPassword = async (value: unknown) =>
  crypto.createHash("sha256").update(String(value)).digest("hex");

export { hashPassword };
