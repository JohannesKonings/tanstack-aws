# Dark AWS architecture posters

Style matches the dark “neon card” AWS architecture poster (official AWS Architecture Icons, numbered glowing edges, two-column “How it works”, IaC footer). Not Archify and not `diagram-design`.

This is **not** the `/docs-diagrams` pipeline (`docs/diagrams/*.html`). Do not drop these into that folder expecting `diagram-design` to own them.

## Files

| File               | Role                                                                                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `poster.css`       | Shared look: canvas, type, glowing cards, cloud/region/lambda/browser frames, edges, badges, How it works, IaC bar.                                                                              |
| `posterlib.ts`     | Icon data-URIs, cards, orthogonal SVG edges, numbered badges, legend, HTML shell.                                                                                                                |
| `build-runtime.ts` | Webapp runtime poster (from CDK).                                                                                                                                                                |
| `build-webapp-admin.ts` | Webapp admin runtime poster (from CDK).                                                                                                                                                     |
| `build-db.ts`      | TanStack DB + DynamoDB implementation layout + content (from app code).                                                                                                                          |
| `icons/`           | Only the official SVGs these posters use, from [AWS Architecture Icons](https://aws.amazon.com/architecture/icons/) package `Icon-package_07312026` (31 Jul 2026). Do not restyle the icons. |
| `*.html`           | Generated. Links `poster.css`. Icons are inlined as data URIs.                                                                                                                                   |
| `*.png`            | Generated screenshot, 2448×2621.                                                                                                                                                                 |
| `render.sh`        | Rebuild HTML and PNG.                                                                                                                                                                            |

## Make another poster

1. Copy `build-runtime.ts` or `build-db.ts`.
2. Set `nodes`: `[id, x, y, icon filename or null, title, subtitle, border color, kind]`.
   - `kind`: `aws` (official 64px service icon), `actor` (user resource icon), `code` (no AWS icon, colored dot).
   - Optional 9th value `true` adds a `×2` chip.
3. Set `colors` (step id → color), `edges` as `[step, [[x, y], ...], [badgeX, badgeY], arrowEnd, arrowStart]`. Coordinates are CSS pixels on the 1360×1456 canvas. Cards are 210×92 (`actor` 190×92).
4. Set group layout in the `layout` CSS string (`.cloud`, `.region`, and so on). Those rules only set position/size; the look stays in `poster.css`.
5. Write the `legend` in step order. Keep claims tied to the current code/CDK.
6. From this directory run `vpx ./build-<name>.ts`, then the Chrome screenshot in `render.sh`.
7. Visually check that edges do not run through cards.

## Render

```bash
./render.sh
```

`render.sh` runs the TypeScript builders with `vpx` (this repo's TypeScript runner; no extra package), then headless Chrome, `--force-device-scale-factor=1.8 --window-size=1360,1456`. Fonts: Inter, Figtree, DM Sans.

## Caveats already known

- Webapp: WAF is an association on that CloudFront distribution, not a separate request hop (the poster draws the link without an arrowhead). API Gateway is the origin. Webapp admin has no WebACL and no API Gateway; CloudFront calls the Lambda Web Function endpoint with SigV4 origin access control. `SseApi` is unused; SSE is `/api/persons-stream` on the webapp event function. No cost figure in the repo, so no green cost pill.
- Aurora on both runtime posters is the shared PostgreSQL Serverless v2 cluster: min 0 ACU, max 4 ACU, auto-pause after 10 idle minutes, Data API only.
- DB: ElectroDB 3 sort keys are `$person_1` and `$<entity>_1#id_<id>`. GSI1 pk values: `PERSONS` | `ADDRESSES` | `BANKACCOUNTS` | `CONTACTS` | `EMPLOYMENTS`. The pill is `TanStack DB`.
