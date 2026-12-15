import { iconSvgMarkup, parseIconLabel } from '@mtrx/m3-expressive';
import { staticText } from './interpolate.js';
import { LayoutZone, NodeExpr, Program } from './tokens.js';

export interface SsrOptions {
  route?: string;
}

/**
 * Zero-dependency Server-Side Renderer (SSR / SSG) for MTRX v3.0.
 * Produces semantic, XSS-escaped initial HTML directly from the MTRX AST
 * for instant FCP/LCP and full search-engine indexability before client hydration.
 */
export function renderProgramToHtml(program: Program, options: SsrOptions = {}): string {
  const viewZones = program.zones.filter((z) => z.tag === 'V');
  const activeRoute = options.route ?? viewZones[0]?.route ?? '/';
  const parts: string[] = ['<div class="mtrx-app" data-mtrx-ssr="true">'];

  const nonViewsBefore: LayoutZone[] = [];
  const nonViewsAfter: LayoutZone[] = [];
  let seenView = false;

  for (const z of program.zones) {
    if (z.tag === 'V') {
      seenView = true;
    } else if (!seenView) {
      nonViewsBefore.push(z);
    } else {
      nonViewsAfter.push(z);
    }
  }

  for (const z of nonViewsBefore) parts.push(renderZone(z, program, activeRoute));

  if (viewZones.length > 0) {
    parts.push('<main class="mtrx-views">');
    for (const vz of viewZones) parts.push(renderZone(vz, program, activeRoute));
    parts.push('</main>');
  }

  for (const z of nonViewsAfter) parts.push(renderZone(z, program, activeRoute));

  parts.push('</div>');
  return parts.join('');
}

function renderZone(zone: LayoutZone, program: Program, activeRoute: string): string {
  const clsExtra = zone.classes?.length ? ' ' + zone.classes.map(esc).join(' ') : '';
  const inner = zone.children.map((c) => renderNode(c, program, activeRoute)).join('');

  switch (zone.tag) {
    case 'H':
      return `<header class="mtrx-h${clsExtra}" style="grid-area:h">${inner}</header>`;
    case 'M':
      return `<main class="mtrx-m${clsExtra}" style="grid-area:m">${inner}</main>`;
    case 'A':
      return `<aside class="mtrx-a${clsExtra}" style="grid-area:a">${inner}</aside>`;
    case 'F':
      return `<footer class="mtrx-f${clsExtra}" style="grid-area:f">${inner}</footer>`;
    case 'G':
      return `<div class="mtrx-g${clsExtra}">${inner}</div>`;
    case 'V': {
      const route = zone.route ?? '/';
      const active = route === activeRoute ? 'true' : 'false';
      return `<section class="mtrx-view${clsExtra}" data-route="${esc(route)}" data-active="${active}">${inner}</section>`;
    }
    case 'N':
      return `<nav class="mtrx-bottom-nav${clsExtra}" aria-label="Navigation principale">${inner}</nav>`;
    case 'D':
    case 'B':
    case 'O':
      // Overlays are initially closed in SSR HTML (hydrated on client)
      return '';
    case 'K':
      return `<div class="mtrx-toast" role="status" aria-live="polite" data-show="false"></div>`;
  }
}

function renderNode(node: NodeExpr, program: Program, activeRoute: string): string {
  switch (node.type) {
    case 'LayoutZone':
      return renderZone(node, program, activeRoute);
    case 'LogoNode':
      return `<strong class="mtrx-logo">${renderLabel(node.text)}</strong>`;
    case 'TextNode': {
      const cls = node.classes?.length ? ` class="${node.classes.map(esc).join(' ')}"` : '';
      return `<span${cls}>${renderLabel(node.text)}</span>`;
    }
    case 'ReactiveTextNode': {
      const cls = node.classes?.length ? ` class="${node.classes.map(esc).join(' ')}"` : '';
      return `<span${cls} data-mtrx-bind="1"></span>`;
    }
    case 'InputNode':
      return `<input class="mtrx-input" type="${esc(node.inputType)}" placeholder="${esc(node.placeholder)}" aria-label="${esc(node.placeholder)}">`;
    case 'ToggleThemeNode':
      return `<button type="button" class="mtrx-btn icon ghost${node.label === '◑' ? ' mtrx-theme' : ''}" aria-label="Basculer le thème">${renderLabel(node.label)}</button>`;
    case 'ActionBtnNode': {
      const cls = ['mtrx-btn', ...node.classes].map(esc).join(' ');
      return `<button type="button" class="${cls}">${renderLabel(node.label)}</button>`;
    }
    case 'NavLinkNode': {
      const cur = node.route === activeRoute ? ' aria-current="page"' : '';
      return `<button type="button" class="mtrx-nav-btn"${cur}>${renderLabel(node.label, 'mtrx-nav-', 22)}</button>`;
    }
    case 'NavReuseNode': {
      const navLinks = program.zones
        .filter((z) => z.tag === 'N')
        .flatMap((z) => z.children.filter((c) => c.type === 'NavLinkNode'));
      return navLinks.map((nl) => renderNode(nl, program, activeRoute)).join('');
    }
    case 'M3Node': {
      const inner = node.children.map((c) => renderNode(c, program, activeRoute)).join('');
      const lbl = node.strings.filter((s) => !s.startsWith('ic:')).slice(0, 1).map((t) => esc(staticText(t))).join('');
      return `<div class="m3-ssr m3-${esc(node.comp)}">${lbl}${inner}</div>`;
    }
    case 'SwitchNode':
      return `<label class="mtrx-switch"><span>${renderLabel(node.label)}</span><input type="checkbox" role="switch"></label>`;
    case 'ChipsNode':
      return `<div class="mtrx-chips" role="group">${node.options
        .map((o, i) => `<button type="button" class="mtrx-chip" aria-pressed="${i === 0 ? 'true' : 'false'}">${esc(node.labels?.[o] ?? o)}</button>`)
        .join('')}</div>`;
    case 'SliderNode':
      return `<div class="mtrx-slider"><div class="mtrx-slider-head"><span>${renderLabel(node.label)}</span><strong>${node.min}</strong></div><input type="range" min="${node.min}" max="${node.max}"></div>`;
    case 'ProgressNode':
      return `<div class="mtrx-progress"><div class="mtrx-progress-head"><span>${renderLabel(node.label)}</span><span>0%</span></div><div class="mtrx-progress-track"><div class="mtrx-progress-fill" style="width:0%"></div></div></div>`;
    case 'ConditionalNode':
      return '';
    case 'PipelineNode':
      if (node.branch.type === 'AsyncRenderBranch') {
        const skels = Array.from({ length: node.branch.skeletonCount })
          .map(() => '<div class="mtrx-skel"></div>')
          .join('');
        return `<div class="mtrx-list">${skels}</div>`;
      }
      return node.branch.columns
        ? `<div class="mtrx-tbl"><table><thead><tr>${node.branch.columns.map((c) => `<th scope="col">${esc(staticText(c.header))}</th>`).join('')}</tr></thead><tbody></tbody></table></div>`
        : '<div class="mtrx-list"></div>';
    case 'ComponentCallNode': {
      const cmp = program.components.get(node.name);
      if (!cmp) return '';
      return cmp.body.map((c) => renderNode(c, program, activeRoute)).join('');
    }
    case 'HtmlBlockNode':
      // Strip reactive `{expr}` placeholders and `@event` handlers safely for SSR static markup
      return node.html
        .replace(/\s@[a-zA-Z0-9_-]+="[^"]*"/g, '')
        .replace(/\{[^}]*\}/g, '');
  }
}

function renderLabel(raw: string, prefix = 'mtrx-', size = 18): string {
  const label = staticText(raw);
  const ic = parseIconLabel(label);
  if (!ic) return esc(label);
  const text = ic.text ? `<span class="${prefix}lbl">${esc(ic.text)}</span>` : '';
  return `<span class="${prefix}ico">${iconSvgMarkup(ic.icon, size)}</span>${text}`;
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
