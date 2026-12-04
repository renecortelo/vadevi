import eslint from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/coverage/**",
      "**/.wrangler/**",
      "**/.firebase/**",
      "packages/contracts/openapi/openapi.json",
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
    },
  },
  {
    // S-03: the app reaches its API only through `apiPath` and `apiRequest`,
    // which encode every value as one segment. A path written by hand is how
    // an id could once carry the reader's token somewhere else.
    files: ["apps/web/src/**/*.{ts,tsx}"],
    ignores: ["apps/web/src/services/api.ts", "apps/web/src/**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          message: "Build API paths with apiPath`…` and call them with apiRequest/apiJson.",
          selector: "Literal[value=/\\/api\\/v1/]",
        },
        {
          message: "Build API paths with apiPath`…` and call them with apiRequest/apiJson.",
          selector: "TemplateElement[value.raw=/\\/api\\/v1/]",
        },
      ],
    },
  },
);
