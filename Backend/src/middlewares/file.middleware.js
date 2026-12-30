const multer = require("multer");

const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/jpg"]);
const VIDEO_MIMES = new Set(["video/mp4", "video/webm", "video/quicktime"]);

// Resume PDFs are parsed from memory rather than written to local temporary files.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 3 * 1024 * 1024,
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype !== "application/pdf") {
      const error = new Error("Only PDF resumes are supported");
      error.status = 400;
      return cb(error, false);
    }

    return cb(null, true);
  },
});

const profileImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
  fileFilter: (req, file, cb) => {
    if (!IMAGE_MIMES.has(file.mimetype)) {
      const error = new Error("Only JPEG, PNG, and WebP images are allowed");
      error.status = 400;
      return cb(error, false);
    }

    return cb(null, true);
  },
});

// Bug report attachments allow up to 3 screenshots/clips (25 MB per video, 5 MB per image enforced in controller).
const bugMediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024,
    files: 3,
  },
  fileFilter: (req, file, cb) => {
    const cleanMime = String(file.mimetype || "").split(";")[0].trim().toLowerCase();
    if (!IMAGE_MIMES.has(cleanMime) && !VIDEO_MIMES.has(cleanMime)) {
      const error = new Error("Only JPEG, PNG, WebP screenshots or MP4/WebM/MOV videos are supported");
      error.status = 400;
      return cb(error, false);
    }

    return cb(null, true);
  },
});

module.exports = upload;
module.exports.profileImageUpload = profileImageUpload;
module.exports.bugMediaUpload = bugMediaUpload;
module.exports.IMAGE_MIMES = IMAGE_MIMES;
module.exports.VIDEO_MIMES = VIDEO_MIMES;
