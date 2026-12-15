import { generateM3ExpressiveCss } from './tokens.js';
import { getM3ExpressiveRuntimeJs, M3E_COMPONENT_TAGS } from './runtime-source.js';

export { generateM3ExpressiveCss } from './tokens.js';
export { MTRX_ICONS, collectIconNames, pickIcons, parseIconLabel, iconSvgMarkup } from './icons.js';
export { M3_SHAPES } from './shapes.js';
export { getM3ExpressiveRuntimeJs, M3E_COMPONENT_TAGS } from './runtime-source.js';

/**
 * Registers all 37 Google Material 3 Expressive Web Components + injects dynamic color CSS
 * when used programmatically from JS/TS outside of MTRX `use m3e`.
 */
export function initM3Expressive(options: { seed?: string } = {}): void {
  if (typeof document !== 'undefined' && !document.getElementById('m3e-styles')) {
    const st = document.createElement('style');
    st.id = 'm3e-styles';
    st.textContent = generateM3ExpressiveCss(options.seed ?? '#6750a4');
    document.head.appendChild(st);
  }
  const fn = new Function(`${getM3ExpressiveRuntimeJs()}\nregisterM3Expressive();`);
  fn();
}

export function setM3Seed(hex: string): void {
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--md-seed', hex);
  }
}
