# Codex Usage Mesh — Sites hub

Optional authenticated aggregator for Codex Usage Mesh, running on
[vinext](https://github.com/cloudflare/vinext) with Cloudflare D1. It accepts
signed, minimized snapshots from enrolled machines and never accepts Codex
credentials or raw session logs.

For the complete save, review, deployment, access, and post-deployment workflow,
read [Deploy the central dashboard with OpenAI Sites](../docs/sites-deployment.md).
Non-interactive machines reach the signed Mesh routes through the separate
[public Mesh ingress](../docs/mesh-ingress.md); they never receive a Site
bypass credential.

Enrolled machines may also send a signed `read` envelope to
`POST /api/mesh/usage`. The node identity resolves its owner server-side, so
the response can only contain that owner's aggregate. Browser access to the
same route with `GET` remains protected by the Sites ChatGPT identity headers.

## Prerequisites

- Node.js `>=22.19.0`

## Quick Start

```bash
npm install
npm run dev
npm run build
```

This project does not use `wrangler.jsonc`.

The authenticated home page redirects to the shared dashboard at
`/dashboard/index.html`. Machine enrollment and status remain on the
separate `/admin` page.

Set the server-side environment variable `MESH_PUBLIC_INGRESS_URL` to the
canonical HTTPS origin of the dedicated Mesh ingress. `/admin` includes that
non-secret address in its ready-to-copy association command. Reporting machines
never receive the private Site credential.

The root `public/` directory is the source of truth for the dashboard UI.
`npm run dev` and `npm run build` automatically run `npm run sync:dashboard`
to build `../dist/dashboard/`, verify its manifest, and copy that generated
bundle into `public/dashboard/` before Sites is built. Do not edit the generated
copies directly. The browser discovers hosted mode through authenticated
`/api/capabilities` and reads the aggregate through the common `/api/usage`
contract.

## Included Shape

- edit site code under `app/`
- `.openai/hosting.example.json` declares the public D1 and R2 binding shape
- ignored `.openai/hosting.json` links only your checkout to your private Site
- local builds create and remove an example-based temporary `hosting.json` when no private linkage exists
- `vite.config.ts` simulates declared bindings for local development
- `db/schema.ts` defines enrollments, machines and sanitized session snapshots
- `drizzle.config.ts` supports local migration generation when needed

## Workspace Auth Headers

Signed-in visitors receive both `oai-authenticated-user-id` and `oai-authenticated-user-email`. Private Sites require every visitor to sign in; public Sites may also have anonymous visitors, for whom neither header is present.

The user ID is stable for the same user on the same Site and different across Sites. Email and name are intended for display or contact purposes.

SIWC-authenticated workspace sites may also receive
`oai-authenticated-user-full-name` when the user's SIWC profile has a non-empty
`name` claim. The full-name value is percent-encoded UTF-8 and is accompanied by
`oai-authenticated-user-full-name-encoding: percent-encoded-utf-8`.

Treat the full name as optional and fall back to email when it is absent:

```tsx
import { headers } from "next/headers";

export default async function Home() {
  const requestHeaders = await headers();
  const userId = requestHeaders.get("oai-authenticated-user-id");
  const email = requestHeaders.get("oai-authenticated-user-email");
  const encodedFullName = requestHeaders.get("oai-authenticated-user-full-name");
  const fullName =
    encodedFullName &&
    requestHeaders.get("oai-authenticated-user-full-name-encoding") ===
      "percent-encoded-utf-8"
      ? decodeURIComponent(encodedFullName)
      : null;

  const displayName = fullName ?? email;
  // ...
}
```

## Optional Dispatch-Owned ChatGPT Sign-In

Import the ready-to-use helpers from `app/chatgpt-auth.ts` when the site needs
optional or required ChatGPT sign-in:

- Use `getChatGPTUser()` for optional signed-in UI.
- Use `requireChatGPTUser(returnTo)` for server-rendered pages that should send
  anonymous visitors through Sign in with ChatGPT.
- Use `chatGPTSignInPath(returnTo)` and `chatGPTSignOutPath(returnTo)` for
  browser links or actions.
- Pass a same-origin relative `returnTo` path for the destination after sign-in
  or sign-out. The helper validates and safely encodes it.
- Mark protected pages with `export const dynamic = "force-dynamic"` because
  they depend on per-request identity headers.

Dispatch owns `/signin-with-chatgpt`, `/signout-with-chatgpt`, `/callback`, the
OAuth cookies, and identity header injection. Do not implement app routes for
those reserved paths. Routes that do not import and call the helper remain
anonymous-compatible.

SIWC establishes identity only; it does not prove workspace membership. Use the
Sites hosting platform's access policy controls for workspace-wide restrictions,
or enforce explicit server-side membership or allowlist checks.

Use SIWC for account pages, user-specific dashboards, saved records, and write
actions tied to the current ChatGPT user. Leave public content anonymous.

## Useful Commands

- `npm run dev`: start local development
- `npm run build`: verify the vinext build output
- `npm run sync:dashboard`: regenerate the hosted dashboard assets
- `npm test`: build the Site and verify its anonymous sign-in boundary
- `npm run db:generate`: generate Drizzle migrations after schema changes

## Learn More

- [vinext Documentation](https://github.com/cloudflare/vinext)
- [Drizzle D1 Guide](https://orm.drizzle.team/docs/get-started/d1-new)
