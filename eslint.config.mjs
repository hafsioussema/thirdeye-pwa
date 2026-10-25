import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".browser-app/**",
    "test-results/**",
    "playwright-report/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".seed/**",
    // Third-party files served as-is (MapLibre worker, see src/components/teams/map/maplibre.ts).
    "public/vendor/**",
    // Separate Hardhat project with its own tooling (smart contracts, see blockchain/hardhat.config.ts).
    "blockchain/**",
  ]),
]);

export default eslintConfig;
