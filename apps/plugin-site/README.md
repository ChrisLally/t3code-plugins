# Plugin site

Run `pnpm --dir apps/plugin-site dev` from the repository root. Edit the guides in
`docs/user/` and the landing page in `pages/index.astro`. The sidebar in
`blume.config.ts` selects the published guides and their order.

Run `pnpm --dir apps/plugin-site build` to validate links and generate `dist/`.
For verification while the dev server is running, use
`pnpm --dir apps/plugin-site exec blume build --isolated` instead.

## Cloudflare Workers Builds

Connect this repository to a Worker named `t3code-plugin-site` with these settings.

| Setting           | Value                 |
| ----------------- | --------------------- |
| Production branch | `main`                |
| Root directory    | `apps/plugin-site`    |
| Build command     | `pnpm build`          |
| Deploy command    | `npx wrangler deploy` |

Wrangler deploys the static site and attaches `plugins.christopherlally.com` using
`wrangler.jsonc`. Use the Cloudflare account that manages `christopherlally.com`.

For build watch paths, include `apps/plugin-site/*`, `docs/user/plugins*.md`,
`package.json`, `pnpm-workspace.yaml` and `pnpm-lock.yaml` from the repository root.
