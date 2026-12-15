const { RuleTester } = require("eslint");
const rule = require("../no-literal-style-values");

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 2022, sourceType: "module", parserOptions: { ecmaFeatures: { jsx: true } } },
});
const options = [{ properties: ["fontSize"] }];

ruleTester.run("no-literal-style-values", rule, {
  valid: [
    { code: "const s = { fontSize: fontSize.body };", options },
    { code: "const s = { fontSize: size * 0.5 };", options },
    { code: "const s = { lineHeight: 18 };", options },
    { code: "const s = { [key]: 14 };", options },
    { code: "const s = { fontSize: 14 };", options: [{ properties: [] }] },
  ],
  invalid: [
    {
      code: "const s = { fontSize: 14 };",
      options,
      errors: [{ messageId: "literal", data: { name: "fontSize", value: "14" } }],
    },
    {
      code: "const s = StyleSheet.create({ title: { 'fontSize': 12.5 } });",
      options,
      errors: [{ messageId: "literal", data: { name: "fontSize", value: "12.5" } }],
    },
    {
      code: "<Text style={{ fontSize: 11, color }} />;",
      options,
      errors: [{ messageId: "literal" }],
    },
    {
      code: "const s = { borderRadius: 14, fontSize: 13 };",
      options: [{ properties: ["fontSize", "borderRadius"] }],
      errors: [{ messageId: "literal" }, { messageId: "literal" }],
    },
  ],
});
