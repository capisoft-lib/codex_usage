import { defineConfig, globalIgnores } from "eslint/config";
import eslint from "@eslint/js";
import next from "@next/eslint-plugin-next";
import jsxA11y from "eslint-plugin-react-a11y";
import react from "@eslint-react/eslint-plugin";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const eslintConfig = defineConfig([
  globalIgnores([
    ".next/**",
    "dist/**",
    "out/**",
    "build/**",
    "vendor/picomatch/**",
    // Upstream browser bundles are copied as-is by sync:dashboard.
    "public/dashboard/html-to-image.js",
    "public/dashboard/web-share-polyfill.js",
    "public/dashboard/web-share-polyfill-style.js",
    "next-env.d.ts",
  ]),
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  react.configs.recommended,
  reactHooks.configs.flat["recommended-latest"],
  jsxA11y.configs.recommended,
  next.configs["core-web-vitals"],
  {
    files: ["vendor/braces/**/*.js", "vendor/minimatch-compat/index.cjs"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.serviceworker,
      },
    },
    settings: {
      react: {
        version: "detect",
      },
    },
  },
]);

export default eslintConfig;
