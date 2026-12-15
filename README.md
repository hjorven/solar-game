# Solar Sails (working title)

An idle game about wrapping a star in solar sails. You start with a single 1 W solar cell on a small
satellite and end by catching the light of an entire sun. Every phase zooms the camera out by an order
of magnitude: satellite, space station, Moon, asteroid belt, Mercury orbit. Seven stars, each with one
new rule, then an endless mode.

- 3D scene with Three.js (WebGL 2), rendered as a 1-bit dither in two tones plus one accent colour per star
- PC, tablet and phone layouts, English first, German included
- No backend, no ads, no tracking. Progress is stored in `localStorage` and can be exported as text

Live: https://solar.jorven.de (address may change once the final name is chosen)

## Development

```bash
npm ci
npm run dev          # local dev server
npm test             # unit and balance (golden) tests, vitest
npm run typecheck    # tsc --noEmit
npm run build        # production build into dist/
npm run e2e          # Playwright UI tests (needs a build)
npm run balance      # balance tool: test player against the real core
```

`?debug=1` opens a debug panel (time lapse, jump to phase or star).

## Structure

| Folder | Content |
|---|---|
| `src/core/` | pure game logic, no DOM, deterministic 100 ms tick, all numbers in `balance.ts` |
| `src/render/` | Three.js scene, dither shaders, five boards |
| `src/ui/`, `src/i18n/`, `src/styles/` | DOM interface, texts (en/de), design tokens |
| `src/audio/` | Web Audio, no sound files |
| `src/platform/` | storage, single-tab lock, lifecycle |
| `tools/` | balance tool, screenshots, icons, reference simulation |
| `tests/` | unit, golden balance tests, Playwright |

## Hosting

Cloudflare Worker `jorven-solar-game` with static assets only (`wrangler.jsonc`), served from exactly one
address because save games are per origin.

## Deutsch

Sonnensegel ist ein Idle-Spiel: Aus einer Solarzelle mit 1 Watt wird ein Schwarm, der eine ganze Sonne
umhüllt. Englisch ist die Hauptsprache, Deutsch ist im Spiel umschaltbar.

## License

MIT
