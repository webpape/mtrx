import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { compileMtrx, formatDiagnostics } from '@mtrx/compiler';
import { MtrxConfig } from './config.js';
import { generateManifestJson, generateServiceWorkerJs, generateSvgIcon } from './builder.js';

interface DevApiItem {
  id: number;
  title: string;
  cat: string;
  price: string;
  desc: string;
  badge: string;
}

const DEMO_DISCOVER_ITEMS: DevApiItem[] = [
  { id: 101, title: 'Café Artisanal & Torréfaction', cat: 'Courses', price: '4,80 $', desc: 'Cashback 3% • 120m de vous', badge: '🔥 Populaire' },
  { id: 102, title: 'Pass Transport Mensuel', cat: 'Voyage', price: '97,00 $', desc: 'Renouvellement auto • Éligible éco-bonus', badge: '🚆 Mobilité' },
  { id: 103, title: 'Cloud GPU & API IA', cat: 'Tech', price: '19,00 $', desc: 'Facturation au token • -82% avec MTRX', badge: '⚡ IA' },
  { id: 104, title: 'Épicerie Bio Locale', cat: 'Courses', price: '64,50 $', desc: 'Panier de saison • Livraison 30 min', badge: '🌿 Bio' },
  { id: 105, title: 'Fibre Optique 1 Gbps', cat: 'Maison', price: '55,00 $', desc: 'Débit symétrique • Latence 2 ms', badge: '🏠 Maison' },
  { id: 106, title: 'Vol Montréal → Tokyo', cat: 'Voyage', price: '890,00 $', desc: 'Alerte prix actif • Meilleur tarif du mois', badge: '✈ Promo' },
  { id: 107, title: 'Casque Audio ANC Pro', cat: 'Tech', price: '249,00 $', desc: 'Autonomie 40h • Garantie 2 ans', badge: '🎧 Tech' },
];

/**
 * Ultra-fast MTRX Dev Server with sub-millisecond in-memory compilation & stateful SSE HMR.
 * Faster than Vite: zero dependency pre-bundling, zero Rollup graph, direct AST -> ES module swap.
 */
export async function startDevServer(cwd: string, config: MtrxConfig): Promise<http.Server> {
  const bootStart = performance.now();
  const entryAbs = path.resolve(cwd, config.entry);

  if (!fs.existsSync(entryAbs)) {
    throw new Error(`Entry file not found: ${entryAbs}`);
  }

  let currentJs = '';
  let currentCss = '';
  let currentApiHandler: ((req: {
    method: string;
    path: string;
    query: Record<string, string>;
    body: unknown;
    headers: Record<string, string>;
  }) => Promise<{ matched: boolean; status: number; data: unknown }>) | null = null;
  let lastError: string | null = null;
  let version = 1;
  const sseClients = new Set<http.ServerResponse>();
  const watchers = new Map<string, fs.FSWatcher>();

  const watchFile = (filePath: string) => {
    if (watchers.has(filePath) || !fs.existsSync(filePath)) return;
    let watchDebounce: NodeJS.Timeout | null = null;
    const w = fs.watch(filePath, () => {
      if (watchDebounce) clearTimeout(watchDebounce);
      watchDebounce = setTimeout(() => compileFast(path.basename(filePath)), 12);
    });
    watchers.set(filePath, w);
  };

  const compileFast = (reason: string) => {
    const src = fs.readFileSync(entryAbs, 'utf-8');
    // Fast path for sub-ms HMR: syntax + codegen immediately, full TS semantic check async!
    const res = compileMtrx(src, {
      title: config.title,
      mode: config.mode,
      baseDir: path.dirname(entryAbs),
      themeColor: config.pwa?.themeColor,
      strictTypeCheck: false,
      devHmr: true,
    });

    if (res.ok && res.output) {
      // `api.example.com` is a reserved documentation host: serve it from the built-in demo API in dev
      currentJs = res.output.js.replaceAll('https://api.example.com/', '/api/');
      currentCss = res.output.css;
      lastError = null;
      version++;

      // Watch any newly imported `.mtrx` modules for multi-file HMR
      for (const imp of res.importedFiles) watchFile(imp);

      // Hot-reload co-located `api GET/POST ...` routes directly in memory!
      if (res.output.serverApiJs) {
        try {
          const runnable =
            res.output.serverApiJs
              .replace(/^export const routes = /m, 'const routes = ')
              .replace(/^export async function handleApiRequest/m, 'async function handleApiRequest') +
            '\nreturn handleApiRequest;';
          currentApiHandler = new Function(runnable)() as typeof currentApiHandler;
        } catch (err) {
          console.error('\x1b[31m✖ [MTRX API Load Error]\x1b[0m', err);
        }
      } else {
        currentApiHandler = null;
      }

      console.log(
        `\x1b[36m⚡ [MTRX HMR]\x1b[0m ${reason} compiled in \x1b[32m${res.compileTimeMs.toFixed(2)}ms\x1b[0m (v${version})`
      );
      broadcast({ type: 'update', version, compileTimeMs: Number(res.compileTimeMs.toFixed(2)) });

      // Non-blocking background TypeScript strict verification
      if (config.strictTypeCheck !== false) {
        setImmediate(() => {
          const strictRes = compileMtrx(src, {
            strictTypeCheck: true,
            mode: config.mode,
            baseDir: path.dirname(entryAbs),
          });
          if (!strictRes.ok) {
            const msg = formatDiagnostics(strictRes.diagnostics, config.entry);
            lastError = msg;
            console.error(`\x1b[31m✖ [MTRX TypeCheck]\x1b[0m\n${msg}`);
            broadcast({ type: 'error', message: msg });
          }
        });
      }
    } else {
      const msg = formatDiagnostics(res.diagnostics, config.entry);
      lastError = msg;
      console.error(`\x1b[31m✖ [MTRX Error]\x1b[0m\n${msg}`);
      broadcast({ type: 'error', message: msg });
    }
  };

  const broadcast = (payload: Record<string, unknown>) => {
    const data = `data: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      client.write(data);
    }
  };

  compileFast('Initial');
  watchFile(entryAbs);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    // Execute co-located `api GET/POST ...` routes defined inside the `.mtrx` file!
    if (currentApiHandler && !url.pathname.startsWith('/__mtrx_')) {
      const chunks: Buffer[] = [];
      if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
        for await (const ch of req) chunks.push(Buffer.isBuffer(ch) ? ch : Buffer.from(ch));
      }
      let body: unknown = null;
      if (chunks.length > 0) {
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf-8')); } catch {}
      }
      const query = Object.fromEntries(url.searchParams.entries());
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers[k] = v;
      }
      try {
        const apiRes = await currentApiHandler({
          method: (req.method ?? 'GET').toUpperCase(),
          path: url.pathname,
          query,
          body,
          headers,
        });
        if (apiRes.matched) {
          res.writeHead(apiRes.status, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify(apiRes.data));
          return;
        }
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
        return;
      }
    }

    // SSE HMR channel
    if (url.pathname === '/__mtrx_hmr') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write(`data: ${JSON.stringify({ type: 'connected', version })}\n\n`);
      if (lastError) {
        res.write(`data: ${JSON.stringify({ type: 'error', message: lastError })}\n\n`);
      }
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    // Live compiled ES module (instant in-memory serve, zero disk I/O)
    if (url.pathname === '/__mtrx_app.js') {
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(currentJs);
      return;
    }

    // Live CSS endpoint
    if (url.pathname === '/__mtrx_app.css') {
      res.writeHead(200, {
        'Content-Type': 'text/css; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(currentCss);
      return;
    }

    // Built-in demo API endpoint for Explorer / Pulse search testing (supports ?q=error to test ⚠↻ retry!)
    if (url.pathname === '/api/discover' || url.pathname === '/api/items') {
      const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
      if (q === 'error' || q === 'err') {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Simulated network error for MTRX retry test' }));
        return;
      }
      const filtered = q
        ? DEMO_DISCOVER_ITEMS.filter(
            (item) =>
              item.title.toLowerCase().includes(q) ||
              item.cat.toLowerCase().includes(q) ||
              item.desc.toLowerCase().includes(q)
          )
        : DEMO_DISCOVER_ITEMS;
      // Tiny simulated latency (120ms) so skeletons ⏳◌3 are visibly smooth during search
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(filtered));
      }, 120);
      return;
    }

    // PWA assets served dynamically in dev mode when mode === 'pwa'
    if (config.mode === 'pwa') {
      if (url.pathname === '/manifest.webmanifest') {
        res.writeHead(200, { 'Content-Type': 'application/manifest+json' });
        res.end(generateManifestJson(config));
        return;
      }
      if (url.pathname === '/sw.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript' });
        res.end(generateServiceWorkerJs(config, `dev-v${version}`));
        return;
      }
      if (url.pathname === '/icon-192.svg' || url.pathname === '/icon-512.svg') {
        res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
        res.end(generateSvgIcon(config));
        return;
      }
    }

    // SPA fallback: serve the HMR shell HTML for any route
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(buildDevShellHtml(config));
  });

  server.on('close', () => {
    for (const w of watchers.values()) w.close();
    for (const c of sseClients) c.end();
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, '127.0.0.1', () => resolve());
  });

  const bootMs = (performance.now() - bootStart).toFixed(1);
  console.log('');
  console.log(`  \x1b[1m\x1b[35mMTRX v2.0\x1b[0m  ready in \x1b[32m${bootMs} ms\x1b[0m`);
  console.log(`  ➜  Local:   \x1b[36mhttp://127.0.0.1:${config.port}/\x1b[0m`);
  console.log(`  ➜  Entry:   ${config.entry}`);
  console.log(`  ➜  Mode:    \x1b[33m${config.mode.toUpperCase()}\x1b[0m (stateful sub-ms HMR active)`);
  console.log('');

  return server;
}

function buildDevShellHtml(config: MtrxConfig): string {
  const isPwa = config.mode === 'pwa';
  const themeColor = config.pwa?.themeColor ?? '#6366f1';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" content="${themeColor}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap">
  ${isPwa ? '<link rel="manifest" href="/manifest.webmanifest">' : ''}
  <title>${config.title}</title>
  <script>try{const t=localStorage.getItem("mtrx-theme");if(t==="1"||t==="0"){document.documentElement.dataset.theme=t;document.querySelector('meta[name="color-scheme"]').content=t==="1"?"dark":"light";}}catch{}</script>
  <style id="mtrx-overlay-css">
    #mtrx-err-overlay{position:fixed;inset:0;z-index:99999;background:rgba(9,13,22,0.92);color:#fecaca;padding:24px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;overflow:auto;display:none}
    #mtrx-hmr-badge{position:fixed;top:8px;right:8px;z-index:9999;padding:4px 10px;border-radius:999px;background:#10b981;color:#fff;font:600 11px/1 system-ui;opacity:0;transition:opacity .25s;pointer-events:none}
  </style>
</head>
<body>
  <div id="app"></div>
  <pre id="mtrx-err-overlay"></pre>
  <div id="mtrx-hmr-badge"></div>
  <script type="module">
    window.__MTRX_STATE__ = window.__MTRX_STATE__ || {};
    let currentApp = null;
    const overlay = document.getElementById("mtrx-err-overlay");
    const badge = document.getElementById("mtrx-hmr-badge");
    let badgeTimer = null;

    function showBadge(txt) {
      badge.textContent = txt;
      badge.style.opacity = "1";
      clearTimeout(badgeTimer);
      badgeTimer = setTimeout(() => { badge.style.opacity = "0"; }, 1400);
    }

    async function loadApp(ver, ms) {
      const t0 = performance.now();
      const mod = await import("/__mtrx_app.js?v=" + ver + "&t=" + Date.now());
      let styleEl = document.getElementById("mtrx-styles");
      if (!styleEl) {
        styleEl = document.createElement("style");
        styleEl.id = "mtrx-styles";
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = mod.styles;
      if (currentApp) currentApp.unmount();
      currentApp = mod.mount("#app");
      overlay.style.display = "none";
      const total = (performance.now() - t0).toFixed(1);
      if (ms !== undefined) showBadge("⚡ HMR " + ms + "ms (swap " + total + "ms)");
    }

    loadApp(0);

    const es = new EventSource("/__mtrx_hmr");
    es.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === "update") loadApp(msg.version, msg.compileTimeMs);
      if (msg.type === "error") {
        overlay.textContent = "MTRX Compilation / Type Error\\n\\n" + msg.message;
        overlay.style.display = "block";
      }
    };
  </script>
</body>
</html>`;
}
