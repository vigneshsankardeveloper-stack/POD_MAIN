const crypto = require("crypto");

const ALGORITHM = "aes-256-cbc";
const getKey = () =>
  crypto.createHash("sha256").update(String(process.env.ENCRYPTION_SECRET)).digest();

// Returns "ivHex:cipherHex".
const encrypt = (text) => {
  if (text === null || text === undefined) return text;
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(text), "utf8"), cipher.final()]);
  return `${iv.toString("hex")}:${encrypted.toString("hex")}`;
};

const decrypt = (payload) => {
  if (!payload || !String(payload).includes(":")) return payload;
  const [ivHex, dataHex] = String(payload).split(":");
  const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), Buffer.from(ivHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
};

module.exports = { encrypt, decrypt };
