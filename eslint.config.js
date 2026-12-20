const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
  { ignores: ["node_modules/", "data/"] },
  js.configs.recommended,
  {
    files: ["server/**/*.js", "test/**/*.js", "eslint.config.js"],
    languageOptions: { sourceType: "commonjs", globals: globals.node },
  },
  {
    files: ["public/**/*.js"],
    languageOptions: { sourceType: "script", globals: globals.browser },
    // 다른 페이지의 <script>에서 쓰는 전역 함수
    rules: { "no-unused-vars": ["error", { varsIgnorePattern: "^(showMsg|clearMsg|postJson)$" }] },
  },
];
