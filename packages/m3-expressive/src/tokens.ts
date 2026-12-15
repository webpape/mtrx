/**
 * Google Material 3 Expressive (M3E) Design Tokens:
 * - Dynamic Color Tonal System derived live from `--md-seed` using CSS color-mix() / OKLCH
 * - Expressive Shape Scale + Press/Select Shape Morphing
 * - Expressive Spring Physics Curves (Fast Spatial, Default Spatial, Slow Spatial, Effects)
 * - Expressive Typography Scale (Display, Headline, Title, Body, Label)
 * - Complete Elevation & State Layer System
 */

export function generateM3ExpressiveCss(defaultSeed = '#6750a4', usedTags?: Set<string>): string {
  const fullCss = `
/* ==========================================================================
   Google Material 3 Expressive (M3E) Design System — Dynamic Color & Motion
   ========================================================================== */
:root {
  --md-seed: ${defaultSeed};
  --md-font-brand: "Google Sans Display", "SF Pro Display", "Plus Jakarta Sans", system-ui, sans-serif;
  --md-font-plain: "Google Sans Text", "SF Pro Text", "Inter", system-ui, sans-serif;

  /* Expressive Spring Physics */
  --md-spring-fast: cubic-bezier(0.38, 1.21, 0.22, 1.00);
  --md-spring-default: cubic-bezier(0.34, 1.32, 0.24, 1.00);
  --md-spring-slow: cubic-bezier(0.28, 1.18, 0.20, 1.00);
  --md-ease-effects: cubic-bezier(0.2, 0, 0, 1);

  /* Expressive Shape Scale */
  --md-shape-none: 0px;
  --md-shape-xs: 4px;
  --md-shape-sm: 8px;
  --md-shape-md: 12px;
  --md-shape-lg: 16px;
  --md-shape-lg-inc: 20px;
  --md-shape-xl: 28px;
  --md-shape-xl-inc: 32px;
  --md-shape-full: 9999px;

  /* Light Scheme Dynamic Tonal Roles (derived live from --md-seed!) */
  --md-primary: var(--md-seed);
  --md-on-primary: #ffffff;
  --md-primary-container: color-mix(in oklch, var(--md-seed) 18%, #ffffff);
  --md-on-primary-container: color-mix(in oklch, var(--md-seed) 88%, #000000);
  --md-secondary: color-mix(in oklch, var(--md-seed) 42%, #5c5f6e);
  --md-on-secondary: #ffffff;
  --md-secondary-container: color-mix(in oklch, var(--md-seed) 14%, #eef0f6);
  --md-on-secondary-container: color-mix(in oklch, var(--md-seed) 55%, #181a24);
  --md-tertiary: color-mix(in oklch, var(--md-seed) 35%, #c45b7d);
  --md-on-tertiary: #ffffff;
  --md-tertiary-container: color-mix(in oklch, var(--md-tertiary) 18%, #ffffff);
  --md-on-tertiary-container: color-mix(in oklch, var(--md-tertiary) 86%, #000000);
  --md-error: #ba1a1a;
  --md-on-error: #ffffff;
  --md-error-container: #ffdad6;
  --md-on-error-container: #410002;

  --md-surface: color-mix(in oklch, var(--md-seed) 2.5%, #fcfbff);
  --md-surface-dim: color-mix(in oklch, var(--md-seed) 6%, #ded8e1);
  --md-surface-container-lowest: #ffffff;
  --md-surface-container-low: color-mix(in oklch, var(--md-seed) 4.5%, #f7f4fa);
  --md-surface-container: color-mix(in oklch, var(--md-seed) 7.5%, #f2eef7);
  --md-surface-container-high: color-mix(in oklch, var(--md-seed) 10.5%, #ece6f0);
  --md-surface-container-highest: color-mix(in oklch, var(--md-seed) 13.5%, #e6e0e9);
  --md-on-surface: #1c1b1f;
  --md-on-surface-variant: #49454f;
  --md-outline: #79747e;
  --md-outline-variant: color-mix(in oklch, var(--md-seed) 12%, #cac4d0);
  --md-inverse-surface: #313033;
  --md-inverse-on-surface: #f4eff4;
  --md-inverse-primary: color-mix(in oklch, var(--md-seed) 42%, #ffffff);

  --md-elev-1: 0 1px 3px rgba(0,0,0,0.10), 0 1px 2px rgba(0,0,0,0.06);
  --md-elev-2: 0 3px 8px rgba(0,0,0,0.12), 0 1px 3px rgba(0,0,0,0.08);
  --md-elev-3: 0 8px 22px rgba(0,0,0,0.14), 0 3px 6px rgba(0,0,0,0.08);

  /* Bridge MTRX base theme variables to M3E tokens automatically */
  --bg: var(--md-surface);
  --fg: var(--md-on-surface);
  --c: var(--md-surface-container-low);
  --acc: var(--md-primary);
  --acc-fg: var(--md-on-primary);
  --muted: var(--md-on-surface-variant);
  --border: var(--md-outline-variant);
  --font: var(--md-font-plain);
  --font-brand: var(--md-font-brand);
  --nav-fg: var(--md-on-surface);
}
.mtrx-nav-btn[aria-current="page"] .mtrx-nav-ico{background:var(--md-secondary-container);color:var(--md-on-secondary-container)}

:root[data-theme="1"] {
  color-scheme: dark;
  --md-primary: color-mix(in oklch, var(--md-seed) 46%, #ffffff);
  --md-on-primary: color-mix(in oklch, var(--md-seed) 85%, #000000);
  --md-primary-container: color-mix(in oklch, var(--md-seed) 68%, #101018);
  --md-on-primary-container: color-mix(in oklch, var(--md-seed) 24%, #ffffff);
  --md-secondary: color-mix(in oklch, var(--md-seed) 24%, #ccc2dc);
  --md-on-secondary: #2b2637;
  --md-secondary-container: color-mix(in oklch, var(--md-seed) 26%, #2a2835);
  --md-on-secondary-container: color-mix(in oklch, var(--md-seed) 16%, #ece6f6);
  --md-tertiary: color-mix(in oklch, var(--md-seed) 28%, #efb8c8);
  --md-on-tertiary: #492532;
  --md-tertiary-container: color-mix(in oklch, var(--md-tertiary) 42%, #291820);
  --md-on-tertiary-container: #ffd8e4;
  --md-error: #ffb4ab;
  --md-on-error: #690005;
  --md-error-container: #93000a;
  --md-on-error-container: #ffdad6;

  --md-surface: color-mix(in oklch, var(--md-seed) 5%, #111015);
  --md-surface-dim: color-mix(in oklch, var(--md-seed) 4%, #0d0c11);
  --md-surface-container-lowest: #0c0b10;
  --md-surface-container-low: color-mix(in oklch, var(--md-seed) 7%, #18171d);
  --md-surface-container: color-mix(in oklch, var(--md-seed) 9.5%, #1e1c24);
  --md-surface-container-high: color-mix(in oklch, var(--md-seed) 12.5%, #26242e);
  --md-surface-container-highest: color-mix(in oklch, var(--md-seed) 15.5%, #302d39);
  --md-on-surface: #e6e1e5;
  --md-on-surface-variant: #cac4d0;
  --md-outline: #938f99;
  --md-outline-variant: color-mix(in oklch, var(--md-seed) 18%, #413e4a);
  --md-inverse-surface: #e6e1e5;
  --md-inverse-on-surface: #313033;
  --md-inverse-primary: var(--md-seed);

  --md-elev-1: 0 1px 4px rgba(0,0,0,0.45);
  --md-elev-2: 0 4px 12px rgba(0,0,0,0.5);
  --md-elev-3: 0 10px 28px rgba(0,0,0,0.58);
}

/* True tonal palettes: each role fixes its lightness and keeps the hue of the seed, so contrast stays
   stable and no violet cast remains with a teal, green or amber seed. Older browsers keep the mixes above. */
@supports (color: oklch(from red l c h)) {
  :root{
    --md-primary:oklch(from var(--md-seed) 0.47 c h);
    --md-primary-container:oklch(from var(--md-seed) 0.91 min(c, 0.06) h);
    --md-on-primary-container:oklch(from var(--md-seed) 0.28 min(c, 0.1) h);
    --md-secondary:oklch(from var(--md-seed) 0.47 calc(c * 0.35) h);
    --md-secondary-container:oklch(from var(--md-seed) 0.91 calc(c * 0.25) h);
    --md-on-secondary-container:oklch(from var(--md-seed) 0.28 calc(c * 0.35) h);
    --md-tertiary:oklch(from var(--md-seed) 0.48 min(c, 0.12) calc(h + 65));
    --md-tertiary-container:oklch(from var(--md-seed) 0.92 min(c, 0.055) calc(h + 65));
    --md-on-tertiary-container:oklch(from var(--md-seed) 0.29 min(c, 0.09) calc(h + 65));
    --md-outline-variant:oklch(from var(--md-seed) 0.83 calc(c * 0.12) h);
  }
  :root[data-theme="1"]{
    --md-primary:oklch(from var(--md-seed) 0.83 min(c, 0.115) h);
    --md-on-primary:oklch(from var(--md-seed) 0.26 min(c, 0.09) h);
    --md-primary-container:oklch(from var(--md-seed) 0.38 min(c, 0.125) h);
    --md-on-primary-container:oklch(from var(--md-seed) 0.93 min(c, 0.045) h);
    --md-secondary:oklch(from var(--md-seed) 0.82 calc(c * 0.3) h);
    --md-on-secondary:oklch(from var(--md-seed) 0.27 calc(c * 0.3) h);
    --md-secondary-container:oklch(from var(--md-seed) 0.36 calc(c * 0.35) h);
    --md-on-secondary-container:oklch(from var(--md-seed) 0.92 calc(c * 0.18) h);
    --md-tertiary:oklch(from var(--md-seed) 0.83 min(c, 0.1) calc(h + 65));
    --md-on-tertiary:oklch(from var(--md-seed) 0.28 min(c, 0.08) calc(h + 65));
    --md-tertiary-container:oklch(from var(--md-seed) 0.39 min(c, 0.09) calc(h + 65));
    --md-on-tertiary-container:oklch(from var(--md-seed) 0.93 min(c, 0.04) calc(h + 65));
    --md-outline-variant:oklch(from var(--md-seed) 0.37 calc(c * 0.15) h);
  }
}

/* Expressive Typography Utility Classes */
.m3-display-lg{font:700 3.2rem/1.08 var(--md-font-brand);letter-spacing:-0.03em}
.m3-display-sm{font:700 2.1rem/1.15 var(--md-font-brand);letter-spacing:-0.025em}
.m3-headline-md{font:700 1.65rem/1.2 var(--md-font-brand);letter-spacing:-0.02em}
.m3-headline-sm{font:700 1.35rem/1.25 var(--md-font-brand);letter-spacing:-0.015em}
.m3-title-lg{font:700 1.2rem/1.3 var(--md-font-brand)}
.m3-title-md{font:600 1rem/1.4 var(--md-font-plain)}
.m3-body-md{font:400 0.92rem/1.5 var(--md-font-plain);color:var(--md-on-surface-variant)}
.m3-label-lg{font:600 0.88rem/1.2 var(--md-font-plain);letter-spacing:0.01em}
.m3-label-sm{font:700 0.72rem/1.2 var(--md-font-plain);letter-spacing:0.05em;text-transform:uppercase;color:var(--md-on-surface-variant)}

/* ==========================================================================
   M3 Expressive Component Styles (Light-DOM & Custom Element Styling)
   ========================================================================== */

/* 1. Buttons (filled, tonal, elevated, outlined, text) + Expressive Shape Morph */
.m3-ico{display:inline-flex;align-items:center;justify-content:center;line-height:1;font-size:1.22em;flex-shrink:0}
.m3-ico svg{display:block;flex-shrink:0}
m3-button{display:inline-flex}
m3-button>button,.m3-btn{
  position:relative;display:inline-flex;align-items:center;justify-content:center;gap:8px;
  font-family:var(--md-font-plain);font-weight:600;border:none;cursor:pointer;user-select:none;
  height:42px;padding:0 20px;font-size:0.9rem;border-radius:var(--md-shape-full);
  background:var(--md-primary);color:var(--md-on-primary);
  transition:border-radius 220ms var(--md-spring-fast),transform 180ms var(--md-spring-fast),background 160ms,box-shadow 160ms,filter 160ms;
  touch-action:manipulation;
}
m3-button[size="xs"]>button{height:32px;padding:0 12px;font-size:0.8rem}
m3-button[size="sm"]>button{height:36px;padding:0 16px;font-size:0.85rem}
m3-button[size="lg"]>button{height:52px;padding:0 28px;font-size:1rem}
m3-button[size="xl"]>button{height:64px;padding:0 36px;font-size:1.12rem;font-weight:700}
m3-button[shape="square"]>button{border-radius:var(--md-shape-lg)}
m3-button[variant="tonal"]>button{background:var(--md-secondary-container);color:var(--md-on-secondary-container)}
m3-button[variant="elevated"]>button{background:var(--md-surface-container-low);color:var(--md-primary);box-shadow:var(--md-elev-2)}
m3-button[variant="outlined"]>button{background:transparent;color:var(--md-primary);border:1.5px solid var(--md-outline)}
m3-button[variant="text"]>button{background:transparent;color:var(--md-primary);padding:0 14px}
m3-button[disabled]>button{opacity:0.38;pointer-events:none}
/* Signature M3 Expressive press shape morphing! */
m3-button>button:active{border-radius:var(--md-shape-md);transform:scale(0.96)}
m3-button>button:hover{filter:brightness(1.06)}
:is(m3-button,m3-icon-button,m3-fab)>button:focus-visible{outline:3px solid var(--md-secondary);outline-offset:2px}

/* Icon Button (toggleable circle <-> squircle morph) */
m3-icon-button{display:inline-flex}
m3-icon-button>button{
  width:44px;height:44px;border-radius:var(--md-shape-full);border:none;cursor:pointer;
  display:grid;place-items:center;font-size:1.25rem;background:transparent;color:var(--md-on-surface-variant);
  transition:border-radius 240ms var(--md-spring-fast),background 180ms,color 180ms,transform 160ms var(--md-spring-fast);
}
m3-icon-button[variant="filled"]>button{background:var(--md-primary);color:var(--md-on-primary)}
m3-icon-button[variant="tonal"]>button{background:var(--md-secondary-container);color:var(--md-on-secondary-container)}
m3-icon-button[variant="outlined"]>button{border:1.5px solid var(--md-outline);color:var(--md-on-surface-variant)}
m3-icon-button[selected]>button{border-radius:var(--md-shape-md);background:var(--md-primary);color:var(--md-on-primary)}
m3-icon-button>button:active{border-radius:var(--md-shape-sm);transform:scale(0.92)}

/* Expressive Connected Button Group */
m3-button-group{display:inline-flex;gap:3px;align-items:center;flex-wrap:wrap}
m3-button-group>m3-button>button{border-radius:var(--md-shape-sm)}
m3-button-group>m3-button:first-child>button{border-start-start-radius:var(--md-shape-full);border-end-start-radius:var(--md-shape-full)}
m3-button-group>m3-button:last-child>button{border-start-end-radius:var(--md-shape-full);border-end-end-radius:var(--md-shape-full)}
m3-button-group>m3-button[selected]>button{border-radius:var(--md-shape-full)!important;background:var(--md-primary);color:var(--md-on-primary)}

/* M3E Split Button */
m3-split-button{display:inline-flex;gap:2px;position:relative;align-items:stretch}
.m3-split-main,.m3-split-toggle{
  border:none;cursor:pointer;font-family:var(--md-font-plain);font-weight:600;height:44px;
  background:var(--md-primary);color:var(--md-on-primary);display:inline-flex;align-items:center;justify-content:center;gap:8px;
  transition:border-radius 220ms var(--md-spring-fast),transform 160ms var(--md-spring-fast);
}
.m3-split-main{padding:0 18px 0 22px;border-radius:var(--md-shape-full) var(--md-shape-xs) var(--md-shape-xs) var(--md-shape-full)}
.m3-split-toggle{width:44px;border-radius:var(--md-shape-xs) var(--md-shape-full) var(--md-shape-full) var(--md-shape-xs)}
.m3-split-toggle[aria-expanded="true"]{border-radius:var(--md-shape-full)}
.m3-split-toggle[aria-expanded="true"] .m3-chev{transform:rotate(180deg)}
.m3-chev{transition:transform 220ms var(--md-spring-fast);display:inline-block;font-size:1rem;line-height:1}
.m3-split-menu{
  position:absolute;top:calc(100% + 6px);right:0;min-width:180px;z-index:50;
  background:var(--md-surface-container-high);border:1px solid var(--md-outline-variant);
  border-radius:var(--md-shape-lg);box-shadow:var(--md-elev-3);padding:6px;display:none;flex-direction:column;gap:2px;
}
.m3-split-menu[data-open="true"]{display:flex;animation:m3Pop 220ms var(--md-spring-fast)}
.m3-split-item{border:none;background:transparent;color:var(--md-on-surface);text-align:left;padding:10px 12px;border-radius:var(--md-shape-md);font:500 0.88rem var(--md-font-plain);cursor:pointer}
.m3-split-item:hover{background:var(--md-secondary-container)}

/* FAB & M3E Expanding FAB Menu */
m3-fab{display:inline-flex}
m3-fab>button{
  border:none;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:10px;
  min-width:56px;height:56px;padding:0 16px;border-radius:var(--md-shape-lg);
  background:var(--md-primary-container);color:var(--md-on-primary-container);
  font:600 0.95rem var(--md-font-plain);box-shadow:var(--md-elev-3);
  transition:border-radius 240ms var(--md-spring-fast),transform 200ms var(--md-spring-fast);
}
m3-fab[size="sm"]>button{min-width:40px;height:40px;border-radius:var(--md-shape-md)}
m3-fab[size="lg"]>button{min-width:80px;height:80px;border-radius:var(--md-shape-xl);font-size:1.6rem}
m3-fab[variant="primary"]>button{background:var(--md-primary);color:var(--md-on-primary)}
m3-fab[variant="tertiary"]>button{background:var(--md-tertiary-container);color:var(--md-on-tertiary-container)}
m3-fab>button:active{border-radius:var(--md-shape-full);transform:scale(0.94)}

m3-fab-menu{position:relative;display:inline-flex;flex-direction:column;align-items:flex-end;gap:10px}
.m3-fab-menu-items{position:absolute;bottom:calc(100% + 10px);right:0;z-index:45;display:none;flex-direction:column;align-items:flex-end;gap:8px;white-space:nowrap}
.m3-fab-menu-items[data-open="true"]{display:flex;animation:m3Pop 240ms var(--md-spring-fast)}
.m3-fab-menu-item{
  border:none;cursor:pointer;padding:10px 18px;border-radius:var(--md-shape-full);
  background:var(--md-primary-container);color:var(--md-on-primary-container);
  font:600 0.88rem var(--md-font-plain);box-shadow:var(--md-elev-2);
  transition:transform 180ms var(--md-spring-fast);
}
.m3-fab-menu-item:active{transform:scale(0.95)}

/* 2. M3 Expressive Morphing Loading Indicator & Wavy Progress */
m3-loading-indicator{display:inline-grid;place-items:center;width:48px;height:48px}
.m3-loader-wrap{
  width:44px;height:44px;border-radius:var(--md-shape-full);display:grid;place-items:center;
  background:var(--md-primary-container);
}
.m3-loader-shape{
  width:22px;height:22px;background:var(--md-primary);
  animation:m3Morph 1.8s var(--md-spring-default) infinite;
}
@keyframes m3Morph{
  0%{border-radius:50%;transform:rotate(0deg) scale(1)}
  25%{border-radius:28% 72% 70% 30% / 30% 30% 70% 70%;transform:rotate(90deg) scale(1.12)}
  50%{border-radius:22%;transform:rotate(180deg) scale(0.92)}
  75%{border-radius:70% 30% 30% 70% / 60% 40% 60% 40%;transform:rotate(270deg) scale(1.1)}
  100%{border-radius:50%;transform:rotate(360deg) scale(1)}
}

m3-progress{display:block;width:100%}
.m3-prog-track{height:8px;border-radius:var(--md-shape-full);background:color-mix(in srgb,var(--md-primary) 20%,transparent);overflow:hidden;position:relative}
.m3-prog-bar{height:100%;border-radius:var(--md-shape-full);background:var(--md-primary);transition:width 320ms var(--md-spring-fast)}
.m3-prog-wavy{width:100%;height:16px;overflow:visible;display:block}
.m3-prog-wave-path{fill:none;stroke:var(--md-primary);stroke-width:4;stroke-linecap:round;transition:stroke-dasharray 300ms var(--md-spring-fast)}
.m3-prog-wave-bg{fill:none;stroke:color-mix(in srgb,var(--md-primary) 20%,transparent);stroke-width:4;stroke-linecap:round}

/* 3. Cards (elevated, filled, outlined) */
m3-card{
  display:flex;flex-direction:column;gap:10px;min-width:0;padding:18px 20px;border-radius:var(--md-shape-xl);
  background:var(--md-surface-container-low);color:var(--md-on-surface);
  transition:transform 220ms var(--md-spring-fast),box-shadow 200ms,border-radius 220ms var(--md-spring-fast);
}
m3-card[variant="elevated"]{box-shadow:var(--md-elev-1)}
m3-card[variant="filled"]{background:var(--md-surface-container-highest)}
m3-card[variant="outlined"]{background:var(--md-surface);border:1.5px solid var(--md-outline-variant)}
m3-card[interactive]{cursor:pointer}
m3-card[interactive]:active{transform:scale(0.985);border-radius:var(--md-shape-lg)}

/* 4. M3E Floating Toolbar */
m3-floating-toolbar{
  display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:var(--md-shape-full);
  width:fit-content;align-self:center;max-width:100%;flex-wrap:wrap;justify-content:center;
  background:var(--md-surface-container-high);color:var(--md-on-surface);
  box-shadow:var(--md-elev-3);border:1px solid var(--md-outline-variant);
}
m3-floating-toolbar[variant="vibrant"]{
  background:var(--md-primary-container);color:var(--md-on-primary-container);border-color:transparent;
}
m3-floating-toolbar[variant="vibrant"] m3-icon-button>button{color:var(--md-on-primary-container)}
m3-floating-toolbar[variant="vibrant"] m3-icon-button>button:hover{background:color-mix(in srgb,var(--md-on-primary-container) 12%,transparent)}
.m3-menu-trig{
  height:36px;padding:0 14px;border-radius:var(--md-shape-full);
  border:1.5px solid var(--md-outline-variant);background:var(--md-surface-container-high);color:var(--md-on-surface);
  font:600 0.85rem var(--md-font-plain);cursor:pointer;display:inline-flex;align-items:center;gap:6px;
  transition:background 160ms,transform 160ms var(--md-spring-fast);
}
.m3-menu-trig:active{transform:scale(0.95)}
m3-floating-toolbar[variant="vibrant"] .m3-menu-trig{
  background:color-mix(in srgb,var(--md-on-primary-container) 14%,transparent);
  border-color:color-mix(in srgb,var(--md-on-primary-container) 26%,transparent);
  color:var(--md-on-primary-container);
}

/* 5. Top App Bar, Navigation Bar, Navigation Rail & Tabs */
m3-top-app-bar{
  display:flex;align-items:center;gap:12px;min-height:64px;padding:10px 16px;
  background:var(--md-surface);color:var(--md-on-surface);position:sticky;top:0;z-index:25;
  border-bottom:1px solid var(--md-outline-variant);
}
.m3-top-title{font:700 1.25rem/1.2 var(--md-font-brand);margin-right:auto}

m3-nav-bar{
  display:flex;justify-content:space-around;align-items:center;padding:8px 8px calc(8px + env(safe-area-inset-bottom,0px));
  background:var(--md-surface-container);border-top:1px solid var(--md-outline-variant);
}
.m3-nav-item{
  border:none;background:transparent;color:var(--md-on-surface-variant);cursor:pointer;
  display:flex;flex-direction:column;align-items:center;gap:4px;padding:4px 12px;font:600 0.75rem var(--md-font-plain);
}
.m3-nav-pill{
  width:56px;height:32px;border-radius:var(--md-shape-full);display:grid;place-items:center;font-size:1.1rem;
  transition:background 220ms var(--md-spring-fast),transform 200ms var(--md-spring-fast);
}
.m3-nav-item[aria-current="page"]{color:var(--md-on-surface)}
.m3-nav-item[aria-current="page"] .m3-nav-pill{background:var(--md-secondary-container);color:var(--md-on-secondary-container)}

m3-nav-rail{
  display:flex;flex-direction:column;align-items:center;gap:10px;padding:14px 10px;width:82px;
  background:var(--md-surface-container-low);border-right:1px solid var(--md-outline-variant);border-radius:var(--md-shape-xl);
}

m3-tabs{display:flex;gap:4px;border-bottom:1px solid var(--md-outline-variant);overflow-x:auto;scrollbar-width:none}
.m3-tab{
  position:relative;flex:1;min-width:80px;border:none;background:transparent;color:var(--md-on-surface-variant);
  padding:12px 16px;font:600 0.88rem var(--md-font-plain);cursor:pointer;transition:color 180ms;
}
.m3-tab[aria-selected="true"]{color:var(--md-primary)}
.m3-tab[aria-selected="true"]::after{
  content:"";position:absolute;left:18%;right:18%;bottom:0;height:3px;
  border-radius:3px 3px 0 0;background:var(--md-primary);animation:m3Pop 200ms var(--md-spring-fast);
}

/* 6. Inputs: Text Field, Search Bar, Switch, Checkbox, Radio, Slider, Chip, Select, Date/Time */
m3-text-field{display:flex;flex-direction:column;gap:4px;width:100%}
.m3-tf-box{
  position:relative;display:flex;align-items:center;gap:8px;min-height:54px;padding:0 16px;
  border-radius:var(--md-shape-md);border:1.5px solid var(--md-outline);background:transparent;
  transition:border-color 180ms,box-shadow 180ms;
}
m3-text-field[variant="filled"] .m3-tf-box{
  border:none;border-bottom:2px solid var(--md-outline);border-radius:var(--md-shape-md) var(--md-shape-md) 0 0;
  background:var(--md-surface-container-highest);
}
.m3-tf-box:focus-within{border-color:var(--md-primary);box-shadow:0 0 0 1px var(--md-primary)}
.m3-tf-input{
  width:100%;border:none;outline:none;background:transparent;color:var(--md-on-surface);
  font:400 0.95rem var(--md-font-plain);padding:16px 0 6px;
}
.m3-tf-label{
  position:absolute;left:14px;top:50%;transform:translateY(-50%);pointer-events:none;
  padding:0 4px;font:500 0.92rem var(--md-font-plain);color:var(--md-on-surface-variant);
  background:var(--md-surface);transition:all 180ms var(--md-ease-effects);
}
m3-text-field[variant="filled"] .m3-tf-label{background:transparent}
.m3-tf-box:focus-within .m3-tf-label,.m3-tf-box[data-filled="true"] .m3-tf-label{
  top:0;transform:translateY(-50%);font-size:0.74rem;font-weight:600;color:var(--md-primary);
}
m3-text-field[variant="filled"] .m3-tf-box:focus-within .m3-tf-label,
m3-text-field[variant="filled"] .m3-tf-box[data-filled="true"] .m3-tf-label{top:10px}
.m3-tf-support{font-size:0.76rem;color:var(--md-on-surface-variant);padding-left:14px}
m3-text-field[error] .m3-tf-box{border-color:var(--md-error)}
m3-text-field[error] .m3-tf-label,m3-text-field[error] .m3-tf-support{color:var(--md-error)}

m3-search-bar{
  display:flex;align-items:center;gap:10px;height:54px;padding:0 18px;width:100%;
  border-radius:var(--md-shape-full);background:var(--md-surface-container-high);
  color:var(--md-on-surface);transition:box-shadow 180ms;
}
m3-search-bar:focus-within{box-shadow:0 0 0 2px var(--md-primary)}
m3-search-bar input{flex:1;border:none;outline:none;background:transparent;color:var(--md-on-surface);font:400 0.96rem var(--md-font-plain)}

m3-switch{display:inline-flex;align-items:center;gap:12px;cursor:pointer;user-select:none}
.m3-sw-track{
  width:52px;height:32px;border-radius:var(--md-shape-full);position:relative;flex-shrink:0;
  background:var(--md-surface-container-highest);border:2px solid var(--md-outline);
  transition:background 220ms var(--md-spring-fast),border-color 220ms;
}
.m3-sw-thumb{
  position:absolute;top:50%;left:5px;width:16px;height:16px;border-radius:50%;
  background:var(--md-outline);transform:translateY(-50%);display:grid;place-items:center;font-size:11px;font-weight:800;
  transition:all 240ms var(--md-spring-default);
}
m3-switch[checked] .m3-sw-track{background:var(--md-primary);border-color:var(--md-primary)}
m3-switch[checked] .m3-sw-thumb{left:22px;width:24px;height:24px;background:var(--md-on-primary);color:var(--md-primary)}

m3-checkbox{display:inline-flex;align-items:center;gap:10px;cursor:pointer;user-select:none}
.m3-cb-box{
  width:20px;height:20px;border-radius:4px;border:2px solid var(--md-outline);display:grid;place-items:center;
  font-size:13px;font-weight:800;color:var(--md-on-primary);transition:all 200ms var(--md-spring-fast);
}
m3-checkbox[checked] .m3-cb-box,m3-checkbox[indeterminate] .m3-cb-box{background:var(--md-primary);border-color:var(--md-primary);transform:scale(1.05)}

m3-radio{display:inline-flex;align-items:center;gap:10px;cursor:pointer;user-select:none}
.m3-rd-outer{width:20px;height:20px;border-radius:50%;border:2px solid var(--md-outline);display:grid;place-items:center;transition:border-color 180ms}
.m3-rd-dot{width:10px;height:10px;border-radius:50%;background:var(--md-primary);transform:scale(0);transition:transform 220ms var(--md-spring-fast)}
m3-radio[checked] .m3-rd-outer{border-color:var(--md-primary)}
m3-radio[checked] .m3-rd-dot{transform:scale(1)}

m3-slider{display:flex;flex-direction:column;gap:6px;width:100%}
.m3-sl-head{display:flex;justify-content:space-between;align-items:center;font:600 0.88rem var(--md-font-plain)}
.m3-sl-bubble{padding:3px 10px;border-radius:var(--md-shape-full);background:var(--md-primary);color:var(--md-on-primary);font-size:0.78rem;font-weight:700}
/* M3E slider: thick track, bar handle with a gap on both sides */
m3-slider input[type="range"]{appearance:none;width:100%;height:44px;margin:0;background:none;cursor:pointer}
m3-slider input[type="range"]::-webkit-slider-runnable-track{height:16px;border-radius:var(--md-shape-sm);background:linear-gradient(90deg,var(--md-primary) calc(var(--fill,0%)),color-mix(in srgb,var(--md-primary) 20%,transparent) calc(var(--fill,0%)))}
m3-slider input[type="range"]::-moz-range-track{height:16px;border-radius:var(--md-shape-sm);background:linear-gradient(90deg,var(--md-primary) calc(var(--fill,0%)),color-mix(in srgb,var(--md-primary) 20%,transparent) calc(var(--fill,0%)))}
m3-slider input[type="range"]::-webkit-slider-thumb{appearance:none;width:16px;height:44px;margin-top:-14px;border-radius:8px;background:var(--md-primary);border:6px solid var(--md-slider-gap,var(--md-surface-container-low));border-block-width:0}
m3-slider input[type="range"]::-moz-range-thumb{box-sizing:border-box;width:16px;height:44px;border-radius:8px;background:var(--md-primary);border:6px solid var(--md-slider-gap,var(--md-surface-container-low));border-block-width:0}
m3-card[variant="filled"] m3-slider{--md-slider-gap:var(--md-surface-container-highest)}

m3-chip{display:inline-flex}
m3-chip>button{
  display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px;border-radius:var(--md-shape-sm);
  border:1.5px solid var(--md-outline-variant);background:transparent;color:var(--md-on-surface-variant);
  font:600 0.84rem var(--md-font-plain);cursor:pointer;
  transition:all 220ms var(--md-spring-fast);
}
m3-chip[selected]>button{
  border-color:transparent;border-radius:var(--md-shape-full);
  background:var(--md-secondary-container);color:var(--md-on-secondary-container);
}

m3-select select,m3-date-picker input,m3-time-picker input{
  width:100%;min-height:48px;padding:10px 14px;border-radius:var(--md-shape-md);
  border:1.5px solid var(--md-outline);background:var(--md-surface-container-low);
  color:var(--md-on-surface);font:500 0.92rem var(--md-font-plain);outline:none;
}
/* Native arrows ignore padding and stick to the edge: draw our own chevron, aligned with the text inset */
m3-select{position:relative;display:block}
m3-select select{appearance:none;-webkit-appearance:none;padding-right:42px;text-overflow:ellipsis;cursor:pointer}
m3-select::after{
  content:"";position:absolute;right:18px;top:50%;width:8px;height:8px;margin-top:-7px;pointer-events:none;
  border:solid var(--md-on-surface-variant);border-width:0 2px 2px 0;border-radius:1px;transform:rotate(45deg);
}
m3-select select:focus,m3-date-picker input:focus,m3-time-picker input:focus{border-color:var(--md-primary)}

/* 7. Carousel, Lists, Divider, Badge, Tooltip, Banner, Snackbar, Side Sheet */
m3-carousel{
  display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:4px 0;
}
m3-carousel::-webkit-scrollbar{display:none}
m3-carousel>*{flex:0 0 min(260px,78vw);scroll-snap-align:start;border-radius:var(--md-shape-xl)}

m3-list{display:flex;flex-direction:column;border-radius:var(--md-shape-xl);overflow:hidden;background:var(--md-surface-container-low);border:1px solid var(--md-outline-variant)}
m3-list-item{
  display:flex;align-items:center;gap:14px;padding:13px 16px;color:var(--md-on-surface);
  border-bottom:1px solid var(--md-outline-variant);transition:background 140ms;
}
m3-list-item:last-child{border-bottom:none}
m3-list-item:hover{background:var(--md-surface-container)}
.m3-li-ico{width:44px;height:44px;border-radius:var(--md-shape-lg);display:grid;place-items:center;flex-shrink:0;background:var(--md-primary-container);color:var(--md-on-primary-container)}
.m3-li-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.m3-li-head{font:600 0.95rem var(--md-font-plain)}
.m3-li-sub{font:400 0.82rem var(--md-font-plain);color:var(--md-on-surface-variant)}

m3-divider{display:block;height:1px;width:100%;background:var(--md-outline-variant);margin:6px 0}
m3-divider[inset]{width:calc(100% - 32px);margin-inline:16px}

m3-badge{
  display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 6px;
  border-radius:var(--md-shape-full);background:var(--md-error);color:var(--md-on-error);font:700 0.7rem var(--md-font-plain);
}
m3-badge[dot]{min-width:8px;width:8px;height:8px;padding:0}

m3-banner{
  display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;
  border-radius:var(--md-shape-lg);background:var(--md-tertiary-container);color:var(--md-on-tertiary-container);
  font:500 0.88rem var(--md-font-plain);
}
.m3-banner-act{
  border:none;cursor:pointer;padding:7px 14px;border-radius:var(--md-shape-full);flex-shrink:0;
  background:var(--md-tertiary);color:var(--md-on-tertiary);font:600 0.82rem var(--md-font-plain);
  transition:transform 160ms var(--md-spring-fast),filter 140ms;
}
.m3-banner-act:hover{filter:brightness(1.08)}
.m3-banner-act:active{transform:scale(0.95)}

m3-tooltip{position:relative;display:inline-flex}
.m3-tip-pop{
  position:absolute;bottom:calc(100% + 8px);left:50%;transform:translateX(-50%) scale(0.92);
  padding:6px 12px;border-radius:var(--md-shape-sm);background:var(--md-inverse-surface);color:var(--md-inverse-on-surface);
  font:500 0.78rem var(--md-font-plain);white-space:nowrap;opacity:0;pointer-events:none;
  transition:opacity 160ms,transform 180ms var(--md-spring-fast);z-index:60;
}
m3-tooltip:hover .m3-tip-pop,m3-tooltip:focus-within .m3-tip-pop{opacity:1;transform:translateX(-50%) scale(1)}

m3-snackbar{
  position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom,0px));transform:translateX(-50%) translateY(16px);
  min-width:260px;max-width:min(92vw,460px);padding:12px 18px;border-radius:var(--md-shape-md);
  background:var(--md-inverse-surface);color:var(--md-inverse-on-surface);box-shadow:var(--md-elev-3);
  display:flex;align-items:center;justify-content:space-between;gap:14px;font:500 0.88rem var(--md-font-plain);
  opacity:0;pointer-events:none;transition:opacity 200ms,transform 240ms var(--md-spring-fast);z-index:80;
}
m3-snackbar[open]{opacity:1;transform:translateX(-50%) translateY(0);pointer-events:auto}
.m3-sb-act{border:none;background:transparent;color:var(--md-inverse-primary);font:700 0.86rem var(--md-font-plain);cursor:pointer}

/* Side Sheet (<dialog> anchored right) */
dialog.m3-side-sheet{
  inset:0 0 0 auto;margin:0;padding:0;height:100dvh;max-height:none;width:min(360px,88vw);max-width:none;
  border:none;border-radius:var(--md-shape-xl) 0 0 var(--md-shape-xl);
  background:var(--md-surface-container-low);color:var(--md-on-surface);box-shadow:var(--md-elev-3);
  overscroll-behavior:contain;
}
dialog.m3-side-sheet[open]{display:flex;flex-direction:column;gap:14px;padding:20px;animation:m3SlideLeft 260ms var(--md-spring-fast)}
dialog.m3-side-sheet::backdrop{background:rgba(0,0,0,0.48);overflow:hidden;overscroll-behavior:contain}
@keyframes m3SlideLeft{from{transform:translateX(100%)}to{transform:translateX(0)}}
@keyframes m3Pop{from{opacity:0;transform:scale(0.92)}to{opacity:1;transform:scale(1)}}

@media (prefers-reduced-motion: reduce){
  *,*::before,*::after{animation-duration:0.01ms!important;transition-duration:0.01ms!important}
}
`.trim();

  if (!usedTags || usedTags.size === 0) return fullCss;

  // Automatic CSS tree-shaking: keep core tokens/keyframes/typography and only rules for used <m3-*> tags
  const allowed = new Set(usedTags);
  if (allowed.has('m3-fab-menu')) allowed.add('m3-fab');
  if (allowed.has('m3-button-group')) allowed.add('m3-button');

  const lines = fullCss.split('\n');
  const kept: string[] = [];
  let inCompSection = false;
  let skippingBlock = false;
  let braceDepth = 0;

  for (const line of lines) {
    if (line.includes('M3 Expressive Component Styles')) {
      inCompSection = true;
      kept.push(line);
      continue;
    }
    if (!inCompSection) {
      kept.push(line);
      continue;
    }
    if (skippingBlock) {
      for (const ch of line) {
        if (ch === '{') braceDepth++;
        else if (ch === '}') braceDepth--;
      }
      if (braceDepth <= 0) skippingBlock = false;
      continue;
    }

    const tagMatches = line.match(/\bm3-[a-z-]+\b/g);
    if (tagMatches && !line.trimStart().startsWith('@') && !line.trimStart().startsWith('/*')) {
      const m3TagsOnLine = tagMatches.filter((t) =>
        [
          'm3-button', 'm3-icon-button', 'm3-button-group', 'm3-split-button', 'm3-fab', 'm3-fab-menu',
          'm3-loading-indicator', 'm3-progress', 'm3-card', 'm3-floating-toolbar', 'm3-top-app-bar',
          'm3-nav-bar', 'm3-nav-rail', 'm3-nav-drawer', 'm3-tabs', 'm3-text-field', 'm3-search-bar',
          'm3-switch', 'm3-checkbox', 'm3-radio', 'm3-slider', 'm3-chip', 'm3-select', 'm3-date-picker',
          'm3-time-picker', 'm3-carousel', 'm3-list', 'm3-list-item', 'm3-divider', 'm3-badge',
          'm3-banner', 'm3-tooltip', 'm3-snackbar', 'm3-menu', 'm3-dialog', 'm3-bottom-sheet', 'm3-side-sheet',
        ].includes(t)
      );
      if (m3TagsOnLine.length > 0 && !m3TagsOnLine.some((t) => allowed.has(t))) {
        let delta = 0;
        for (const ch of line) {
          if (ch === '{') delta++;
          else if (ch === '}') delta--;
        }
        if (delta > 0) {
          skippingBlock = true;
          braceDepth = delta;
        }
        continue;
      }
    }
    kept.push(line);
  }

  return kept.join('\n');
}
