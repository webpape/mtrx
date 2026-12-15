# `m3e-application` — Complete MTRX + Material 3 Expressive Boilerplate

Complete SaaS / CRM application ready to serve as a **production boilerplate** in **MTRX v3.1** + **Google Material 3 Expressive (`@mtrx/m3-expressive`)**, 100% responsive (**Mobile**, **Tablet**, and **Desktop**), with zero Virtual DOM and zero `innerHTML`.

## Modular Architecture

| File | Role |
| --- | --- |
| `app.mtrx` | 3-mode adaptive shell (Mobile Bottom Nav + Drawer, Tablet Nav Rail, Desktop Sidebar), 5 routed views, DataGrids, interactive charts, native `<dialog>` overlays. |
| `models.mtrx` | Strict TypeScript types (`Order`, `Customer`, `ApiLog`, `ChartPoint`, `Activity`), reusable `C` components (`PageHead`, `EmptyBox`), tabular mock data (`Order[[...]]`). |
| `mock-api.mtrx` | Co-located backend routes (`api GET/POST /api/...`) + client Mock REST API engine (configurable latency, HTTP 500 error + Retry simulation, live log). |
| `mtrx.config.json` | Ready-to-build PWA/SPA configuration. |

## Included Features

- **Adaptive Navigation (Mobile / Tablet / Desktop)** from a single `*N` source:
  - `< 768px` (Mobile): Top App Bar, floating Bottom Nav `[N]`, swipeable Drawer `[D]`
  - `768px – 1023px` (Tablet): compact side Navigation Rail (`86px`)
  - `>= 1024px` (Desktop): permanent Sidebar (`252px`) with monthly goal widget
- **5 routed SPA views**:
  1. `/dashboard`: Hero + OKLCH Studio, 4 live computed KPIs, revenue chart by period (`7d | 30d | 12m`), `M3.prog.wavy` goal, live activity, recent orders, Floating Toolbar & FAB Menu.
  2. `/orders`: **Full DataGrid** — URL-synced search (`?q=`), status filters, multi-column sorting (`▲`/`▼`), multi-row selection + bulk actions (`Mark paid`, `Delete`), pagination (`5 | 10 | 25`), CSV export, `[M3.side]` side inspector, validated creation via `[B]` Bottom Sheet.
  3. `/customers`: **CRM** with `Table / Cards` toggle, plan filters (`Enterprise | Pro | Starter`), sorting, customer inspector + 1-click upgrade, validated `[O]` creation modal.
  4. `/analytics`: interactive **ARR Simulator** (`M3.slider`, `M3.sel`, `M3.date`, `M3.prog.wavy`), breakdown by product, and **Live Mock API Console** (HTTP `GET/POST/PATCH/DELETE` history, `200/201/500` statuses, latency in ms).
  5. `/settings`: M3E theme studio (6 OKLCH colors + dark mode + Comfortable/Compact density persisted in `@local`), validated profile form, latency & API 500 failure simulator, demo reset with `[O]` confirmation modal.

## Commands

```bash
# Run in development (sub-millisecond HMR + co-located API routes)
yarn dev:m3e-app

# Run strict TypeScript checks
yarn mtrx:check --entry examples/m3e-application/app.mtrx

# Build installable production PWA
yarn build:m3e-app
```

## Adapting to a Real Project

To replace the Mock API layer with your own backend, only edit `mockApi(...)` in `mock-api.mtrx` to call `fetch(endpoint, ...)` (or use the co-located `api GET/POST` routes directly in SSR/Edge mode).
