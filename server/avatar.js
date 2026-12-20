const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const multer = require("multer");
const { publicUser } = require("./auth");

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const AVATAR_URL_PREFIX = "/uploads/";

/**
 * 파일 앞부분(매직 넘버)으로 실제 이미지 형식을 알아낸다.
 * 확장자나 브라우저가 보낸 Content-Type은 믿지 않는다.
 * @returns {"png" | "jpg" | "webp" | null}
 */
function detectImageType(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "png";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    return "webp";
  }
  return null;
}

/** /uploads/ 아래 파일만 지운다. 다른 경로는 건드리지 않는다. */
function removeUpload(uploadDir, url) {
  if (!url || !url.startsWith(AVATAR_URL_PREFIX)) return;
  const name = path.basename(url);
  if (name !== url.slice(AVATAR_URL_PREFIX.length)) return;
  fs.rm(path.join(uploadDir, name), { force: true }, () => {});
}

function avatarRouter({ db, auth, uploadDir }) {
  fs.mkdirSync(uploadDir, { recursive: true });
  const router = express.Router();
  const findById = db.prepare("SELECT * FROM users WHERE id = ?");
  const updateAvatar = db.prepare("UPDATE users SET avatar_url = ? WHERE id = ? RETURNING *");

  // 메모리에 받은 뒤 형식을 확인하고 나서 디스크에 쓴다.
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_AVATAR_BYTES, files: 1, fields: 0 },
  }).single("avatar");

  router.post("/me/avatar", auth, (req, res, next) => {
    upload(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        const message = err.code === "LIMIT_FILE_SIZE"
          ? "5MB 이하의 이미지만 올릴 수 있습니다."
          : "avatar 필드에 이미지 파일 하나만 보내세요.";
        return res.status(400).json({ error: message });
      }
      if (err) return next(err);

      if (!req.file) return res.status(400).json({ error: "avatar 필드에 이미지 파일을 보내세요." });
      const type = detectImageType(req.file.buffer);
      if (!type) return res.status(400).json({ error: "PNG, JPG, WEBP 이미지만 올릴 수 있습니다." });

      // 올린 파일 이름은 쓰지 않고 서버에서 새로 만든다.
      const fileName = `${crypto.randomBytes(16).toString("hex")}.${type}`;
      const before = findById.get(req.userId);
      if (!before) return res.status(401).json({ error: "로그인이 필요합니다." });

      fs.writeFile(path.join(uploadDir, fileName), req.file.buffer, { flag: "wx" }, (writeErr) => {
        if (writeErr) return next(writeErr);
        const user = updateAvatar.get(AVATAR_URL_PREFIX + fileName, req.userId);
        removeUpload(uploadDir, before.avatar_url);
        res.json({ user: publicUser(user) });
      });
    });
  });

  return router;
}

/** 업로드한 이미지를 /uploads/에서 내보낸다. 브라우저가 형식을 추측하지 않게 한다. */
function serveUploads(uploadDir) {
  return express.static(uploadDir, {
    index: false,
    dotfiles: "deny",
    setHeaders: (res) => {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "default-src 'none'");
    },
  });
}

module.exports = { avatarRouter, serveUploads, detectImageType, MAX_AVATAR_BYTES };
