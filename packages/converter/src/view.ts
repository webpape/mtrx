import { singleQuoted, toMtrx } from './js.js';

/** Template tree shared by both converters: code in it is already rewritten for MTRX. */
export interface Attr {
  name: string;
  value?: string;
  expr?: string;
}
export interface ElementView {
  kind: 'el';
  tag: string;
  classes: string[];
  classExpr?: string;
  attrs: Attr[];
  events: Array<{ name: string; code: string }>;
  /** Two-way bound signal */
  model?: string;
  children: View[];
}
export type View =
  | { kind: 'text'; text: string }
  | { kind: 'expr'; code: string }
  | ElementView
  | { kind: 'if'; branches: Array<{ cond?: string; body: View[] }> }
  | { kind: 'list'; source: string; body: View[] };

type Warn = (msg: string) => void;

const CLASS = /^-?[a-zA-Z_][\w-]*$/;
const ZONES: Record<string, string> = { header: 'H', main: 'M', aside: 'A', footer: 'F' };
const isEl = (v: View | undefined): v is ElementView => v?.kind === 'el';
type TextView = Extract<View, { kind: 'text' | 'expr' }>;
const isText = (v: View | undefined): v is TextView => v?.kind === 'text' || v?.kind === 'expr';
const str = (s: string) => JSON.stringify(s);

/** `Total {$n}`: static text and expressions in one label. `self` drops the `it` of `it.name` in templates. */
function label(nodes: View[], self = false, edges: 'trim' | 'start' | 'end' | 'none' = 'trim'): string {
  const text = nodes
    .map((n) => {
      if (n.kind === 'text') return n.text.replace(/\{/g, "{'{'}");
      if (n.kind !== 'expr') return '';
      const code = singleQuoted(n.code);
      return `{${self ? code.replace(/^it\.(?=[a-zA-Z_])/, '.') : code}}`;
    })
    .join('')
    .replace(/\s+/g, ' ');
  return str(edges === 'trim' ? text.trim() : edges === 'start' ? text.trimStart() : edges === 'end' ? text.trimEnd() : text);
}

const attrOf = (el: ElementView, name: string) => el.attrs.find((a) => a.name === name);
const onlyAttrs = (el: ElementView, ...names: string[]) => el.attrs.every((a) => names.includes(a.name));
const plainClasses = (el: ElementView) => !el.classExpr && el.classes.every((c) => CLASS.test(c));
const click = (el: ElementView) => (el.events.length === 1 && el.events[0].name === 'click' ? el.events[0].code : null);
const dots = (classes: string[], ...skip: string[]) => classes.filter((c) => CLASS.test(c) && !skip.includes(c)).map((c) => `.${c}`).join('');

/** Splits `"a b"`, `x ? "a b" : "a"` and `` `a ${x}` `` into fixed classes and what remains to compute. */
export function splitClassExpr(code: string): { classes: string[]; expr?: string } {
  const words = (s: string) => s.split(/\s+/).filter(Boolean);
  let m = /^(["'])([^"']*)\1$/.exec(code);
  if (m) return { classes: words(m[2]) };
  m = /^`([^`$]*)\$\{([^`]*)\}([^`$]*)`$/.exec(code);
  if (m && (!m[1] || /\s$/.test(m[1])) && (!m[3] || /^\s/.test(m[3])) && !m[2].includes('${')) {
    const inner = splitClassExpr(m[2]);
    return { classes: [...words(m[1]), ...words(m[3]), ...inner.classes], expr: inner.expr };
  }
  m = /^([\s\S]+?)\?(["'])([^"']*)\2:(["'])([^"']*)\4$/.exec(code);
  if (m && !/[?]/.test(m[1].replace(/\?\.|\?\?/g, ''))) {
    const [yes, no] = [words(m[3]), words(m[5])];
    const both = yes.filter((c) => no.includes(c));
    const a = yes.filter((c) => !both.includes(c)).join(' ');
    const b = no.filter((c) => !both.includes(c)).join(' ');
    const simple = !/\|\||\?\?|[^=!<>]=[^=>]|,/.test(m[1]);
    return { classes: both, expr: !a && !b ? undefined : a && !b && simple ? `${m[1]}&&${str(a)}` : `${m[1]}?${str(a)}:${str(b)}` };
  }
  return { classes: [], expr: code };
}

/** True when an element holds something only MTRX nodes can express (condition, list, bound field). */
function needsNative(el: ElementView): boolean {
  return el.children.some((c) => c.kind === 'if' || c.kind === 'list' || (isEl(c) && (Boolean(c.model) || c.events.some((e) => e.name === 'submit') || needsNative(c))));
}

/** `list.length === 0`, `!list.length` */
function emptySource(cond: string): string | null {
  const m = /^!([\w$.~]+)\.length$|^([\w$.~]+)\.length(?:===?0|<1)$/.exec(cond);
  return m ? (m[1] ?? m[2]) : null;
}
const filledSource = (cond: string) => /^([\w$.~]+)\.length(?:>0|!==?0)?$/.exec(cond)?.[1] ?? null;

/** The text of a block that holds nothing else */
function onlyText(body: View[]): View[] | null {
  if (body.length && body.every(isText)) return body;
  return body.length === 1 && isEl(body[0]) && !body[0].events.length && body[0].children.length && body[0].children.every(isText) ? body[0].children : null;
}

export class ViewEmitter {
  public lists = 0;

  constructor(
    private readonly warn: Warn,
    /** Boolean signal an effect already mirrors to `data-theme` */
    private readonly themeSignal: string | null = null,
    /** `toggle()` → the single expression that function runs */
    private readonly inline: (call: string) => string = (c) => c
  ) {}

  public themeToggled = false;

  /** Whole page: `<header>`, `<main>`… become zones, anything else goes into `[M]`. */
  public page(root: View[]): string {
    const top = root.length === 1 && isEl(root[0]) && root[0].tag === 'div' && root[0].children.some((c) => isEl(c) && ZONES[c.tag]) ? root[0].children : root;
    const zones: string[] = [];
    let loose: View[] = [];
    const flush = () => {
      const kids = this.nodes(loose);
      if (kids.length) zones.push(block('M', kids));
      loose = [];
    };
    for (const v of top) {
      if (isEl(v) && ZONES[v.tag]) {
        flush();
        zones.push(block(ZONES[v.tag] + dots(v.classes), this.nodes(v.children)));
      } else loose.push(v);
    }
    flush();
    return toMtrx(zones.join('\n'));
  }

  private nodes(views: View[], submit?: string): string[] {
    const out: string[] = [];
    for (let i = 0; i < views.length; i++) {
      const v = views[i];
      if (isText(v)) {
        const run: View[] = [v];
        while (isText(views[i + 1])) run.push(views[++i]);
        const text = label(run);
        if (text !== '""') out.push(text);
        continue;
      }
      // An "empty" message next to its list belongs to the list
      const next = views[i + 1];
      const prev = views[i - 1];
      if (v.kind === 'if' && v.branches.length === 1 && onlyText(v.branches[0].body)) {
        const src = emptySource(v.branches[0].cond ?? '');
        if (src && [next, prev].some((n) => n?.kind === 'list' && n.source === src)) continue;
      }
      if (v.kind === 'list') {
        const near = [prev, next].find((n) => n?.kind === 'if' && n.branches.length === 1 && emptySource(n.branches[0].cond ?? '') === v.source && onlyText(n.branches[0].body));
        out.push(this.list(v, near?.kind === 'if' ? onlyText(near.branches[0].body)! : undefined));
        continue;
      }
      const text = v.kind === 'if' ? this.condition(v, submit) : this.element(v as ElementView, submit);
      if (text) out.push(text);
    }
    return out;
  }

  private condition(v: Extract<View, { kind: 'if' }>, submit?: string): string {
    const [a, b] = v.branches;
    if (v.branches.length === 2 && !b.cond) {
      const pairs: Array<[View[], string | null, View[]]> = [
        [b.body, emptySource(a.cond ?? ''), a.body],
        [a.body, filledSource(a.cond ?? ''), b.body],
      ];
      for (const [body, src, other] of pairs) {
        const wrap = body.length === 1 ? body[0] : undefined;
        const text = onlyText(other);
        if (src && text && wrap?.kind === 'list' && wrap.source === src) return this.list(wrap, text);
        // `<ul>{list.map(…)}</ul>`
        const inner = isEl(wrap) && wrap.children.length === 1 ? wrap.children[0] : undefined;
        if (src && text && isEl(wrap) && inner?.kind === 'list' && inner.source === src) {
          return this.container(wrap, [this.list(inner, text)]);
        }
      }
    }
    return v.branches
      .map((br, i) => `${i ? ':' : ''}${br.cond ? `?(${br.cond})` : ''}${braces(this.nodes(br.body, submit))}`)
      .join('');
  }

  private container(el: ElementView, kids: string[]): string {
    if (el.classExpr) this.warn(`<${el.tag}> : la classe calculée ${el.classExpr} n'est pas reprise sur un groupe MTRX.`);
    for (const a of el.attrs) if (!/^(id|role|type|key)$/.test(a.name)) this.warn(`<${el.tag}> : attribut « ${a.name} » non repris sur un groupe MTRX.`);
    const cls = dots(el.classes, 'mtrx-g');
    const act = click(el);
    for (const e of el.events) if (e.name !== 'click' && e.name !== 'submit') this.warn(`<${el.tag}> : évènement « ${e.name} » non repris.`);
    if (!cls && !act && kids.length === 1) return kids[0];
    const head = cls || (kids[0]?.startsWith('[') || act ? '' : 'G');
    return block(`${head || (act ? 'G' : '')}${act ? `@(${act})` : ''}`, kids);
  }

  private element(el: ElementView, submit?: string): string {
    const cls = plainClasses(el);
    const textOnly = el.children.length > 0 && el.children.every(isText);

    const enter = el.events.length === 1 ? /^if\(\$ev\.key===?["']Enter["']\)\{?([\s\S]+?)\}?$|^\$ev\.key===["']Enter["']&&([\s\S]+)$/.exec(el.events[0].code) : null;
    if (el.tag === 'input' && el.model && cls && (!el.events.length || enter) && onlyAttrs(el, 'type', 'placeholder', 'id', 'name', 'aria-label', 'autocomplete')) {
      const type = attrOf(el, 'type')?.value ?? 'text';
      const hint = attrOf(el, 'placeholder') ?? attrOf(el, 'aria-label');
      if (type !== 'checkbox' && type !== 'radio' && type !== 'range' && !hint?.expr) {
        const alias: Record<string, string> = { number: 'num', password: 'pass' };
        return `I${el.model}${type === 'text' ? '' : `#${alias[type] ?? type}`}:${str(hint?.value ?? '')}${enter ? `@(${enter[1] ?? enter[2]})` : submit && !el.events.length ? `@(${submit})` : ''}`;
      }
    }
    // <label><input type="checkbox"> Texte</label>
    if (el.tag === 'label') {
      const box = el.children.find(isEl);
      const rest = el.children.filter((c) => c !== box).concat();
      if (box?.tag === 'input' && attrOf(box, 'type')?.value === 'checkbox' && box.model?.startsWith('_b_') && !box.events.length && rest.some((t) => t.kind !== 'text' || t.text.trim()) && rest.every(isText)) {
        return `S${toMtrx(box.model)}${label(rest)}`;
      }
    }

    if (el.tag === 'button' && cls && textOnly) {
      const isSubmit = attrOf(el, 'type')?.value !== 'button';
      const act = click(el) ?? (isSubmit && !el.events.length ? submit : undefined);
      if (act && onlyAttrs(el, 'type', 'aria-label', 'title')) {
        const text = label(el.children);
        if (this.themeSignal && this.inline(act) === `${this.themeSignal}=!${this.themeSignal}` && el.classes.every((c) => /^(mtrx-btn|btn|icon|ghost)$/.test(c))) {
          this.themeToggled = true;
          return `!${this.themeSignal}->:root${text}`;
        }
        return `!${dots(el.classes, 'mtrx-btn')}(${act})${text}`;
      }
    }

    if (textOnly && cls && !el.events.length && !el.attrs.length) {
      if (el.tag === 'strong' && el.classes.join() === 'mtrx-logo') return `L${label(el.children)}`;
      if (el.tag === 'span' || el.tag === 'p' || el.tag === 'div') {
        const text = label(el.children);
        return el.classes.length ? `${dots(el.classes)}${text}` : text;
      }
    }

    const chips = this.chips(el);
    if (chips) return chips;
    const table = this.table(el);
    if (table) return table;

    const sent = el.events.find((e) => e.name === 'submit')?.code.replace(/\$ev\.preventDefault\(\);?/g, '');
    if (sent !== undefined && !el.children.some((c) => hasSubmitButton(c))) this.warn('Formulaire sans bouton : son envoi doit être déclenché à la main.');
    if (sent !== undefined || el.classes.includes('mtrx-g') || needsNative(el)) {
      if (el.tag === 'select') this.warn('<select> avec des options calculées : utiliser C$x["a","b"] ou M3.sel.');
      return this.container(el, this.nodes(el.children, sent ?? submit));
    }
    return `html{${this.html(el, submit)}}`;
  }

  /** Sibling buttons `.mtrx-chip` that all set one signal */
  private chips(el: ElementView): string | null {
    const kids = el.children.filter((c) => c.kind !== 'text' || c.text.trim());
    if (kids.length < 2 || el.events.length || !kids.every(isEl)) return null;
    let sig = '';
    const opts: string[] = [];
    for (const b of kids as ElementView[]) {
      const m = /^(\$\w+)=(["'])([^"'\\]*)\2$/.exec(click(b) ?? '');
      if (b.tag !== 'button' || !b.classes.includes('mtrx-chip') || !m || (sig && sig !== m[1]) || !b.children.every((c) => c.kind === 'text')) return null;
      sig = m[1];
      const text = label(b.children);
      opts.push(text === str(m[3]) ? text : `${str(m[3])}:${text}`);
    }
    return `C${sig}[${opts.join()}]`;
  }

  /** `<table>` whose only body row is repeated → sortable MTRX table */
  private table(el: ElementView): string | null {
    if (el.tag !== 'table') return null;
    const part = (tag: string) => el.children.find((c): c is ElementView => isEl(c) && c.tag === tag);
    const heads = part('thead')?.children.find(isEl)?.children.filter(isEl);
    const bodyKids = part('tbody')?.children.filter((c) => c.kind !== 'text') ?? [];
    const list = bodyKids.find((c) => c.kind === 'list');
    if (!heads?.length || list?.kind !== 'list' || bodyKids.length !== 1 || part('tfoot')) return null;
    const row = list.body.find(isEl);
    const cells = row?.children.filter(isEl);
    if (row?.tag !== 'tr' || cells?.length !== heads.length || !heads.every((h) => h.children.every((c) => c.kind === 'text'))) return null;
    this.lists++;
    const cols = cells.map((td, i) => `${label(heads[i].children)}${this.emmet(td).slice(2)}`);
    const cls = [...row.classes.map(str), ...(row.classExpr ? [`(${row.classExpr})`] : [])].join('+" "+');
    const act = click(row);
    return `${source(list.source)}|*T${cls ? `[${cls}]` : ''}${act ? `@(${act})` : ''}{\n${cols.join(',\n')}\n}`;
  }

  private list(v: Extract<View, { kind: 'list' }>, empty?: View[]): string {
    this.lists++;
    const roots = v.body.filter((c) => c.kind !== 'text' || c.text.trim());
    const root: ElementView = roots.length === 1 && isEl(roots[0]) ? roots[0] : { kind: 'el', tag: 'div', classes: [], attrs: [], events: [], children: roots };
    return `${source(v.source)}|*{${this.emmet(root)}}${empty ? `:${label(empty)}` : ''}`;
  }

  private emmet(el: ElementView, shown?: string, edges: 'trim' | 'start' | 'end' | 'none' = 'trim'): string {
    const text = el.children.length > 0 && el.children.every(isText);
    const fixed = el.classes.filter((c) => CLASS.test(c));
    const odd = el.classes.filter((c) => !CLASS.test(c)).join(' ');
    const dyn = [odd && str(odd), el.classExpr].filter(Boolean) as string[];
    let out = (el.tag === 'div' && fixed.length ? '' : el.tag) + dots(fixed);
    if (shown) dyn.push(`${shown}?"":"display:none"`);
    if (dyn.length) out += `[${dyn.length === 1 ? dyn[0] : dyn.map((d) => (d.startsWith('"') && !d.includes('?') ? d : `((${d})||"")`)).join('+" "+')}]`;

    for (const a of el.attrs) {
      if (a.name === 'key' || (a.name === 'type' && el.tag === 'button')) continue;
      out += `[${a.name}=${a.expr ?? (a.value === undefined ? 'true' : str(a.value))}]`;
    }
    const box = attrOf(el, 'type')?.value === 'checkbox';
    for (const e of el.events) {
      if (e.name === 'click' || (box && e.name === 'change' && !e.code.includes('$ev'))) {
        out += `@(${e.code.replace(/\$ev\.stopPropagation\(\);?/g, '').replace(/\$ev\b/g, 'ev').trim()})`;
      } else this.warn(`<${el.tag}> dans une liste : évènement « ${e.name} » non repris.`);
    }
    if (el.model) this.warn(`<${el.tag}> dans une liste : liaison de ${el.model} non reprise.`);

    if (text) {
      const only = el.children.length === 1 ? el.children[0] : null;
      if (only?.kind === 'expr') {
        const prop = /^it\.([a-zA-Z_$][\w$]*(?:\.[a-zA-Z_$][\w$]*)*)$/.exec(only.code);
        return `${out}:${prop ? `.${prop[1]}` : `.(${only.code})`}`;
      }
      const written = label(el.children, true, edges);
      return written === '""' ? out : `${out}:${written}`;
    }

    const kids: Array<{ spec: string; deep: boolean }> = [];
    const add = (c: ElementView, cond?: string, edge?: 'trim' | 'start' | 'end' | 'none') => kids.push({ spec: this.emmet(c, cond, edge), deep: c.children.some((k) => !isText(k)) });
    const wrap = (children: View[]): ElementView => ({ kind: 'el', tag: 'span', classes: [], attrs: [], events: [], children });
    const walk = (children: View[], cond?: string) => {
      for (let i = 0; i < children.length; i++) {
        const c = children[i];
        if (isText(c)) {
          const run: View[] = [c];
          const first = i === 0;
          while (isText(children[i + 1])) run.push(children[++i]);
          const last = i === children.length - 1;
          if (run.some((r) => r.kind !== 'text' || r.text.trim())) add(wrap(run), cond, first && last ? 'trim' : first ? 'start' : last ? 'end' : 'none');
        } else if (isEl(c)) add(c, cond);
        else if (c.kind === 'if') {
          const before: string[] = [];
          for (const br of c.branches) {
            const all = [...(cond ? [cond] : []), ...before.map((b) => (/^[\w.$]+$/.test(b) ? `!${b}` : `!(${b})`)), ...(br.cond ? [br.cond] : [])];
            walk(br.body, all.length === 1 ? all[0] : all.map((x) => (/^[\w.$!()]+$/.test(x) ? x : `(${x})`)).join('&&'));
            if (br.cond) before.push(br.cond);
          }
        } else this.warn(`Liste imbriquée sur ${c.source} : à extraire, un template MTRX ne contient pas d'autre liste.`);
      }
    };
    walk(el.children);
    if (!kids.length) return out;
    return `${out}>${kids.map((k, i) => (k.deep && i < kids.length - 1 ? `(${k.spec})` : k.spec)).join('+')}`;
  }

  private html(el: ElementView, submit?: string): string {
    const attrs: string[] = [];
    const set = (name: string, code: string, open = '', close = '') => {
      const quoted = singleQuoted(code);
      if (quoted.includes('"')) this.warn(`<${el.tag}> : guillemets à revoir dans ${name}.`);
      attrs.push(`${name}="${open}${quoted}${close}"`);
    };
    const classes = el.tag === 'input' && el.model && !el.classes.length && !/checkbox|radio|range/.test(attrOf(el, 'type')?.value ?? '') ? ['mtrx-input'] : el.classes;
    const cls = classes.join(' ');
    if (el.classExpr) attrs.push(`class="${cls ? `${cls} ` : ''}{${singleQuoted(/&&/.test(el.classExpr) ? `(${el.classExpr})||""` : el.classExpr)}}"`);
    else if (cls) attrs.push(`class="${cls}"`);
    for (const a of el.attrs) {
      if (a.expr !== undefined) set(a.name, a.expr, '{', '}');
      else attrs.push(a.value === undefined ? a.name : `${a.name}="${a.value}"`);
    }
    if (el.model) {
      const checked = el.model.startsWith('_b_') || attrOf(el, 'type')?.value === 'checkbox';
      const num = /^(number|range)$/.test(attrOf(el, 'type')?.value ?? '');
      attrs.push(checked ? `checked="{${el.model}}"` : `value="{${el.model}}"`);
      const event = checked || el.tag === 'select' ? 'change' : 'input';
      attrs.push(`@${event}="${el.model}=${num ? '+' : ''}$ev.target.${checked ? 'checked' : 'value'}"`);
    }
    for (const e of el.events) set(`@${e.name}`, e.code);
    if (el.tag === 'button' && submit && !el.events.length && attrOf(el, 'type')?.value !== 'button') set('@click', submit);
    const open = `<${el.tag}${attrs.length ? ` ${attrs.join(' ')}` : ''}`;
    if (/^(input|img|br|hr|path|circle|rect|line|ellipse|polygon|polyline|source|track|wbr|col)$/.test(el.tag) && !el.children.length) return `${open}/>`;
    const inner = el.children
      .map((c) => {
        if (c.kind === 'text') return c.text.replace(/\s+/g, ' ').replace(/[{<]/g, (ch) => `{'${ch}'}`);
        if (c.kind === 'expr') return `{${c.code}}`;
        return isEl(c) ? this.html(c, submit) : '';
      })
      .join('');
    return `${open}>${inner.trim()}</${el.tag}>`;
  }
}

const hasSubmitButton = (v: View): boolean => isEl(v) && ((v.tag === 'button' && attrOf(v, 'type')?.value !== 'button') || v.children.some(hasSubmitButton));
const source = (code: string) => (/^\$\w+$/.test(code) ? code : `(${code})`);

function block(head: string, kids: string[]): string {
  const line = `[${head}${head && kids.length ? ' ' : ''}${kids.join(' ')}]`;
  return line.length <= 100 && !line.includes('\n') ? line : `[${head}\n${kids.join('\n')}\n]`;
}
function braces(kids: string[]): string {
  const line = `{${kids.join(' ')}}`;
  return line.length <= 100 && !line.includes('\n') ? line : `{\n${kids.join('\n')}\n}`;
}
