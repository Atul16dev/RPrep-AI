const crypto = require("crypto");

function hashOtp(otp) {
  return crypto.createHash("sha256").update(String(otp).trim()).digest("hex");
}

function verifyOtpHash(submittedOtp, storedHash) {
  if (typeof submittedOtp !== "string" && typeof submittedOtp !== "number") {
    return false;
  }
  const submittedHash = hashOtp(submittedOtp);
  const submittedBuf = Buffer.from(submittedHash, "hex");
  const storedBuf = Buffer.from(String(storedHash || ""), "hex");

  if (submittedBuf.length === 0 || submittedBuf.length !== storedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(submittedBuf, storedBuf);
}

function isValidImageSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return false;
  }

  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isWebp =
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP";

  return isJpeg || isPng || isWebp;
}

module.exports = {
  hashOtp,
  verifyOtpHash,
  isValidImageSignature,
};
