const crypto = require("crypto");

// SHA-256 hex digest (same output as crypto-hash's sha256).
const hashPassword = async (value) =>
  crypto.createHash("sha256").update(String(value)).digest("hex");

module.exports = { hashPassword };
