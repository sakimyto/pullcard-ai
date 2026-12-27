# PullCard AI

Read [docs/FEATURE_MAP.md](docs/FEATURE_MAP.md) for routes, source files, and tests.
Check [SECURITY.md](SECURITY.md) before changing GitHub access, caching, or gallery consent.

- Preserve the 301 redirects from both legacy hosts to pullcard.sakimyto.com.
- Keep analyzers pure with typed inputs and outputs. Use fixtures instead of live GitHub requests in tests.
- Render cards in pure SVG without foreignObject or Satori. Keep artwork independent of [page design](DESIGN.md) and [site styles](src/site-design.ts).
- For UI and motion work, follow the relevant [design skills](https://github.com/emilkowalski/skills). Use break-ui for layout stress tests, mobile-native for mobile changes, and unslop for generic visual patterns.
- Respect reduced motion. Keep previews and decorative motion still or stop within 4.5 seconds. Keep interactive controls separate.

Use `bun run dev` locally. Run `bun run test` through Vitest so the PNG tests load fonts and Wasm.
Run `bun run typecheck`, `bun run lint`, and `python3 scripts/check-agent-docs-hygiene.py` before submitting.
