const js = require("@eslint/js");
const globals = require("globals");

// public/common.js가 다른 <script>에 내주는 전역
const COMMON_GLOBALS = ["showMsg", "clearMsg", "ApiError", "requestJson", "postJson"];

module.exports = [
  { ignores: ["node_modules/", "data/", "uploads/"] },
  js.configs.recommended,
  {
    files: ["server/**/*.js", "test/**/*.js", "eslint.config.js"],
    languageOptions: { sourceType: "commonjs", globals: globals.node },
  },
  {
    files: ["public/**/*.js"],
    languageOptions: { sourceType: "script", globals: globals.browser },
  },
  {
    files: ["public/common.js"],
    rules: { "no-unused-vars": ["error", { varsIgnorePattern: `^(${COMMON_GLOBALS.join("|")})$` }] },
  },
  {
    files: ["public/**/*.js"],
    ignores: ["public/common.js"],
    languageOptions: { globals: Object.fromEntries(COMMON_GLOBALS.map((name) => [name, "readonly"])) },
  },
];
