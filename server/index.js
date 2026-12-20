const path = require("node:path");
const { openDb } = require("./db");
const { createApp } = require("./app");

const PORT = Number(process.env.PORT) || 3000;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, "..", "data", "app.db");

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, "..", "uploads");

const { app } = createApp({ db: openDb(DB_FILE), uploadDir: UPLOAD_DIR });

app.listen(PORT, () => {
  console.log(`http://localhost:${PORT} 에서 실행 중`);
});
