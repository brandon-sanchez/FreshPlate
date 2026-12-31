module.exports = {
  preset: "jest-expo",
  setupFiles: ["<rootDir>/jest.setup.js"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/$1",
    // Jest resolves Lucide's ESM build, which it can't parse untransformed.
    "^lucide-react-native$": "<rootDir>/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js",
  },
  testPathIgnorePatterns: ["/node_modules/", "/.expo/"],
  collectCoverageFrom: [
    "hooks/**/*.{ts,tsx}",
    "!hooks/useTheme.ts",
    "!hooks/useClientOnlyValue*",
  ],
};
