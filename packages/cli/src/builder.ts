import fs from 'node:fs';
import path from 'node:path';
import { compileMtrx, formatDiagnostics, renderProgramToHtml } from '@mtrx/compiler';
import { MtrxConfig } from './config.js';

export interface BuildReport {
  mode: 'spa' | 'pwa' | 'ssg' | 'ssr';
  outDir: string;
  files: Array<{ name: string; bytes: number }>;
  compileTimeMs: number;
  totalBytes: number;
}

/**
 * Compiles an MTRX project into a production SPA, PWA, SSG (prerendered), or SSR (Edge/Node) bundle.
 */
export function buildProject(cwd: string, config: MtrxConfig): BuildReport {
  const entryAbs = path.resolve(cwd, config.entry);
  const outAbs = path.resolve(cwd, config.outDir);

  if (!fs.existsSync(entryAbs)) {
    throw new Error(`Entry file not found: ${entryAbs}`);
  }

  const source = fs.readFileSync(entryAbs, 'utf-8');
  const res = compileMtrx(source, {
    title: config.title,
    mode: config.mode,
    baseDir: path.dirname(entryAbs),
    themeColor: config.pwa?.themeColor ?? '#6366f1',
    minify: true,
    embedStyles: Boolean(config.inline),
    strictTypeCheck: config.strictTypeCheck ?? true,
  });

  if (!res.ok || !res.output) {
    throw new Error(`MTRX build failed:\n${formatDiagnostics(res.diagnostics, config.entry)}`);
  }

  fs.mkdirSync(outAbs, { recursive: true });
  const written: Array<{ name: string; bytes: number }> = [];

  const emit = (relName: string, content: string) => {
    const dest = path.join(outAbs, relName);
    fs.writeFileSync(dest, content, 'utf-8');
    written.push({ name: relName, bytes: Buffer.byteLength(content, 'utf-8') });
  };

  const ssrHtml =
    config.mode === 'ssg' || config.mode === 'ssr'
      ? renderProgramToHtml(res.program)
      : '';

  if (config.inline) {
    emit('index.html', res.output.html);
  } else {
    emit('app.css', res.output.css);
    emit('app.js', res.output.js);
    emit('app.d.ts', res.output.dts);
    emit('index.html', buildSplitHtml(config, ssrHtml));
  }

  // SPA / SSG fallback route
  emit('404.html', fs.readFileSync(path.join(outAbs, 'index.html'), 'utf-8'));

  // SSG: prerender static HTML files for every `[V/<route>]` view for instant SEO & LCP
  if (config.mode === 'ssg') {
    const viewRoutes = res.program.zones
      .filter((z) => z.tag === 'V' && z.route && z.route !== '/')
      .map((z) => z.route!);
    for (const r of viewRoutes) {
      const slug = r.replace(/^\//, '').replace(/[^a-zA-Z0-9_-]/g, '_');
      if (slug) {
        emit(`${slug}.html`, buildSplitHtml(config, renderProgramToHtml(res.program, { route: r })));
      }
    }
  }

  // Co-located Server API module (if `api GET/POST ...` routes exist)
  if (res.output.serverApiJs) {
    emit('api.mjs', res.output.serverApiJs);
  }

  // SSR: emit ready-to-deploy Web-Standard Edge & Node Server (`server.mjs`)
  if (config.mode === 'ssr') {
    const routeHtmlMap: Record<string, string> = { '/': buildSplitHtml(config, ssrHtml) };
    for (const z of res.program.zones) {
      if (z.tag === 'V' && z.route) {
        routeHtmlMap[z.route] = buildSplitHtml(config, renderProgramToHtml(res.program, { route: z.route }));
      }
    }
    emit('server.mjs', generateSsrServerJs(routeHtmlMap, Boolean(res.output.serverApiJs)));
  }

  // PWA generation: Manifest + Service Worker + SVG App Icons
  if (config.mode === 'pwa') {
    const cacheTag = `mtrx-v${Date.now().toString(36)}`;
    emit('manifest.webmanifest', generateManifestJson(config));
    emit('sw.js', generateServiceWorkerJs(config, cacheTag));
    emit('icon-192.svg', generateSvgIcon(config));
    emit('icon-512.svg', generateSvgIcon(config));
  }

  const totalBytes = written.reduce((acc, f) => acc + f.bytes, 0);
  return {
    mode: config.mode,
    outDir: outAbs,
    files: written,
    compileTimeMs: res.compileTimeMs,
    totalBytes,
  };
}

function buildSplitHtml(config: MtrxConfig, prerenderedBody = ''): string {
  const isPwa = config.mode === 'pwa';
  const themeColor = config.pwa?.themeColor ?? '#6366f1';
  const pwaMeta = isPwa
    ? `\n  <link rel="manifest" href="./manifest.webmanifest">\n  <meta name="apple-mobile-web-app-capable" content="yes">\n  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">\n  <link rel="apple-touch-icon" href="./icon-192.svg">`
    : '';
  const swReg = isPwa
    ? `\n    if("serviceWorker"in navigator){window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));}`
    : '';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" content="${themeColor}">${pwaMeta}
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap">
  <title>${config.title}</title>
  <script>try{const t=localStorage.getItem("mtrx-theme");if(t==="1"||t==="0"){document.documentElement.dataset.theme=t;document.querySelector('meta[name="color-scheme"]').content=t==="1"?"dark":"light";}}catch{}</script>
  <link rel="stylesheet" href="./app.css" id="mtrx-styles">
</head>
<body>
  <div id="app">${prerenderedBody}</div>
  <script type="module">
    import { mount } from "./app.js";
    mount("#app");${swReg}
  </script>
</body>
</html>`;
}

function generateSsrServerJs(routeHtmlMap: Record<string, string>, hasApi: boolean): string {
  return `// Auto-generated MTRX v3.0 SSR / Edge Server (Cloudflare Workers, Deno, Bun & Node)
${hasApi ? 'import { handleApiRequest } from "./api.mjs";' : 'const handleApiRequest = async () => ({ matched: false, status: 404, data: null });'}
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";

const __dir = path.dirname(fileURLToPath(import.meta.url));
const ROUTE_HTML = ${JSON.stringify(routeHtmlMap)};

export async function handleFetch(request) {
  const url = new URL(request.url);
  const query = Object.fromEntries(url.searchParams.entries());
  const headers = Object.fromEntries(request.headers.entries());
  let body = null;
  if (request.method !== "GET" && request.method !== "HEAD") {
    try { body = await request.json(); } catch {}
  }

  const apiRes = await handleApiRequest({ method: request.method, path: url.pathname, query, body, headers });
  if (apiRes.matched) {
    return new Response(JSON.stringify(apiRes.data), {
      status: apiRes.status,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  if (url.pathname === "/app.js" || url.pathname === "/app.css") {
    const file = path.join(__dir, url.pathname.slice(1));
    if (fs.existsSync(file)) {
      const ct = url.pathname.endsWith(".css") ? "text/css" : "application/javascript";
      return new Response(fs.readFileSync(file, "utf-8"), { headers: { "Content-Type": ct + "; charset=utf-8" } });
    }
  }

  const html = ROUTE_HTML[url.pathname] || ROUTE_HTML["/"];
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

export default { fetch: handleFetch };

// Start standalone Node server when invoked directly: \`node dist/server.mjs\`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4173);
  http.createServer(async (req, res) => {
    const chunks = [];
    for await (const ch of req) chunks.push(ch);
    const fullUrl = "http://" + (req.headers.host || "127.0.0.1:" + port) + (req.url || "/");
    const webReq = new Request(fullUrl, {
      method: req.method,
      headers: req.headers,
      body: chunks.length && req.method !== "GET" && req.method !== "HEAD" ? Buffer.concat(chunks) : undefined,
    });
    const webRes = await handleFetch(webReq);
    res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
    res.end(await webRes.text());
  }).listen(port, () => console.log("⚡ MTRX SSR server listening on http://127.0.0.1:" + port));
}
`;
}

export function generateManifestJson(config: MtrxConfig): string {
  const pwa = config.pwa ?? {};
  return JSON.stringify(
    {
      name: config.title,
      short_name: pwa.shortName ?? config.title,
      description: pwa.description ?? 'Compiled with MTRX v2.0',
      start_url: './',
      scope: './',
      display: pwa.display ?? 'standalone',
      orientation: pwa.orientation ?? 'portrait',
      theme_color: pwa.themeColor ?? '#6366f1',
      background_color: pwa.backgroundColor ?? '#090d16',
      icons: [
        { src: './icon-192.svg', sizes: '192x192', type: 'image/svg+xml', purpose: 'any maskable' },
        { src: './icon-512.svg', sizes: '512x512', type: 'image/svg+xml', purpose: 'any maskable' },
      ],
    },
    null,
    2
  );
}

export function generateServiceWorkerJs(config: MtrxConfig, cacheName: string): string {
  const strategy = config.pwa?.cacheStrategy ?? 'stale-while-revalidate';
  return `// Auto-generated MTRX PWA Service Worker (${strategy})
const CACHE = ${JSON.stringify(cacheName)};
const PRECACHE = ["./", "./index.html", "./app.css", "./app.js", "./manifest.webmanifest", "./icon-192.svg"];

self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE).catch(() => {})).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (ev) => {
  if (ev.request.method !== "GET") return;
  const url = new URL(ev.request.url);
  if (url.origin !== self.location.origin) return;

  if (${JSON.stringify(strategy)} === "network-first" || ev.request.mode === "navigate") {
    ev.respondWith(
      fetch(ev.request).then((res) => {
        const clone = res.clone();
        caches.open(CACHE).then((c) => c.put(ev.request, clone));
        return res;
      }).catch(() => caches.match(ev.request).then((r) => r || caches.match("./index.html")))
    );
    return;
  }

  ev.respondWith(
    caches.match(ev.request).then((cached) => {
      const fresh = fetch(ev.request).then((res) => {
        const clone = res.clone();
        caches.open(CACHE).then((c) => c.put(ev.request, clone));
        return res;
      }).catch(() => cached);
      return cached || fresh;
    })
  );
});
`;
}

export function generateSvgIcon(config: MtrxConfig): string {
  const accent = config.pwa?.themeColor ?? '#6366f1';
  const bg = config.pwa?.backgroundColor ?? '#090d16';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${accent}"/>
      <stop offset="100%" stop-color="#0ea5e9"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="${bg}"/>
  <rect x="44" y="44" width="424" height="424" rx="84" fill="url(#g)" opacity="0.16"/>
  <path d="M128 364V148l128 112 128-112v216h-48V232l-80 70-80-70v132z" fill="url(#g)"/>
</svg>`;
}
