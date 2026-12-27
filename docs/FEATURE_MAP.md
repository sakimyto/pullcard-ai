# PullCard AI feature map

[Wrangler](../wrangler.toml) starts the [Cloudflare Worker](../api/index.ts).
Both legacy hosts redirect to `pullcard.sakimyto.com` with HTTP 301.

| Request | Implementation | Tests |
| --- | --- | --- |
| `/` without a login | The [builder](../src/landing.ts) loads bundled fonts and the site icon. | [Landing page](../tests/landing.test.ts), [assets](../tests/site-assets.test.ts) |
| `/?user=<login>` | The [handler](../src/handler.ts) renders an [SVG card](../src/svg/v2/cardV2.ts) with [themes](../src/svg/themes.ts), [glow frames](../src/svg/v2/frame.ts), and [generative art](../src/svg/v2/art.ts) seeded by the [login](../src/card/serial.ts). | [Card snapshots](../tests/svg/v2/cardV2.test.ts), [art](../tests/svg/v2/art.test.ts) |
| Link previews and `/og?user=<login>` | Recognized bots receive Open Graph HTML. The [preview renderer](../src/ogp.ts) converts a [landscape SVG](../src/svg/v2/ogShare.ts) to PNG. | [Worker routes](../tests/api.test.ts), [PNG output](../tests/ogp.test.ts) |
| `/api/gallery` | The [gallery](../src/gallery.ts) reads recent opt-in entries from `DEVCARD_KV`. Installing the GitHub App opts an account in. | [Gallery](../tests/gallery.test.ts) |
| `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/.well-known/llms.txt` | [Discovery](../src/discovery.ts) handles GET and HEAD without GitHub, storage, or quota checks. | [Discovery](../tests/discovery.test.ts) |

## Card data

The Worker uses a GitHub App installation to run [GraphQL queries](../src/github/queries.ts).
The [client](../src/github/client.ts) combines public activity with any accessible
private activity. The [analyzers](../src/analyzers/) use a [12-week commit window](../src/analyzers/window.ts)
for stats and a separate year of contributions for the activity graph.
SVG and PNG requests share [cached](../src/cache.ts) results by login across themes.
See [security and consent](../SECURITY.md), [client tests](../tests/github/client.test.ts),
[handler tests](../tests/handler.test.ts), and [cache tests](../tests/cache.test.ts).

## Verification

Run `bun install --frozen-lockfile`, then `bun run test` for the [Vitest suite](../tests/).
[CI](../.github/workflows/ci.yml) also runs `python3 scripts/check-agent-docs-hygiene.py`,
`bun run typecheck`, `bun run lint`, and `bunx wrangler deploy --dry-run`.
