// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");
const jsdoc = require("eslint-plugin-jsdoc");
const noLiteralStyleValues = require("./eslint-rules/no-literal-style-values");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*", ".expo/*"],
  },
  {
    plugins: { local: { rules: { "no-literal-style-values": noLiteralStyleValues } } },
    rules: {
      "local/no-literal-style-values": [
        "error",
        {
          properties: [
            "fontSize",
            "borderRadius",
            "borderTopLeftRadius",
            "borderTopRightRadius",
            "borderBottomLeftRadius",
            "borderBottomRightRadius",
            "borderTopStartRadius",
            "borderTopEndRadius",
            "borderBottomStartRadius",
            "borderBottomEndRadius",
            "borderStartStartRadius",
            "borderStartEndRadius",
            "borderEndStartRadius",
            "borderEndEndRadius",
          ],
        },
      ],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@expo/vector-icons", "@expo/vector-icons/*"],
              message: "Use lucide-react-native icons, the app's one icon set.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["constants/theme.ts"],
    rules: { "local/no-literal-style-values": "off" },
  },
  {
    // TODO(#343): drop once Home moves onto the tokens and Lucide.
    files: ["app/(tabs)/index.tsx", "components/home-list-skeleton.tsx"],
    rules: { "local/no-literal-style-values": "off", "no-restricted-imports": "off" },
  },
  {
    // TODO(#343): drop once Home stops rendering FontAwesome, whose font this preloads.
    files: ["app/_layout.tsx"],
    rules: { "no-restricted-imports": "off" },
  },
  {
    files: ["**/*.{ts,tsx}"],
    ignores: ["**/__tests__/**", "**/*.test.{ts,tsx}", "test-utils/**"],
    plugins: { jsdoc },
    settings: { jsdoc: { mode: "typescript" } },
    rules: {
      "jsdoc/require-jsdoc": [
        "warn",
        {
          publicOnly: true,
          enableFixer: false,
          require: {
            ArrowFunctionExpression: true,
            ClassDeclaration: true,
            FunctionDeclaration: true,
            FunctionExpression: true,
          },
          contexts: [
            "TSEnumDeclaration",
            "TSInterfaceDeclaration",
            "TSTypeAliasDeclaration",
            "ExportNamedDeclaration > VariableDeclaration",
          ],
        },
      ],
      "jsdoc/no-types": "warn",
      "jsdoc/check-param-names": ["warn", { disableMissingParamChecks: true }],
      "jsdoc/require-hyphen-before-param-description": "warn",
      "jsdoc/informative-docs": "warn",
    },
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
