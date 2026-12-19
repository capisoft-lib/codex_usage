# Dependency security

The dependency audit rejects every reported vulnerability, including development dependencies. There are no temporary exceptions or expiry dates.

CI audits all three dependency trees, including desktop development dependencies. Cloudflare’s current Wrangler uses Undici 8.13.1. The desktop toolchain resolves Undici 7.30.5 within its upstream range. The desktop helper uses [Electron 45.8.2](https://github.com/electron/electron/releases/tag/v45.8.2).

The unpatched upstream braces 3.0.3 parser is replaced with the private, vendored @codex-usage/braces-safe package through an npm override. This preserves the globbing API while bounding parser nesting and checking external ASTs before recursive traversal. See sites-hub/vendor/braces/README.md for provenance, the exact mitigation and compatibility constraints; the upstream MIT license is retained.

Regression tests exercise deeply nested braces and parentheses, unclosed input, externally constructed and cyclic ASTs, normal expansion and the actual Micromatch/Fast Glob dependency chain. Vite uses the patched 8.4.4 release. npm run audit:deps --prefix sites-hub must report zero vulnerabilities without an allowlist.

Sites pins `@vercel/og` 1.0.3, which includes the fixed Satori 0.33.5, for [GHSA-wx4j-mvgx-mqwp](https://github.com/advisories/GHSA-wx4j-mvgx-mqwp). Updating only the transitive Satori package would leave the older renderer bundled inside `@vercel/og`; the override updates that bundle too. This app does not generate Open Graph images. The existing build, route tests, lint and type checking cover its actual use of Vinext. The new renderer has a standalone Node WASM-loader issue; standalone OG rendering is not a supported or verified app feature.

The renderer adds an exact old `fflate` dependency; it is overridden to the compatible 0.7.5 patch for [GHSA-px8p-9vwx-vf98](https://github.com/advisories/GHSA-px8p-9vwx-vf98). The bundled OG renderer uses the inflate helpers and does not bundle the vulnerable `unzipSync` ZIP parser.

The Docker base is pinned to Node 22.24.0 / Alpine 3.24 and its multi-platform digest. Node 22.24.0 includes the [December 9 Node.js security fixes](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases/). System packages are upgraded, with musl and musl-utils at least 1.2.6-r3. Alpine records CVE-2026-107891 as fixed in 1.2.6-r3 on 3.24, while edge uses 1.2.6-r6; comparing those release numbers across branches produces a false positive. See the [Alpine tracker](https://security.alpinelinux.org/vuln/CVE-2026-107891). `node scripts/audit-container.mjs IMAGE PLATFORM` checks every installed APK against its own branch's official security database. This supplements the full image scan and is not a claim about undiscovered vulnerabilities.

Minimatch is pinned to the patched 11.0.18 release for [GHSA-g3hv-75wg-m249](https://github.com/isaacs/minimatch/security/advisories/GHSA-g3hv-75wg-m249). Legacy ESLint consumers use a private adapter exposing the upstream callable CommonJS function; modern consumers retain the namespace API. No vulnerable implementation or audit exception is retained. Compatibility, subprocess regression, lint, build and type checks cover this migration.

Sites overrides all Picomatch dependencies with the [vendored security backport](../sites-hub/vendor/picomatch/README.md) for [CVE-2026-112366](https://github.com/advisories/GHSA-fc5q-39xc-vjpf). The upstream fix is proposed and no patched npm release was available at the time of the update.

Dashboard and agent images require Alpine 3.24 BusyBox 1.37.0-r32 or newer and OpenSSL libraries 3.5.10-r0 or newer. The December refresh also updates cross-spawn, Terser and ws in the build toolchain. Both the Sites hub and ingress override the exact ws version pinned by Cloudflare tooling.

## Compatibility limits

The Sites build uses Cloudflare Vite plugin 1.72.3, the latest v1 release. [Cloudflare’s v2 migration](https://developers.cloudflare.com/workers/vite-plugin/v2-beta/) changes configuration, build output and deployment commands. The existing Sites deployment integration remains on v1 until that migration is validated. TypeScript 6.0.3 is the newest version supported by the installed typescript-eslint parser, which requires TypeScript below 6.1. Node type declarations stay on the supported Node 22 runtime.

Some development-only transitive packages remain deprecated upstream, including the esbuild-kit loader used by drizzle-kit. They are retained through the current stable drizzle-kit release and covered by the same audit.
