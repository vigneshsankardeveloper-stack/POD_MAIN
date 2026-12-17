const crypto = require("crypto");

const generateOtp = (length = 6) =>
  Array.from({ length }, () => crypto.randomInt(0, 10)).join("");

module.exports = { generateOtp };
