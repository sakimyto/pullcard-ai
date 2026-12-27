# PullCard AI

Your AI coding style, as a trading card. Pick your theme and glow, then embed the result with one line of markdown.

[![AI Builder Trading Card](https://pullcard.sakimyto.com/?user=sakimyto&theme=dark&glow=holo)](https://pullcard.sakimyto.com/?theme=dark&glow=holo#sakimyto)

## Add to your README

Copy this into your GitHub profile README and replace `YOUR_USERNAME`:

```markdown
[![AI Builder Trading Card](https://pullcard.sakimyto.com/?user=YOUR_USERNAME&theme=dark&glow=soft)](https://pullcard.sakimyto.com/?theme=dark&glow=soft#YOUR_USERNAME)
```

<details>
<summary>Editor themes — Dracula, Nord, Gruvbox, Tokyo Night, Catppuccin, One Dark, Monokai, Solarized, Synthwave, Matrix</summary>

Swap `theme=` for any of these. The palettes come from the editor themes themselves, so
the card matches the setup you actually work in.

```markdown
[![AI Builder Trading Card](https://pullcard.sakimyto.com/?user=YOUR_USERNAME&theme=dracula&glow=soft)](https://pullcard.sakimyto.com/?theme=dracula&glow=soft#YOUR_USERNAME)
```

`light` · `dark` · `dracula` · `nord` · `gruvbox` · `tokyo-night` · `catppuccin` ·
`one-dark` · `monokai` · `solarized-dark` · `solarized-light` · `synthwave` · `matrix`

</details>

Or visit the [card builder](https://pullcard.sakimyto.com/) — summon, copy, paste. Done in 60 seconds.

## The card

| Element | Description |
|---------|-------------|
| **Custom finish** | 13 editor themes × 4 glows (Clean, Soft, Neon, animated Holo) — appearance is personal, not a rank |
| **Archetype** | Your collaboration class: AI Native, Pair Programmer, Delegator, or Selective User |
| **Generative art** | A geometric artwork seeded by your username — unique to you, reproducible forever |
| **Stats** | VELOCITY (commit cadence), DIVERSITY (tools × usage spread), CONSISTENCY (active weeks) — each 0-100 |
| **Loadout** | AI tools detected from commit evidence (`Co-Authored-By`, generator markers, bots), plus `equipped` badges from config files like `CLAUDE.md` / `.cursorrules` |
| **Serial** | Card number derived from your username hash |

### The gallery is opt-in

Anyone can summon a card by GitHub login. Installing the GitHub App on your own account
opts you into the **Recently summoned** gallery. After you uninstall it, a successful
card request that refreshes the data can remove the entry automatically.

Card stats cover the last 12 weeks. If the app can read private repositories, their
activity can affect your public card and share image. See [data access and gallery consent](SECURITY.md).

## Parameters

| Parameter | Description | Default |
|-----------|-------------|---------|
| `user` | GitHub username (required) | - |
| `theme` | `light`, `dark`, `dracula`, `nord`, `gruvbox`, `tokyo-night`, `catppuccin`, `one-dark`, `monokai`, `solarized-dark`, `solarized-light`, `synthwave`, `matrix` | `light` |
| `glow` | `none`, `soft`, `neon`, or `holo` | `soft` |

## Self-hosting

1. Fork this repo
2. Create a GitHub App with `Repository contents: read` permission
3. Install the App on your account. Select only public repositories to exclude private activity.
4. Create the KV namespace and update `wrangler.toml` with its id: `bunx wrangler kv namespace create DEVCARD_KV`
5. Deploy to Cloudflare Workers:

```bash
bun install
cp .env.example .env  # Set GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, GITHUB_APP_INSTALLATION_ID
bunx wrangler deploy
```

## Deploying

Deploys are manual and intentionally so -- CI runs the tests but never ships.
Automating it would mean minting a long-lived Cloudflare API token and storing
it in repo secrets, which is a poor trade for a single-Worker project. `wrangler`
uses your own OAuth session instead.

```bash
bun run test && bunx wrangler deploy
```

## Development

See the [feature map](docs/FEATURE_MAP.md) for routes, source files, and verification commands.

```bash
bun install
bun run test
bun run dev
```

## License

MIT


### Heading wrapping (2026-11-06)

Headings inherit normal line wrapping without `text-wrap: balance`. Card content, generation, themes, routes, and SEO stay unchanged.
