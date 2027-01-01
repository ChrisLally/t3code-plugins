# Plugin site

Run `pnpm --dir apps/plugin-site dev` from the repository root. Edit the guides in
`docs/user/` and the landing page in `pages/index.astro`. The sidebar in
`blume.config.ts` selects the published guides and their order.

Run `pnpm --dir apps/plugin-site build` to validate links and generate `dist/`.
For verification while the dev server is running, use
`pnpm --dir apps/plugin-site exec blume build --isolated` followed by
`pnpm --dir apps/plugin-site exec node homeCard.mjs .blume-verify/dist` instead.

## Cloudflare Workers Builds

Connect this repository to a Worker named `t3code-plugins` with these settings.

- Production branch `main`
- Root directory `apps/plugin-site`
- Build variable `SKIP_DEPENDENCY_INSTALL=true`
- Build command `pnpm --filter t3code-plugin-site install --frozen-lockfile && pnpm build`
- Deploy command `npx wrangler deploy`

The filter selects the website workspace package so the build skips unrelated
dependencies such as Expo and React Native.

Wrangler deploys the Worker and static site and attaches `plugins.christopherlally.com` using
`wrangler.jsonc`. Use the Cloudflare account that manages `christopherlally.com`.

For build watch paths, include `apps/plugin-site/*`, `docs/user/plugins*`,
`apps/web/src/plugins/catalog.ts`, `apps/web/src/plugins/package.ts`,
`package.json`, `pnpm-workspace.yaml` and `pnpm-lock.yaml` from the repository root.

## Community catalog

The Worker reads [the public catalog](https://github.com/ChrisLally/t3code-plugin-catalog)
on demand. After five minutes, the next visit gets the cached list while the
Worker refreshes it in the background. Each location can keep the last successful
response for up to a day. A cold cache needs a successful GitHub request.
Publish changes to the catalog’s `main` branch. No website build is needed.
Reload an open page to see changes after the refresh completes.

Each refresh makes two GitHub requests, one for the latest commit and one for the catalog’s generated `index.json`. Neither uses GitHub’s rate-limited API. Workers Logs in Cloudflare keep catalog errors, including GitHub’s response. The site shows plugins in catalog order and fails if that file is missing or invalid. Icons and screenshots load from `/catalog/images/<name>/<file>` as they come into view. The Worker fetches only images the manifest declares, checks their format and caches them by commit.

The demo and Browse use `/api/catalog`, which returns `plugins` and `packs` from one revision. Pack pages at `/catalog/packs/<id>` link to individual plugin pages in catalog-defined order. Each `/catalog/<name>` page loads its
README from the same commit as the listing. The source link
points to that commit. The installation URL follows the plugin folder on `main`.
The site reuses the frontend manifest and image validators and never runs plugin code.

## Link previews

The production build replaces Blume’s homepage card with a custom 1200 × 630 PNG.
The Worker renders plugin cards on demand from the first screenshot or the plugin
icon and caches them by catalog commit for a day. Both use the DM Sans fonts in
`apps/mobile-nitro/src/assets/fonts`. Include that directory in build watch paths.
