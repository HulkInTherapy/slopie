/**
 * The Wrapped page: one self-contained HTML file (fonts, illustrations, styles, script and data inlined).
 *
 * It cannot phone home: the CSP below allows no network source at all, the fonts and images are embedded as
 * data: URIs, and the data travels in a `<script type="application/json">` block whose `<`, `>`, `&` and
 * U+2028/2029 are escaped, so no user string can close the block or become markup. The runtime (client/)
 * only ever writes data with `textContent`.
 */
import CSS from './page.css?raw';
import COMPANION from './companion.css?raw';
import {CLIENT} from './client.js';
import {ASSETS} from './assets.js';
import {MASCOT_HERO, RIG_DEFS, RIG_PARTS} from './rig.js';
import {COPY} from './copy.js';
import {BRICOLAGE_WOFF2, DEPARTURE_WOFF2, DOTO_WOFF2, GEIST_WOFF2} from './fonts.js';
import {postText, type WrappedData} from './model.js';

export const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:";

/** JSON safe inside a <script> element and in any HTML parser state. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const fontFace = (family: string, b64: string, weight = '100 900', extra = '') =>
  `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${b64}) format("woff2");font-weight:${weight};font-style:normal;font-display:block${extra}}`;

/** The illustrations a page carries: what its slides use, and only the user's own personality emblem. */
export function assetKeysFor(data: WrappedData): string[] {
  const id = data.personality.id.replace(/_/g, '-');
  return ['grain-tile', 'hero-2026-light', 'hero-2026-dark', 'guide', 'night-guide',
    'guide-wave', 'plush-wardrobe', 'plush-party', ...(data.managing ? ['plush-pilot'] : []),
    ...(data.first || data.last ? ['plush-letter'] : []),
    ...(data.priciest ? ['plush-purse'] : []), ...(data.manners ? ['plush-storm','plush-love'] : []),
    'snow-light', 'snow-night', `emblem-${id}`, `night-emblem-${id}`].filter(k => ASSETS[k]);
}

export function renderWrappedPage(data: WrappedData): string {
  const assets: Record<string, string> = {};
  for (const k of assetKeysFor(data)) { const a = ASSETS[k]!; assets[k] = `data:image/${a.type};base64,${a.b64}`; }
  assets['mascot-hero'] = `data:image/webp;base64,${MASCOT_HERO}`; // the rig as a raster, for canvases
  const payload = {...data, assets,
    post: {plain: postText(data, null), withMultiple: postText(data, 999).replace('999×', '{x}×')},
    // the few lines the page itself decides (it knows the local time; the model does not)
    eggs: {lateNight: COPY.hello.lateNight, go: COPY.hello.go, dizzy: COPY.eggs.dizzy, singularity: COPY.tokens.unlocked, bossLine: COPY.tokens.tier['boss'],
      share: {story: COPY.share.story, wide: COPY.share.wide, post: COPY.share.post, replay: COPY.share.replay, x: COPY.share.x, linkedin: COPY.share.linkedin, native: COPY.share.native}}};
  const title = `${data.label === 'all time' ? 'your agents' : `your ${data.label}`}, wrapped · slopie`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>${escapeText(title)}</title>
<style>${fontFace('Bricolage Grotesque', BRICOLAGE_WOFF2, '200 800')}${fontFace('Doto', DOTO_WOFF2, '100 900', ';font-variation-settings:"ROND" 100')}${fontFace('Departure Mono', DEPARTURE_WOFF2, '400')}${fontFace('Geist', GEIST_WOFF2)}
${CSS}\n${COMPANION}</style>
</head>
<body>
<svg id="rig-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>${RIG_DEFS}</defs></svg>
<template id="rig"><svg viewBox="0 0 256 256" class="rig">${RIG_PARTS}</svg></template>
<div id="backdrop" aria-hidden="true"></div>
<div id="card">
<div id="scene" aria-hidden="true"></div>
<canvas id="specks" aria-hidden="true"></canvas>
<div id="bars" aria-hidden="true"></div>
<header id="top"><span class="brand">slopie <span id="chapter"></span></span>
<div class="ctl"><button id="pause" class="ico" aria-label="Pause" aria-pressed="false"></button><button id="sound" class="ico" aria-label="Sound" aria-pressed="false"></button><button id="theme" class="ico" data-act="theme" aria-label="Light or dark"></button></div></header>
<main id="stage"></main>
<canvas id="fx" aria-hidden="true"></canvas>
<footer id="foot"><button id="share" class="pill quiet"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4m0 0L8 8m4-4 4 4M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg><span>share this</span></button><span id="hint">\u2190 \u2192 move \u00b7 space pause \u00b7 100% local</span></footer>
</div>
<section id="share-view" aria-label="share your year"></section>
<header id="share-top"><button id="back" class="ico" aria-label="Back to the story"></button><span class="brand">slopie</span><div class="ctl"><button id="theme2" class="ico" data-act="theme" aria-label="Light or dark"></button></div></header>
<div id="grain" aria-hidden="true"></div>
<div id="toast" role="status"></div>
<script type="application/json" id="wrapped-data">${scriptJson(payload)}</script>
<script>${CLIENT}</script>
</body>
</html>
`;
}
