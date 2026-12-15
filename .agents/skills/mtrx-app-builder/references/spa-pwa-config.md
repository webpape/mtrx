# Guide de Configuration SPA & PWA (`mtrx.config.json`)

| Clé | Type | Défaut | Description |
| :--- | :--- | :--- | :--- |
| `entry` | `string` | `"examples/mobile-app/app.mtrx"` | Fichier source `.mtrx` principal |
| `outDir` | `string` | `"dist"` | Dossier de sortie du build |
| `mode` | `"spa" \| "pwa"` | `"pwa"` | Génère une SPA simple ou une PWA complète installable |
| `title` | `string` | `"MTRX App"` | Titre HTML et nom de l'application PWA |
| `port` | `number` | `4173` | Port du serveur `yarn dev` |
| `inline` | `boolean` | `false` | Empaquette HTML+CSS+JS dans un seul fichier `index.html` |
| `strictTypeCheck` | `boolean` | `true` | Active la vérification TypeScript complète |
| `pwa.shortName` | `string` | `"MTRX"` | Nom court affiché sous l'icône mobile |
| `pwa.themeColor` | `string` | `"#6366f1"` | Couleur de la barre d'état mobile |
| `pwa.backgroundColor` | `string` | `"#090d16"` | Couleur de l'écran de démarrage (splash screen) |
| `pwa.display` | `string` | `"standalone"` | `"standalone"`, `"minimal-ui"`, `"fullscreen"` ou `"browser"` |
| `pwa.cacheStrategy` | `string` | `"stale-while-revalidate"` | Stratégie du Service Worker généré (`sw.js`) |

## Basculer de SPA à PWA en 1 ligne

```json
{
  "entry": "examples/mobile-app/app.mtrx",
  "mode": "pwa"
}
```

Passer `"mode"` à `"spa"` supprime la génération du Service Worker et du manifeste tout en conservant le routeur SPA et `404.html`.
