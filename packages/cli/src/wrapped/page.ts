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
import {GEIST_MONO_WOFF2, GEIST_WOFF2} from './fonts.js';
import {postText, type WrappedData} from './model.js';

export const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:";

/** JSON safe inside a <script> element and in any HTML parser state. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const fontFace = (family: string, b64: string) =>
  `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${b64}) format("woff2");font-weight:100 900;font-style:normal;font-display:block}`;

export function renderWrappedPage(data: WrappedData): string {
  const payload = {...data, post: {plain: postText(data, null), withMultiple: postText(data, 999).replace('999×', '{x}×')}};
  const title = `${data.label === 'all time' ? 'your agents' : `your ${data.label}`}, wrapped · slopie`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark">
<title>${escapeText(title)}</title>
<style>${fontFace('Geist', GEIST_WOFF2)}${fontFace('Geist Mono', GEIST_MONO_WOFF2)}
${CSS}</style>
</head>
<body>
<div id="bars" aria-hidden="true"></div>
<header id="top"><div id="brand" class="mono"><b>slopie</b> \u00b7 ${escapeText(data.label)}<span class="wr"> wrapped</span></div>
<div id="ctl"><button id="sound" class="mono" aria-pressed="false">sound off</button><button id="pause" class="mono" aria-pressed="false">pause</button><span class="mascot" aria-hidden="true"></span></div></header>
<main id="stage"></main>
<canvas id="fx" aria-hidden="true"></canvas>
<footer id="foot" class="mono"><button id="save">save this card</button><span id="hint">\u2190 \u2192 to move \u00b7 space to pause \u00b7 all local</span></footer>
<div id="toast" role="status"></div>
<script type="application/json" id="wrapped-data">${scriptJson(payload)}</script>
<script>${CLIENT}</script>
</body>
</html>
`;
}
