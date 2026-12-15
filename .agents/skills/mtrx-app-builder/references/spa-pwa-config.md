# SPA & PWA Configuration Guide (`mtrx.config.json`)

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `entry` | `string` | `"examples/mobile-app/app.mtrx"` | Main `.mtrx` source file |
| `outDir` | `string` | `"dist"` | Build output directory |
| `mode` | `"spa" \| "pwa"` | `"pwa"` | Generates a simple SPA or a full installable PWA |
| `title` | `string` | `"MTRX App"` | HTML title and PWA application name |
| `port` | `number` | `4173` | `yarn dev` server port |
| `inline` | `boolean` | `false` | Bundles HTML+CSS+JS into a single `index.html` file |
| `strictTypeCheck` | `boolean` | `true` | Enables full TypeScript checking |
| `pwa.shortName` | `string` | `"MTRX"` | Short name shown under the mobile home screen icon |
| `pwa.themeColor` | `string` | `"#6366f1"` | Mobile status bar color |
| `pwa.backgroundColor` | `string` | `"#090d16"` | Splash screen background color |
| `pwa.display` | `string` | `"standalone"` | `"standalone"`, `"minimal-ui"`, `"fullscreen"`, or `"browser"` |
| `pwa.cacheStrategy` | `string` | `"stale-while-revalidate"` | Strategy for the generated Service Worker (`sw.js`) |

## Switch from SPA to PWA in 1 Line

```json
{
  "entry": "examples/mobile-app/app.mtrx",
  "mode": "pwa"
}
```

Setting `"mode"` to `"spa"` skips Service Worker and manifest generation while keeping the SPA router and `404.html`.
