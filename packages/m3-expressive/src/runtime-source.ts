import { MTRX_ICONS, pickIcons } from './icons.js';

/**
 * Standalone, zero-dependency, XSS-safe (zero innerHTML) Google Material 3 Expressive (M3E)
 * Web Components runtime (~9 kB unminified).
 * Embedded automatically by MTRX when a file declares `use m3e`.
 */

export const M3E_COMPONENT_TAGS = [
  'm3-button',
  'm3-icon-button',
  'm3-button-group',
  'm3-split-button',
  'm3-fab',
  'm3-fab-menu',
  'm3-loading-indicator',
  'm3-progress',
  'm3-card',
  'm3-floating-toolbar',
  'm3-top-app-bar',
  'm3-nav-bar',
  'm3-nav-rail',
  'm3-nav-drawer',
  'm3-tabs',
  'm3-text-field',
  'm3-search-bar',
  'm3-switch',
  'm3-checkbox',
  'm3-radio',
  'm3-slider',
  'm3-chip',
  'm3-select',
  'm3-date-picker',
  'm3-time-picker',
  'm3-carousel',
  'm3-list',
  'm3-list-item',
  'm3-divider',
  'm3-badge',
  'm3-banner',
  'm3-tooltip',
  'm3-snackbar',
  'm3-menu',
  'm3-dialog',
  'm3-bottom-sheet',
  'm3-side-sheet',
] as const;

export function getM3ExpressiveRuntimeJs(usedTags?: Set<string>, usedIcons?: Set<string>): string {
  // Ship only referenced icons (plus the two used internally); every icon when used standalone
  const icons = usedIcons ? pickIcons(new Set([...usedIcons, 'chevron', 'search'])) : MTRX_ICONS;
  // When tree-shaking is active, always include sub-tags used internally (e.g. m3-fab-menu uses m3-fab)
  let filterSet: Set<string> | null = null;
  if (usedTags && usedTags.size > 0) {
    filterSet = new Set(usedTags);
    if (filterSet.has('m3-fab-menu')) filterSet.add('m3-fab');
    if (filterSet.has('m3-button-group')) filterSet.add('m3-button');
  }
  const allowClause = filterSet
    ? `const _allow = new Set(${JSON.stringify(Array.from(filterSet))});`
    : 'const _allow = null;';
  const defLine = filterSet
    ? 'const def = (tag, cls) => { if ((!_allow || _allow.has(tag)) && !customElements.get(tag)) customElements.define(tag, cls); };'
    : 'const def = (tag, cls) => { if (!customElements.get(tag)) customElements.define(tag, cls); };';

  return `
// Google Material 3 Expressive (M3E) Web Components Runtime — XSS-Safe DOM, Zero Deps
function setM3Seed(hex) {
  if (typeof document !== "undefined" && hex) {
    document.documentElement.style.setProperty("--md-seed", String(hex));
  }
}

function registerM3Expressive() {
  if (typeof customElements === "undefined" || typeof HTMLElement === "undefined") return;
  ${allowClause}
  ${defLine}
  const ce = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = String(txt); return e; };
  const ceSvg = (t, attrs) => {
    const e = document.createElementNS("http://www.w3.org/2000/svg", t);
    if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    return e;
  };
  const IC = ${JSON.stringify(icons)};
  const mkIcon = (raw, size = 18) => {
    const wrap = ce("span", "m3-ico");
    const key = raw && raw.startsWith("ic:") ? raw.slice(3) : null;
    const paths = key && IC[key];
    if (paths) {
      const svg = ceSvg("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2.1", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" });
      for (const d of paths) svg.appendChild(ceSvg("path", { d }));
      wrap.appendChild(svg);
    } else {
      wrap.textContent = raw || "";
    }
    return wrap;
  };

  // Popups close on an outside click or Escape
  const closeOnOutside = (host, pop) => {
    const off = (ev) => {
      if (!host.isConnected) { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", off); return; }
      if (ev.type === "keydown" ? ev.key === "Escape" : !host.contains(ev.target)) pop.dataset.open = "false";
    };
    document.addEventListener("pointerdown", off); document.addEventListener("keydown", off);
  };

  class M3Button extends HTMLElement {
    connectedCallback() {
      if (this._init) return; this._init = true;
      const lbl = this.getAttribute("label") || this.textContent.trim();
      const ico = this.getAttribute("icon");
      this.textContent = "";
      const b = ce("button"); b.type = "button";
      if (ico) b.appendChild(mkIcon(ico, 18));
      if (lbl) b.appendChild(ce("span", "", lbl));
      this.appendChild(b);
    }
  }
  def("m3-button", M3Button);

  class M3IconButton extends HTMLElement {
    connectedCallback() {
      if (this._init) return; this._init = true;
      const ico = this.getAttribute("icon") || this.textContent.trim() || "★";
      this.textContent = "";
      const b = ce("button"); b.type = "button";
      b.appendChild(mkIcon(ico, 21));
      b.setAttribute("aria-label", this.getAttribute("label") || ico);
      if (this.hasAttribute("toggle")) {
        b.setAttribute("aria-pressed", String(this.hasAttribute("selected")));
        b.addEventListener("click", () => {
          const on = !this.hasAttribute("selected");
          if (on) this.setAttribute("selected", ""); else this.removeAttribute("selected");
          b.setAttribute("aria-pressed", String(on));
          this.dispatchEvent(new CustomEvent("m3-toggle", { detail: { selected: on }, bubbles: true }));
        });
      }
      this.appendChild(b);
    }
  }
  def("m3-icon-button", M3IconButton);

  class M3ButtonGroup extends HTMLElement {
    connectedCallback() {
      if (this._init) return; this._init = true;
      this.setAttribute("role", "group");
      this.addEventListener("click", (ev) => {
        const item = ev.target && ev.target.closest ? ev.target.closest("m3-button") : null;
        if (!item || item.parentElement !== this) return;
        for (const ch of this.querySelectorAll(":scope > m3-button")) ch.removeAttribute("selected");
        item.setAttribute("selected", "");
        this.dispatchEvent(new CustomEvent("m3-select", { detail: { value: item.getAttribute("value") || item.textContent.trim() }, bubbles: true }));
      });
    }
  }
  def("m3-button-group", M3ButtonGroup);

  class M3SplitButton extends HTMLElement {
    connectedCallback() {
      if (this._init) return; this._init = true;
      const label = this.getAttribute("label") || "Action";
      const icon = this.getAttribute("icon") || "";
      const items = (this.getAttribute("items") || "").split("|").map(s => s.trim()).filter(Boolean);
      this.textContent = "";
      const main = ce("button", "m3-split-main"); main.type = "button";
      if (icon) main.appendChild(mkIcon(icon, 18));
      main.appendChild(ce("span", "", label));
      main.addEventListener("click", () => this.dispatchEvent(new CustomEvent("m3-action", { detail: { label }, bubbles: true })));

      const tog = ce("button", "m3-split-toggle"); tog.type = "button"; tog.setAttribute("aria-expanded", "false"); tog.setAttribute("aria-label", "Options");
      const ch = mkIcon("ic:chevron", 18); ch.classList.add("m3-chev");
      tog.appendChild(ch);
      const menu = ce("div", "m3-split-menu"); menu.setAttribute("role", "menu");
      for (const it of items) {
        const mi = ce("button", "m3-split-item", it); mi.type = "button"; mi.setAttribute("role", "menuitem");
        mi.addEventListener("click", () => {
          menu.dataset.open = "false"; tog.setAttribute("aria-expanded", "false");
          this.dispatchEvent(new CustomEvent("m3-select", { detail: { value: it }, bubbles: true }));
        });
        menu.appendChild(mi);
      }
      tog.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const open = menu.dataset.open !== "true";
        menu.dataset.open = String(open); tog.setAttribute("aria-expanded", String(open));
      });
      this.append(main, tog, menu);
    }
  }
  def("m3-split-button", M3SplitButton);

  class M3Fab extends HTMLElement {
    connectedCallback() {
      if (this._init) return; this._init = true;
      const ico = this.getAttribute("icon") || "+";
      const lbl = this.getAttribute("label") || this.textContent.trim();
      this.textContent = "";
      const b = ce("button"); b.type = "button"; b.setAttribute("aria-label", lbl || this.getAttribute("aria-label") || ico);
      b.appendChild(mkIcon(ico, 22));
      if (lbl && lbl !== ico) b.appendChild(ce("span", "", lbl));
      this.appendChild(b);
    }
  }
  def("m3-fab", M3Fab);

  class M3FabMenu extends HTMLElement {
    connectedCallback() {
      if (this._init) return; this._init = true;
      const ico = this.getAttribute("icon") || "+";
      const items = (this.getAttribute("items") || "").split("|").map(s => s.trim()).filter(Boolean);
      this.textContent = "";
      const list = ce("div", "m3-fab-menu-items");
      const fab = ce("m3-fab"); fab.setAttribute("variant", "primary"); fab.setAttribute("icon", ico); fab.setAttribute("aria-label", this.getAttribute("aria-label") || "Plus d'actions");
      for (const it of items) {
        const mi = ce("button", "m3-fab-menu-item", it); mi.type = "button";
        mi.addEventListener("click", () => {
          list.dataset.open = "false";
          this.dispatchEvent(new CustomEvent("m3-select", { detail: { value: it }, bubbles: true }));
        });
        list.appendChild(mi);
      }
      fab.addEventListener("click", () => { list.dataset.open = String(list.dataset.open !== "true"); });
      closeOnOutside(this, list);
      this.append(list, fab);
    }
  }
  def("m3-fab-menu", M3FabMenu);

  class M3LoadingIndicator extends HTMLElement {
    connectedCallback() {
      if (this._init) return; this._init = true;
      this.setAttribute("role", "progressbar");
      this.setAttribute("aria-label", this.getAttribute("label") || "Chargement");
      const w = ce("div", "m3-loader-wrap");
      w.appendChild(ce("div", "m3-loader-shape"));
      this.appendChild(w);
    }
  }
  def("m3-loading-indicator", M3LoadingIndicator);

  class M3Progress extends HTMLElement {
    static get observedAttributes() { return ["value", "max"]; }
    connectedCallback() { this._render(); }
    attributeChangedCallback() { this._render(); }
    _render() {
      const val = Number(this.getAttribute("value") || 0);
      const max = Math.max(1, Number(this.getAttribute("max") || 100));
      const ratio = Math.min(1, Math.max(0, val / max));
      this.setAttribute("role", "progressbar");
      this.setAttribute("aria-valuenow", String(Math.round(ratio * 100)));
      if (this.hasAttribute("wavy")) {
        if (!this._wavePath) {
          this.textContent = "";
          const svg = ceSvg("svg", { class: "m3-prog-wavy", viewBox: "0 0 240 16", preserveAspectRatio: "none" });
          const d = "M2 8 Q12 2 22 8 T42 8 T62 8 T82 8 T102 8 T122 8 T142 8 T162 8 T182 8 T202 8 T222 8 T238 8";
          svg.appendChild(ceSvg("path", { class: "m3-prog-wave-bg", d }));
          this._wavePath = ceSvg("path", { class: "m3-prog-wave-path", d });
          svg.appendChild(this._wavePath);
          this.appendChild(svg);
        }
        const total = 260;
        this._wavePath.setAttribute("stroke-dasharray", (total * ratio).toFixed(1) + " " + total);
      } else {
        if (!this._bar) {
          this.textContent = "";
          const tr = ce("div", "m3-prog-track");
          this._bar = ce("div", "m3-prog-bar");
          tr.appendChild(this._bar);
          this.appendChild(tr);
        }
        this._bar.style.width = Math.round(ratio * 100) + "%";
      }
    }
  }
  def("m3-progress", M3Progress);

  class M3Card extends HTMLElement {}
  def("m3-card", M3Card);

  class M3FloatingToolbar extends HTMLElement {
    connectedCallback() { this.setAttribute("role", "toolbar"); }
  }
  def("m3-floating-toolbar", M3FloatingToolbar);

  class M3TopAppBar extends HTMLElement {
    connectedCallback() {
      if (this._init) return; this._init = true;
      const t = this.getAttribute("title");
      if (t) {
        const heading = ce("span", "m3-top-title", t);
        this.insertBefore(heading, this.firstChild);
      }
    }
  }
  def("m3-top-app-bar", M3TopAppBar);

  class M3NavBase extends HTMLElement {
    static get observedAttributes() { return ["active"]; }
    connectedCallback() { this._build(); }
    attributeChangedCallback() { this._syncActive(); }
    _build() {
      if (this._built) { this._syncActive(); return; }
      this._built = true;
      const items = (this.getAttribute("items") || "").split("|").filter(Boolean);
      this.setAttribute("role", "navigation");
      this.textContent = "";
      for (const raw of items) {
        const [id, ico, lbl] = raw.split(":");
        const btn = ce("button", "m3-nav-item"); btn.type = "button"; btn.dataset.id = id;
        btn.appendChild(ce("span", "m3-nav-pill", ico || "•"));
        btn.appendChild(ce("span", "", lbl || id));
        btn.addEventListener("click", () => {
          this.setAttribute("active", id);
          this.dispatchEvent(new CustomEvent("m3-nav", { detail: { value: id }, bubbles: true }));
        });
        this.appendChild(btn);
      }
      this._syncActive();
    }
    _syncActive() {
      const cur = this.getAttribute("active");
      for (const b of this.querySelectorAll(".m3-nav-item")) {
        if (b.dataset.id === cur) b.setAttribute("aria-current", "page");
        else b.removeAttribute("aria-current");
      }
    }
  }
  def("m3-nav-bar", class extends M3NavBase {});
  def("m3-nav-rail", class extends M3NavBase {});

  class M3Tabs extends HTMLElement {
    static get observedAttributes() { return ["active"]; }
    connectedCallback() { this._build(); }
    attributeChangedCallback() { this._sync(); }
    _build() {
      if (this._built) { this._sync(); return; }
      this._built = true;
      this.setAttribute("role", "tablist");
      const items = (this.getAttribute("items") || "").split("|").map(s => s.trim()).filter(Boolean);
      this.textContent = "";
      items.forEach((lbl, idx) => {
        const b = ce("button", "m3-tab", lbl); b.type = "button"; b.setAttribute("role", "tab"); b.dataset.idx = String(idx);
        b.addEventListener("click", () => {
          this.setAttribute("active", String(idx));
          this.dispatchEvent(new CustomEvent("m3-tab", { detail: { index: idx, label: lbl }, bubbles: true }));
        });
        this.appendChild(b);
      });
      this._sync();
    }
    _sync() {
      const cur = this.getAttribute("active") || "0";
      for (const b of this.querySelectorAll(".m3-tab")) {
        b.setAttribute("aria-selected", String(b.dataset.idx === cur));
      }
    }
  }
  def("m3-tabs", M3Tabs);

  class M3TextField extends HTMLElement {
    static get observedAttributes() { return ["value"]; }
    connectedCallback() {
      if (this._init) return; this._init = true;
      const lbl = this.getAttribute("label") || "";
      const sup = this.getAttribute("supporting") || "";
      const box = ce("div", "m3-tf-box");
      const inp = ce("input", "m3-tf-input");
      inp.type = this.getAttribute("type") || "text";
      inp.value = this.getAttribute("value") || "";
      const lab = ce("label", "m3-tf-label", lbl);
      const sync = () => { box.dataset.filled = String(Boolean(inp.value)); };
      sync();
      inp.addEventListener("input", () => { sync(); this.setAttribute("value", inp.value); });
      this._inp = inp; this._sync = sync;
      box.append(inp, lab); this.appendChild(box);
      if (sup) this.appendChild(ce("span", "m3-tf-support", sup));
    }
    attributeChangedCallback(_, __, nv) {
      if (this._inp && this._inp.value !== (nv || "")) { this._inp.value = nv || ""; this._sync && this._sync(); }
    }
  }
  def("m3-text-field", M3TextField);

  class M3SearchBar extends HTMLElement {
    static get observedAttributes() { return ["value"]; }
    connectedCallback() {
      if (this._init) return; this._init = true;
      this.appendChild(mkIcon(this.getAttribute("icon") || "ic:search", 20));
      const inp = ce("input"); inp.type = "search";
      inp.placeholder = this.getAttribute("placeholder") || "Rechercher...";
      inp.value = this.getAttribute("value") || "";
      inp.setAttribute("aria-label", inp.placeholder);
      this._inp = inp;
      this.appendChild(inp);
    }
    attributeChangedCallback(_, __, nv) {
      if (this._inp && this._inp.value !== (nv || "")) this._inp.value = nv || "";
    }
  }
  def("m3-search-bar", M3SearchBar);

  class M3Switch extends HTMLElement {
    static get observedAttributes() { return ["checked"]; }
    connectedCallback() {
      if (this._init) return; this._init = true;
      this.setAttribute("role", "switch"); this.tabIndex = 0;
      const lbl = this.getAttribute("label") || this.textContent.trim();
      this.textContent = "";
      const tr = ce("span", "m3-sw-track");
      this._th = ce("span", "m3-sw-thumb");
      tr.appendChild(this._th);
      this.appendChild(tr);
      if (lbl) this.appendChild(ce("span", "", lbl));
      const toggle = () => {
        const next = !this.hasAttribute("checked");
        if (next) this.setAttribute("checked", ""); else this.removeAttribute("checked");
        this._sync();
        this.dispatchEvent(new CustomEvent("m3-change", { detail: { checked: next }, bubbles: true }));
      };
      this.addEventListener("click", toggle);
      this.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(); } });
      this._sync();
    }
    attributeChangedCallback() { this._sync && this._sync(); }
    _sync() {
      const on = this.hasAttribute("checked");
      this.setAttribute("aria-checked", String(on));
      if (this._th) this._th.textContent = on ? "✓" : "";
    }
  }
  def("m3-switch", M3Switch);

  class M3Checkbox extends HTMLElement {
    static get observedAttributes() { return ["checked", "indeterminate"]; }
    connectedCallback() {
      if (this._init) return; this._init = true;
      this.setAttribute("role", "checkbox"); this.tabIndex = 0;
      const lbl = this.getAttribute("label") || this.textContent.trim();
      this.textContent = "";
      this._box = ce("span", "m3-cb-box");
      this.appendChild(this._box);
      if (lbl) this.appendChild(ce("span", "", lbl));
      const toggle = () => {
        this.removeAttribute("indeterminate");
        const next = !this.hasAttribute("checked");
        if (next) this.setAttribute("checked", ""); else this.removeAttribute("checked");
        this._sync();
        this.dispatchEvent(new CustomEvent("m3-change", { detail: { checked: next }, bubbles: true }));
      };
      this.addEventListener("click", toggle);
      this.addEventListener("keydown", (e) => { if (e.key === " ") { e.preventDefault(); toggle(); } });
      this._sync();
    }
    attributeChangedCallback() { this._sync && this._sync(); }
    _sync() {
      const ind = this.hasAttribute("indeterminate");
      const on = this.hasAttribute("checked");
      this.setAttribute("aria-checked", ind ? "mixed" : String(on));
      if (this._box) this._box.textContent = ind ? "−" : on ? "✓" : "";
    }
  }
  def("m3-checkbox", M3Checkbox);

  class M3Radio extends HTMLElement {
    static get observedAttributes() { return ["checked"]; }
    connectedCallback() {
      if (this._init) return; this._init = true;
      this.setAttribute("role", "radio"); this.tabIndex = 0;
      const lbl = this.getAttribute("label") || this.textContent.trim();
      this.textContent = "";
      const out = ce("span", "m3-rd-outer"); out.appendChild(ce("span", "m3-rd-dot"));
      this.appendChild(out);
      if (lbl) this.appendChild(ce("span", "", lbl));
      const pick = () => {
        const grpName = this.getAttribute("name");
        if (grpName) {
          for (const r of document.querySelectorAll('m3-radio[name="' + grpName + '"]')) r.removeAttribute("checked");
        }
        this.setAttribute("checked", "");
        this._sync();
        this.dispatchEvent(new CustomEvent("m3-change", { detail: { value: this.getAttribute("value") || lbl }, bubbles: true }));
      };
      this.addEventListener("click", pick);
      this._sync();
    }
    attributeChangedCallback() { this._sync && this._sync(); }
    _sync() { this.setAttribute("aria-checked", String(this.hasAttribute("checked"))); }
  }
  def("m3-radio", M3Radio);

  class M3Slider extends HTMLElement {
    static get observedAttributes() { return ["value"]; }
    connectedCallback() {
      if (this._init) return; this._init = true;
      const lbl = this.getAttribute("label") || "";
      const hd = ce("div", "m3-sl-head");
      const bub = ce("span", "m3-sl-bubble", this.getAttribute("value") || this.getAttribute("min") || "0");
      hd.append(ce("span", "", lbl), bub);
      const inp = ce("input"); inp.type = "range";
      inp.min = this.getAttribute("min") || "0";
      inp.max = this.getAttribute("max") || "100";
      if (this.getAttribute("step")) inp.step = this.getAttribute("step");
      inp.value = this.getAttribute("value") || inp.min;
      inp.setAttribute("aria-label", lbl);
      inp.addEventListener("input", () => { bub.textContent = inp.value; this.setAttribute("value", inp.value); });
      this._inp = inp; this._bub = bub; this._fill();
      this.append(hd, inp);
    }
    attributeChangedCallback(_, __, nv) {
      if (this._inp && nv != null && this._inp.value !== nv) this._inp.value = nv;
      if (this._bub && nv != null) this._bub.textContent = nv;
      if (this._inp) this._fill();
    }
    _fill() {
      const i = this._inp, a = Number(i.min), b = Number(i.max);
      i.style.setProperty("--fill", (b > a ? ((Number(i.value) - a) / (b - a)) * 100 : 0) + "%");
    }
  }
  def("m3-slider", M3Slider);

  class M3Chip extends HTMLElement {
    static get observedAttributes() { return ["selected"]; }
    connectedCallback() {
      if (this._init) return; this._init = true;
      const lbl = this.getAttribute("label") || this.textContent.trim();
      this.textContent = "";
      const b = ce("button"); b.type = "button";
      this._chk = ce("span", "");
      b.append(this._chk, ce("span", "", lbl));
      b.addEventListener("click", () => {
        const next = !this.hasAttribute("selected");
        if (next) this.setAttribute("selected", ""); else this.removeAttribute("selected");
        this._sync();
        this.dispatchEvent(new CustomEvent("m3-toggle", { detail: { selected: next, label: lbl }, bubbles: true }));
      });
      this._btn = b; this.appendChild(b); this._sync();
    }
    attributeChangedCallback() { this._sync && this._sync(); }
    _sync() {
      const on = this.hasAttribute("selected");
      if (this._btn) this._btn.setAttribute("aria-pressed", String(on));
      if (this._chk) this._chk.textContent = on ? "✓" : "";
    }
  }
  def("m3-chip", M3Chip);

  class M3Select extends HTMLElement {
    static get observedAttributes() { return ["value"]; }
    connectedCallback() {
      if (this._init) return; this._init = true;
      const opts = (this.getAttribute("options") || "").split("|").map(s => s.trim()).filter(Boolean);
      const sel = ce("select"); sel.setAttribute("aria-label", this.getAttribute("label") || "Sélection");
      for (const o of opts) { const op = ce("option", "", o); op.value = o; sel.appendChild(op); }
      if (this.getAttribute("value")) sel.value = this.getAttribute("value");
      this._sel = sel;
      this.appendChild(sel);
    }
    attributeChangedCallback(_, __, nv) {
      if (this._sel && nv != null && this._sel.value !== nv) this._sel.value = nv;
    }
  }
  def("m3-select", M3Select);

  class M3DatePicker extends HTMLElement {
    static get observedAttributes() { return ["value"]; }
    connectedCallback() {
      if (this._init) return; this._init = true;
      const inp = ce("input"); inp.type = "date";
      inp.setAttribute("aria-label", this.getAttribute("label") || "Date");
      if (this.getAttribute("value")) inp.value = this.getAttribute("value");
      this._inp = inp;
      this.appendChild(inp);
    }
    attributeChangedCallback(_, __, nv) {
      if (this._inp && nv != null && this._inp.value !== nv) this._inp.value = nv;
    }
  }
  def("m3-date-picker", M3DatePicker);

  class M3TimePicker extends HTMLElement {
    static get observedAttributes() { return ["value"]; }
    connectedCallback() {
      if (this._init) return; this._init = true;
      const inp = ce("input"); inp.type = "time";
      inp.setAttribute("aria-label", this.getAttribute("label") || "Heure");
      if (this.getAttribute("value")) inp.value = this.getAttribute("value");
      this._inp = inp;
      this.appendChild(inp);
    }
    attributeChangedCallback(_, __, nv) {
      if (this._inp && nv != null && this._inp.value !== nv) this._inp.value = nv;
    }
  }
  def("m3-time-picker", M3TimePicker);

  def("m3-carousel", class extends HTMLElement {});
  def("m3-list", class extends HTMLElement { connectedCallback() { this.setAttribute("role", "list"); } });

  class M3ListItem extends HTMLElement {
    connectedCallback() {
      if (this._init) return; this._init = true;
      this.setAttribute("role", "listitem");
      const head = this.getAttribute("headline");
      const sub = this.getAttribute("supporting");
      const lead = this.getAttribute("leading");
      const trail = this.getAttribute("trailing");
      if (head) {
        if (lead) { const li = ce("span", "m3-li-ico"); li.appendChild(mkIcon(lead, 20)); this.appendChild(li); }
        const body = ce("div", "m3-li-body");
        body.appendChild(ce("span", "m3-li-head", head));
        if (sub) body.appendChild(ce("span", "m3-li-sub", sub));
        this.appendChild(body);
        if (trail) this.appendChild(ce("span", "m3-label-sm", trail));
      }
    }
  }
  def("m3-list-item", M3ListItem);

  def("m3-divider", class extends HTMLElement { connectedCallback() { this.setAttribute("role", "separator"); } });

  class M3Badge extends HTMLElement {
    connectedCallback() {
      if (this._init) return; this._init = true;
      const v = this.getAttribute("value");
      if (v && !this.hasAttribute("dot")) this.textContent = v;
    }
  }
  def("m3-badge", M3Badge);

  class M3Banner extends HTMLElement {
    static get observedAttributes() { return ["text"]; }
    connectedCallback() {
      if (this._init) return; this._init = true;
      const txt = this.getAttribute("text") || this.textContent.trim();
      const act = this.getAttribute("action");
      this.textContent = "";
      this._txt = ce("span", "", txt);
      this.appendChild(this._txt);
      if (act) {
        const b = ce("button", "m3-banner-act", act); b.type = "button";
        b.addEventListener("click", () => this.dispatchEvent(new CustomEvent("m3-action", { bubbles: true })));
        this.appendChild(b);
      }
    }
    attributeChangedCallback(_, __, nv) {
      if (this._txt) this._txt.textContent = nv || "";
    }
  }
  def("m3-banner", M3Banner);

  class M3Tooltip extends HTMLElement {
    connectedCallback() {
      if (this._init) return; this._init = true;
      const txt = this.getAttribute("text") || "";
      if (txt) {
        const tip = ce("span", "m3-tip-pop", txt); tip.setAttribute("role", "tooltip");
        this.appendChild(tip);
      }
    }
  }
  def("m3-tooltip", M3Tooltip);

  class M3Snackbar extends HTMLElement {
    static get observedAttributes() { return ["message", "open"]; }
    connectedCallback() { this._render(); }
    attributeChangedCallback() { this._render(); }
    _render() {
      this.setAttribute("role", "status"); this.setAttribute("aria-live", "polite");
      if (!this._msg) {
        this._msg = ce("span"); this.appendChild(this._msg);
        const act = this.getAttribute("action");
        if (act) {
          const b = ce("button", "m3-sb-act", act); b.type = "button";
          b.addEventListener("click", () => { this.removeAttribute("open"); this.dispatchEvent(new CustomEvent("m3-action", { bubbles: true })); });
          this.appendChild(b);
        }
      }
      this._msg.textContent = this.getAttribute("message") || "";
    }
  }
  def("m3-snackbar", M3Snackbar);

  class M3Menu extends HTMLElement {
    connectedCallback() {
      if (this._init) return; this._init = true;
      this.style.position = "relative"; this.style.display = "inline-flex";
      const trig = ce("button", "m3-menu-trig", this.getAttribute("trigger") || "Menu ▾"); trig.type = "button";
      const pop = ce("div", "m3-split-menu"); pop.setAttribute("role", "menu");
      for (const it of (this.getAttribute("items") || "").split("|").map(s => s.trim()).filter(Boolean)) {
        const mi = ce("button", "m3-split-item", it); mi.type = "button"; mi.setAttribute("role", "menuitem");
        mi.addEventListener("click", () => { pop.dataset.open = "false"; this.dispatchEvent(new CustomEvent("m3-select", { detail: { value: it }, bubbles: true })); });
        pop.appendChild(mi);
      }
      trig.addEventListener("click", () => { pop.dataset.open = String(pop.dataset.open !== "true"); });
      closeOnOutside(this, pop);
      this.append(trig, pop);
    }
  }
  def("m3-menu", M3Menu);

  // Native <dialog>-backed Overlays (Dialog, Bottom Sheet, Side Sheet, Nav Drawer)
  class M3OverlayBase extends HTMLElement {
    static get observedAttributes() { return ["open"]; }
    connectedCallback() {
      if (!this._dlg) {
        const cls = this._dialogClass();
        const dlg = ce("dialog", cls);
        dlg.setAttribute("closedby", "any");
        const title = this.getAttribute("title") || "";
        const hd = ce("div", "mtrx-modal-head");
        hd.appendChild(ce("h2", "", title));
        const x = ce("button", "mtrx-btn ghost icon", "✕"); x.type = "button"; x.setAttribute("aria-label", "Fermer");
        x.addEventListener("click", () => { this.removeAttribute("open"); this.dispatchEvent(new CustomEvent("m3-close", { bubbles: true })); });
        hd.appendChild(x);
        const kids = Array.from(this.childNodes);
        dlg.appendChild(hd);
        for (const k of kids) dlg.appendChild(k);
        dlg.addEventListener("close", () => { this.removeAttribute("open"); this.dispatchEvent(new CustomEvent("m3-close", { bubbles: true })); });
        this._dlg = dlg;
        this.appendChild(dlg);
      }
      this._sync();
    }
    attributeChangedCallback() { this._sync && this._sync(); }
    _sync() {
      if (!this._dlg) return;
      const isOpen = this.hasAttribute("open") && this.getAttribute("open") !== "false";
      if (isOpen && !this._dlg.open) { this._dlg.showModal ? this._dlg.showModal() : this._dlg.setAttribute("open", ""); }
      else if (!isOpen && this._dlg.open) { this._dlg.close ? this._dlg.close() : this._dlg.removeAttribute("open"); }
    }
    _dialogClass() { return "mtrx-modal"; }
  }
  def("m3-dialog", class extends M3OverlayBase { _dialogClass() { return "mtrx-modal"; } });
  def("m3-side-sheet", class extends M3OverlayBase { _dialogClass() { return "m3-side-sheet"; } });
  def("m3-bottom-sheet", class extends M3OverlayBase { _dialogClass() { return "mtrx-sheet-panel"; } });
  def("m3-nav-drawer", class extends M3OverlayBase { _dialogClass() { return "mtrx-drawer"; } });
}
`.trim();
}
