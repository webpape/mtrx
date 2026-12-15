import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dir, '../../..');

export type SpecTopic = 'all' | 'syntax' | 'signals' | 'm3e' | 'datagrid' | 'api' | 'responsive' | 'types';

const SPEC_SECTIONS: Record<Exclude<SpecTopic, 'all'>, string> = {
  syntax: `# MTRX Syntax & Zones
Zones: [H ...] Header | [A ...] Sidebar/Rail | [M ...] Main | [F ...] Footer | [V/route ...] SPA View
Mobile/Overlays: [N >/a"ic:dashboard Home"] Bottom Nav (*N reuses links in [A]/[D]) | [D~drw"Menu" *N] Drawer | [B~sh"Title" ...] Bottom Sheet | [O~dlg"Title" ...] Modal | [M3.side~s"Title" ...] Side Sheet | [K$msg] Toast
Groups: [G.cls ...] flex col | [G.row ...] flex row | [G.between ...] space-between | [G.grid2 ...] 2-col grid
Text & Actions: L"Brand" | .cls"Static" | =.cls(expr) reactive | !~sig(1)"Open" | !~dark->:root"◑" | ?(cond){ ... }
Templates (XSS-safe, 0 innerHTML): §1:{div.row@(click(it.id))>(span:.title+span[cls(it.st)]:.(fmt(it.amt)))}
Embedded blocks: css{ ... } | html{ <div @click="fn()">{$sig}</div> } | ts{ ... } | js{ ... }
Modules & Components: use "./ui-kit.mtrx" | C Card(t:str){ [G.card =.title(t)] } -> <Card("Hi")>`,

  signals: `# MTRX Signals, Persistence & Validation
Value signal: $name: str = "init"  | Bool signal: ~open: bool = 0 (coerced to boolean)
Computed: =$total: num = (sum($items, (x: Item) => x.amt))
Persistence (1 operator): $q@url("q") | $items@local("key") | $draft@idb("key")
Schema validation: $email: str[req,email] = "" | $title: str[req,min=3,max=60] = ""
Helpers: valid("$email"), validAll(), err("$email"), toast("Saved"), nav("/route"), setM3Seed("#6750a4")
Built-ins: sum(arr, fn), cnt(arr, fn), grp(arr, k, v), pct(v, max), rm(arr, id), f$(n), has(txt, q), clamp(v, min, max)
Viewport signals: $vw (width px), $vh (height px), $bp ("xs"|"sm"|"md"|"lg"|"xl"), $route`,

  m3e: `# Google Material 3 Expressive (37 Web Components)
Enable: use m3e{seed:#6750a4,all:true} (or omit all:true for automatic CSS/JS tree-shaking)
Buttons: M3.btn.filled(fn())"ic:plus""Add" | M3.btn.tonal | .elevated | .outlined | .text | .sm/.lg
Icons & Split: M3.ibtn.tonal.toggle.selected(fn())"ic:sync""Sync" | M3.split(onAct,onSel)"⚡""Run"["A","B"]
FAB & Group: M3.fab.primary(~sh=1)"ic:plus""New" | M3.fabm(onSel)"ic:sparkles"["A","B"] | [M3.group(fn) M3.btn.tonal.selected"7j" M3.btn.tonal"30j"]
Progress: M3.load | M3.prog($pct) | M3.prog.wavy($pct) | M3.slider$pct(0..100)"Label"
Inputs: M3.search$q"Search..." | M3.tf.outlined$x"Label""Hint" | M3.sel$s["A","B"]"Label" | M3.sw~on"Label" | M3.cb~ok"Label" | M3.radio$d("grp","val")"Label" | M3.chip"Tag" | M3.date$dt"Date" | M3.time$tm"Time"
Containers: [M3.card.elevated/filled/outlined/hero ...] | [M3.toolbar.vibrant ...] | [M3.side~open"Title" ...] | [M3.carousel ...] | [M3.list M3.li("✦","Head","Sub","Meta")] | M3.tabs$t["A","B"] | M3.banner(expr,onAct)"Btn" | M3.div
Built-in SVG icon tokens (20-24px): ic:dashboard ic:orders ic:users ic:chart ic:settings ic:plus ic:sync ic:download ic:sparkles ic:search ic:bolt ic:reset ic:bell ic:check ic:trash ic:arrow ic:userplus`,

  datagrid: `# MTRX DataGrids & Pipelines
Quick 1-line table: $orders|s(it.date,1)|p(10)|*T@(open(it)){"Client":.client,"Amount".num:.(f$(it.amt)),"Status">.pill:.status}:"No results"
Custom reactive pipeline: $items|ƒ(has(it.title,$q))|*§1
Async fetch pipeline: $q|⏱3⇢0|?⏳◌3⚠↻✓*§1  with endpoint 0<Item[]>:"/api/items?q=$q"
Multi-column DataGrid pattern: [G.dg-wrap html{<div class="dg-head">...</div>} $paged|*§row html{<div class="dg-foot">...</div>}]`,

  api: `# MTRX Co-Located Full-Stack API & SSR/SSG
Declare routes directly in .mtrx (served in dev HMR + compiled to api.mjs for SSR/Edge, never bundled in client app.js):
  api GET /api/items<Item[]> => { return ITEMS.filter(i => !req.query.q || i.name.includes(req.query.q)); }
  api POST /api/items<Item> => { const item = { id: Date.now(), ...req.body }; ITEMS.unshift(item); return item; }
Client async function: afn save() { const r = await fetch("/api/items", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ name:$name }) }); }`,

  responsive: `# MTRX Responsive Width, Height & Container Queries
Width: @w>=768{ .cols{ grid-template-columns:1fr 1fr } } | @w>=1024{ .kpis{ grid-template-columns:repeat(4,1fr) } }
Height (landscape mobile): @h<580{ header.mtrx-h{ min-height:48px } }
Combined: @w>=768&h<650{ ... } | Container query: @c>=500{ ... }
Reactive signals in expressions: $vw, $vh, $bp ("xs"|"sm"|"md"|"lg"|"xl")`,

  types: `# MTRX Strict TypeScript & Tabular Data
Types: T Order { id: str, client: str, amount: num, status: str } | T Status = "Paid" | "Pending"
Tabular data (ultra-compact): Order[["CMD-1", "Alice", 1200, "Paid"], ["CMD-2", "Bob", 890, "Pending"]]
Functions: fn fmt(n: num): str => n.toFixed(2) + " €"  | afn load(): Promise<void> { ... }
Type aliases: str=string, num=number, bool=boolean, undef=undefined. Verified via \`mtrx check --json\`.`,
};

export function getSpecTopics(): Exclude<SpecTopic, 'all'>[] {
  return Object.keys(SPEC_SECTIONS) as Exclude<SpecTopic, 'all'>[];
}

export function getSpecContent(topic: string = 'all'): { ok: boolean; topic: string; content: string; topics: string[] } {
  const topics = getSpecTopics();
  const key = (topic || 'all').toLowerCase();
  if (key === 'all') {
    const content = [
      '# MTRX — Minimal Token Reactive eXpression (AI Cheatsheet)',
      '# Use `mtrx spec <topic>` for focused sections: ' + topics.join(', '),
      '',
      ...topics.map((t) => SPEC_SECTIONS[t]),
    ].join('\n\n');
    return { ok: true, topic: 'all', content, topics };
  }
  if (key in SPEC_SECTIONS) {
    return { ok: true, topic: key, content: SPEC_SECTIONS[key as Exclude<SpecTopic, 'all'>], topics };
  }
  return {
    ok: false,
    topic: key,
    content: `Unknown spec topic '${topic}'. Available topics: all, ${topics.join(', ')}`,
    topics,
  };
}

function copyDirRecursive(src: string, dest: string): number {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dest, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      count += copyDirRecursive(s, d);
    } else {
      fs.copyFileSync(s, d);
      count++;
    }
  }
  return count;
}

export function installMtrxSkills(targetDir: string): { installedFiles: number; skillsDir: string; llmsTxt: boolean } {
  const srcSkills = path.join(REPO_ROOT, '.agents', 'skills');
  const destSkills = path.join(targetDir, '.agents', 'skills');
  const installedFiles = copyDirRecursive(srcSkills, destSkills);

  const srcLlms = path.join(REPO_ROOT, 'llms.txt');
  const destLlms = path.join(targetDir, 'llms.txt');
  let llmsTxt = false;
  if (fs.existsSync(srcLlms) && path.resolve(srcLlms) !== path.resolve(destLlms)) {
    fs.copyFileSync(srcLlms, destLlms);
    llmsTxt = true;
  }
  return { installedFiles, skillsDir: destSkills, llmsTxt };
}

export type InitTemplate = 'minimal' | 'm3e' | 'fullstack';

const TEMPLATES: Record<InitTemplate, Record<string, string>> = {
  minimal: {
    'app.mtrx': `// MTRX Minimal Starter — Minimal Token Reactive eXpression
@1{bg:#0f172a,fg:#f8fafc,c:#1e293b}@0{bg:#f8fafc,fg:#0f172a,c:#ffffff}

T Task { id: num, title: str, done: bool }

~dark@local("starter-dark"): bool = 1
$draft: str[req,min=2] = ""
$tasks@local("starter-tasks"): Task[] = Task[
  [1, "Découvrir MTRX (Minimal Token Reactive eXpression)", true],
  [2, "Construire ma première app sans Virtual DOM", false]
]
=$remaining: num = (cnt($tasks, (t: Task) => !t.done))

fn addTask() {
  if (!valid("$draft")) return toast("Entrez au moins 2 caractères");
  $tasks = [{ id: Date.now(), title: $draft.trim(), done: false }, ...$tasks];
  $draft = "";
  toast("Tâche ajoutée ✓");
}
fn toggleTask(id: num) => ($tasks = $tasks.map((t: Task) => (t.id === id ? { ...t, done: !t.done } : t)))
fn removeTask(id: num) => ($tasks = rm($tasks, id))

[H L"✦ MTRX Starter" !~dark->:root"◑"]
[M
  [G.card
    =.title("Mes tâches (" + $remaining + " restantes)")
    [G.row I$draft:"Nouvelle tâche..." !.primary(addTask())"Ajouter"]
  ]
  $tasks|*§1
]
[K$msg]

§1:{article.card>(div.mtrx-g.between>(span@(toggleTask(it.id)):.( (it.done ? "✓ " : "○ ") + it.title )+button.mtrx-btn.danger@(removeTask(it.id)):"✕"))}
`,
  },
  m3e: {
    'app.mtrx': `// MTRX + Google Material 3 Expressive Starter
use m3e{seed:#6750a4}

T Item { id: num, title: str, status: str }

~dark@local("m3e-dark"): bool = 1
$q: str = ""
$title: str[req,min=2] = ""
$items@local("m3e-items"): Item[] = Item[
  [1, "Design System OKLCH", "Actif"],
  [2, "DataGrid Réactif", "En cours"],
  [3, "PWA Hors-ligne", "Prêt"]
]
=$filtered: Item[] = ($items.filter((i: Item) => !$q.trim() || has(i.title, $q)))

fn addItem() {
  if (!valid("$title")) return toast("Titre requis (min 2 car.)");
  $items = [{ id: Date.now(), title: $title.trim(), status: "Actif" }, ...$items];
  $title = ""; ~sheet = 0; toast("Élément créé ✓");
}

[H L"✦ MTRX M3E" M3.btn.filled.sm(~sheet=1)"ic:plus""Nouveau" !~dark->:root"◑"]
[V/home
  [M3.card.hero
    .m3-label-sm"MTRX • Minimal Token Reactive eXpression"
    .m3-display-sm"Material 3 Expressive"
    .m3-body-md"Zéro Virtual DOM, couleur dynamique OKLCH et HMR sub-milliseconde."
  ]
  M3.search$q"Rechercher..."
  $filtered|*§1
]
[V/settings
  [M3.card.elevated
    .m3-title-lg"Thème dynamique"
    [G.row
      M3.btn.filled(setM3Seed("#6750a4"))"Violet"
      M3.btn.tonal(setM3Seed("#006a6a"))"Teal"
      M3.btn.outlined(setM3Seed("#be185d"))"Rose"
    ]
  ]
]
[N >/home"ic:dashboard Accueil" >/settings"ic:settings Réglages"]
[B~sheet"Nouvel élément" M3.tf.outlined$title"Titre""Min 2 caractères" M3.btn.filled(addItem())"ic:check""Enregistrer"]
[K$msg]

§1:{article.card>(div.mtrx-g.between>(strong:.title+span.badge:.status))}
`,
  },
  fullstack: {
    'models.mtrx': `T Note { id: num, title: str, tag: str }
`,
    'app.mtrx': `// MTRX Full-Stack Starter (Multi-fichiers + API co-localisée + Persistance)
use m3e{seed:#006a6a}
use "./models.mtrx"

~dark@local("fs-dark"): bool = 1
$q@url("q"): str = ""
$title: str[req,min=3] = ""
$notes@local("fs-notes"): Note[] = Note[
  [1, "API co-localisée dans .mtrx", "Backend"],
  [2, "Persistance @local et @url", "Client"]
]

ts{
  const SERVER_NOTES: Note[] = [{ id: 100, title: "Serveur Edge MTRX actif", tag: "API" }];
}
api GET /api/notes<Note[]> => { return SERVER_NOTES; }
api POST /api/notes<Note> => {
  const n: Note = { id: Date.now(), title: String(req.body?.title || "Note"), tag: "API" };
  SERVER_NOTES.unshift(n);
  return n;
}

afn saveNote() {
  if (!valid("$title")) return toast("Titre min 3 caractères");
  const item: Note = { id: Date.now(), title: $title.trim(), tag: "Local" };
  $notes = [item, ...$notes];
  try { await fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item) }); } catch {}
  $title = ""; ~sheet = 0; toast("Enregistré ✓");
}

[H L"✦ MTRX Full-Stack" M3.btn.filled.sm(~sheet=1)"ic:plus""Note" !~dark->:root"◑"]
[V/home
  M3.search$q"Rechercher (?q=)..."
  $notes|ƒ(has(it.title,$q))|*§1
]
[N >/home"ic:dashboard Notes"]
[B~sheet"Nouvelle note" M3.tf.outlined$title"Titre""Min 3 car." M3.btn.filled(saveNote())"ic:check""Enregistrer"]
[K$msg]

§1:{article.card>(div.mtrx-g.between>(strong:.title+span.badge:.tag))}
`,
  },
};

export function initMtrxProject(
  targetDir: string,
  options: { template?: InitTemplate; mode?: 'spa' | 'pwa' | 'ssg' | 'ssr'; title?: string } = {}
): { dir: string; template: InitTemplate; files: string[]; skillsInstalled: number } {
  const template: InitTemplate = options.template ?? 'm3e';
  const mode = options.mode ?? 'pwa';
  const name = path.basename(targetDir);
  fs.mkdirSync(targetDir, { recursive: true });

  const files: string[] = [];
  const tplFiles = TEMPLATES[template];
  for (const [rel, content] of Object.entries(tplFiles)) {
    const abs = path.join(targetDir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf-8');
    files.push(rel);
  }

  const cfg = {
    entry: 'app.mtrx',
    mode,
    outDir: 'dist',
    title: options.title ?? `${name} — MTRX App`,
    port: 4173,
    strictTypeCheck: true,
    pwa: {
      name: options.title ?? name,
      shortName: name.slice(0, 12),
      themeColor: '#6750a4',
      backgroundColor: '#111015',
      display: 'standalone',
    },
  };
  fs.writeFileSync(path.join(targetDir, 'mtrx.config.json'), JSON.stringify(cfg, null, 2) + '\n', 'utf-8');
  files.push('mtrx.config.json');

  const { installedFiles } = installMtrxSkills(targetDir);
  return { dir: targetDir, template, files, skillsInstalled: installedFiles };
}
