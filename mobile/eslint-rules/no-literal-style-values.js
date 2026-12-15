/**
 * Reports style properties set to a number literal, such as `fontSize: 14`,
 * so sizes come from the design tokens in `constants/theme.ts` instead.
 *
 * Options: `{ properties: string[] }`, the style keys to check. Expressions
 * such as `fontSize.body` or `size / 2` pass; only bare numbers are reported.
 *
 * @type {import("eslint").Rule.RuleModule}
 */
module.exports = {
  meta: {
    type: "suggestion",
    docs: {
      description: "Require design tokens instead of number literals for chosen style properties.",
    },
    schema: [
      {
        type: "object",
        properties: {
          properties: { type: "array", items: { type: "string" }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      literal:
        "Use a token from constants/theme.ts for `{{name}}` instead of the number {{value}}.",
    },
  },
  create(context) {
    const checked = new Set(context.options[0]?.properties ?? []);

    function keyName(node) {
      if (node.computed) return null;
      if (node.key.type === "Identifier") return node.key.name;
      if (node.key.type === "Literal" && typeof node.key.value === "string") return node.key.value;
      return null;
    }

    function isNumberLiteral(node) {
      if (node.type === "Literal") return typeof node.value === "number";
      return node.type === "UnaryExpression" && node.operator === "-" && isNumberLiteral(node.argument);
    }

    return {
      Property(node) {
        const name = keyName(node);
        if (name === null || !checked.has(name) || !isNumberLiteral(node.value)) return;
        context.report({
          node: node.value,
          messageId: "literal",
          data: { name, value: context.sourceCode.getText(node.value) },
        });
      },
    };
  },
};
