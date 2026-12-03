/**
 * The Wrapped page: one self-contained HTML file (fonts, styles, script and data inlined).
 *
 * It cannot phone home: the CSP below allows no network source at all, the fonts are embedded,
 * and the data travels in a `<script type="application/json">` block whose `<`, `>`, `&` and
 * U+2028/2029 are escaped, so no user string can close the block or become markup. The runtime
 * (client.js) only ever writes data with `textContent`.
 */
import CSS from './page.css?raw';
import CLIENT from './client.js?raw';
import {EMBLEMS} from './assets.js';
import {GEIST_MONO_WOFF2, GEIST_WOFF2, SERIF_ITALIC_WOFF2, SERIF_WOFF2} from './fonts.js';
import {postText, type WrappedData} from './model.js';

export const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:";

/** JSON safe inside a <script> element and in any HTML parser state. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const fontFace = (family: string, b64: string, weight = '100 900', style = 'normal') =>
  `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${b64}) format("woff2");font-weight:${weight};font-style:${style};font-display:block}`;

export function renderWrappedPage(data: WrappedData): string {
  // Only the user's own emblem travels in the page; with none embedded the page draws a procedural orb.
  const emblem = EMBLEMS[data.personality.id];
  const payload = {...data, emblem: emblem ? `data:image/webp;base64,${emblem}` : null,
    post: {plain: postText(data, null), withMultiple: postText(data, 999).replace('999×', '{x}×')}};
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
<style>${fontFace('Geist', GEIST_WOFF2)}${fontFace('Geist Mono', GEIST_MONO_WOFF2)}${fontFace('Instrument Serif', SERIF_WOFF2, '400')}${fontFace('Instrument Serif', SERIF_ITALIC_WOFF2, '400', 'italic')}
${CSS}</style>
</head>
<body>
<div id="aura-bg" class="aura" aria-hidden="true"></div>
<div id="card">
<div id="aura-card" class="aura" aria-hidden="true"></div>
<div id="veil" aria-hidden="true"></div>
<div id="bars" aria-hidden="true"></div>
<header id="top"><span id="brand" class="mono">slopie</span>
<div id="ctl"><button id="pause" class="ico" aria-label="Pause" aria-pressed="false"></button><button id="sound" class="ico" aria-label="Sound" aria-pressed="false"></button><button id="theme" class="ico" aria-label="Light or dark"></button></div></header>
<main id="stage"></main>
<canvas id="fx" aria-hidden="true"></canvas>
<footer id="foot"><button id="share" class="pill"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4m0 0L8 8m4-4 4 4M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg><span>Share this story</span></button><span id="hint" class="mono">\u2190 \u2192 move \u00b7 space pause \u00b7 100% local</span></footer>
</div>
<div id="grain" aria-hidden="true"></div>
<div id="toast" role="status"></div>
<script type="application/json" id="wrapped-data">${scriptJson(payload)}</script>
<script>${CLIENT}</script>
</body>
</html>
`;
}
