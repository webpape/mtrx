import path from 'node:path';
import type { Plugin } from 'vite';
import { compileMtrx, formatDiagnostics, CompileOptions } from '@mtrx/compiler';

export interface ViteMtrxPluginOptions extends CompileOptions {
  /** Include custom file extensions (defaults to `.mtrx`) */
  include?: RegExp;
}

/**
 * Vite plugin (`vite-plugin-mtrx`) allowing direct ES imports of `.mtrx` files
 * with instant HMR support.
 *
 * Example:
 * ```ts
 * import mountPulse from './examples/pulse.mtrx';
 * mountPulse('#app');
 * ```
 */
export function mtrxPlugin(options: ViteMtrxPluginOptions = {}): Plugin {
  const filter = options.include ?? /\.mtrx$/;

  return {
    name: 'vite-plugin-mtrx',
    enforce: 'pre',

    transform(code, id) {
      if (!filter.test(id)) return null;

      const result = compileMtrx(code, {
        ...options,
        baseDir: options.baseDir ?? path.dirname(id),
        strictTypeCheck: options.strictTypeCheck ?? true,
      });

      if (!result.ok || !result.output) {
        this.error(formatDiagnostics(result.diagnostics, id));
      }

      // Append Vite HMR self-accept hook
      const hmrCode = `
if (import.meta.hot) {
  import.meta.hot.accept((newMod) => {
    if (newMod && typeof window !== "undefined" && window.__MTRX_VITE_ROOT__) {
      const st = document.getElementById("mtrx-styles");
      if (st) st.textContent = newMod.styles;
      if (window.__MTRX_VITE_APP__) window.__MTRX_VITE_APP__.unmount();
      window.__MTRX_VITE_APP__ = newMod.mount(window.__MTRX_VITE_ROOT__);
    }
  });
}
`;

      return {
        code: result.output.js + '\n' + hmrCode,
        map: null,
      };
    },
  };
}

export default mtrxPlugin;
