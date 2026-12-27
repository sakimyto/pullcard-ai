# PullCard AI security model

## What a public card reveals

Anyone can request a card or share image by GitHub login. The default scope is
public activity over the last 12 weeks. The [Worker](api/index.ts) looks up the
profile owner's GitHub App installation and falls back to the configured
installation if the lookup fails.

Grant only `Repository contents: read`. Limit the installation to public
repositories if you want to exclude private activity. The [GraphQL client](src/github/client.ts)
combines public results with private repositories and contributions visible to
the installation. The [queries](src/github/queries.ts) can read commit messages
and language data. Anyone can see the resulting statistics and tool signals.

The [SVG card](src/svg/v2/cardV2.ts) displays `public 12wk` or `all repos · 12wk`
depending on whether the client found private repositories or private contributions.
The [share image](src/svg/v2/ogShare.ts) always says `public · 12wk` even when
private activity influenced the statistics. The caption does not enforce access.

## Gallery consent and removal

Installing the app on your account opts you into the [gallery](src/gallery.ts).
A successful non-preview card render can add your login and display metadata.
Requesting another person's card cannot opt that person in.
The public `/api/gallery` response includes only selected display fields.

After you uninstall the app, the Worker removes the entry automatically on a
successful SVG request that refreshes the card data and finds no installation.
Cached responses can delay removal. Entries expire 90 days after the last write.

## Storage and credentials

Keep `GITHUB_APP_PRIVATE_KEY` in a Worker secret. Configure `GITHUB_APP_ID`
and the fallback `GITHUB_APP_INSTALLATION_ID` in the Worker environment.
Keep private keys and installation tokens out of Git, logs, responses, and KV.

The [Worker configuration](wrangler.toml) binds `DEVCARD_KV` for gallery entries,
upstream request limits, and cached card data including the opt-in flag.
The [cache](src/cache.ts) treats data as fresh for six hours and can serve it
on upstream errors until it reaches 24 hours old. [Render analytics](src/analytics.ts)
can record the login, appearance, result type, and cache state independently of gallery consent.

## Browser defenses

The Worker validates logins and normalizes theme and glow values.
[SVG helpers](src/svg/utils.ts) escape dynamic text as XML to prevent markup
injection and cross-site scripting. Image responses use a sandboxed Content
Security Policy and `nosniff` while allowing cross-site image embeds.
HTML responses deny framing and restrict resource origins. The HTML policy
allows inline scripts, so escaping still matters. See the [header tests](tests/security-headers.test.ts).

## Deployment

[CI](.github/workflows/ci.yml) has read-only repository access and runs
`bunx wrangler deploy --dry-run` to check the bundle. A maintainer
[deploys manually](README.md#deploying) with Wrangler using a local OAuth session.
GitHub Actions needs no long-lived Cloudflare API token.
