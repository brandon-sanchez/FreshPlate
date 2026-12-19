// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");
const noLiteralStyleValues = require("./eslint-rules/no-literal-style-values");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*", ".expo/*"],
  },
  {
    plugins: { local: { rules: { "no-literal-style-values": noLiteralStyleValues } } },
    rules: {
      "local/no-literal-style-values": ["error", { properties: ["fontSize", "borderRadius"] }],
    },
  },
  {
    files: ["constants/theme.ts"],
    rules: { "local/no-literal-style-values": "off" },
  },
  {
    // Tests declare jest.mock() before importing the module under test.
    // babel-jest hoists the mocks, so the import order is only for readers.
    files: ["**/__tests__/**"],
    rules: {
      "import/first": "off",
    },
  },
  {
    files: ["jest.setup.js"],
    languageOptions: {
      globals: { jest: "readonly" },
    },
  },
]);
