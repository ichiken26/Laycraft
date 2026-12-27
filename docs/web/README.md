# Laycraft documentation

Live examples for the Laycraft core and Vue packages built from the current checkout. The site uses Nuxt UI and prerendered pages.

## Develop

From the repository root, use Node.js 24 and the Rust/Wasm toolchain described in the root README, then run:

```sh
npm ci
npm run build
cd docs/web
npm ci
npm run dev
```

## Verify

```sh
npm run typecheck
npm run generate
node scripts/verify-output.mjs
npx playwright install chromium webkit
npm run test:browser
BROWSER=webkit EDITOR_ONLY=true npm run test:browser
BROWSER=webkit FONT_ONLY=true npm run test:browser
npm run deploy:dry-run
```

Keep examples in `app/demos/`. Guide previews import the same example source shown in the Code tab. Rebuild the workspace packages after changing the engine or adapter. Installation examples refer to the published npm packages.

Use the [Google developer documentation style guide](https://developers.google.com/style): sentence-case headings, task-oriented instructions, concise active voice, and runnable code.

## Deploy

The [Documentation workflow](../../.github/workflows/docs.yml) builds documentation and engine pull requests and deploys changes to `main` to the existing Worker.

- Worker: `laycraft-docs`
- Custom domain: [laycraft-docs.kokage-studio.com](https://laycraft-docs.kokage-studio.com)
- Output: `.output/public` (static assets)

Add these repository [Actions secrets](https://github.com/ichiken26/Laycraft/settings/secrets/actions):

| Secret | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare API token scoped to the target account and Worker; grant Workers Scripts Edit (or Worker Editor). The explicit custom-domain configuration can require Zone Workers Routes Write for `kokage-studio.com`. |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID that owns `laycraft-docs`. |

Once the secrets exist, open **Actions > Documentation > Run workflow** and select `main`. Future documentation changes deploy automatically.

The deployment verifies the home page, a deep link, and the byte content of the Wasm asset. Pull request builds do not use deployment credentials.
