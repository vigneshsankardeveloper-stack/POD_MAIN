import crypto from "crypto";

const generateOtp = (length = 6) =>
  Array.from({ length }, () => crypto.randomInt(0, 10)).join("");

export { generateOtp };
