import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {assetKeysFor, renderWrappedPage} from '../../packages/cli/src/wrapped/page.js';
import {ASSETS} from '../../packages/cli/src/wrapped/assets.js';
import {CLIENT, CLIENT_PARTS} from '../../packages/cli/src/wrapped/client.js';
import {RIG_DEFS, RIG_PARTS} from '../../packages/cli/src/wrapped/rig.js';
import {wrappedModel, type WrappedData} from '../../packages/cli/src/wrapped/model.js';
import {storySnapshot} from '../audit-ui/story-fixture.js';

// SYNTHETIC data only.
const fnSource = (name: string) => { const i = CLIENT.indexOf(`\nfunction ${name}(`); return CLIENT.slice(i + 1, CLIENT.indexOf('\n}\n', i) + 2); };
const PAGE_CSS = readFileSync(new URL('../../packages/cli/src/wrapped/page.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const COMPANION_CSS = readFileSync(new URL('../../packages/cli/src/wrapped/companion.css', import.meta.url), 'utf8');
const base = () => wrappedModel(storySnapshot(), {year: 2026, name: 'Robin'});
const slideIds = () => [...CLIENT.matchAll(/slide\('([a-z]+)'/g)].map(m => m[1]);
/** A slide's builder, from its slide('id' call to the next top-level slide or section. */
const slideSource = (id: string) => { const i = CLIENT.indexOf(`slide('${id}'`); return CLIENT.slice(i, CLIENT.indexOf('\n});\n', i)); };

describe('the living slopie', () => {
  const page = renderWrappedPage(base());

  it('embeds plush costumes and one fallback SVG rig without duplicate IDs', () => {
    expect(page.split(RIG_DEFS).length - 1).toBe(1);
    expect(page.split(RIG_PARTS).length - 1).toBe(1);
    expect(page).toContain('<template id="rig">');
    expect(RIG_PARTS).not.toMatch(/\sid="/); // clones never duplicate an id
    for (const id of ['eyes-layer', 'eyes-open', 'eyes-blink', 'eyes-sleepy', 'right-grip', 'zzz', 'prop-party-hat', 'prop-selfie', 'prop-manager-clipboard']) expect(RIG_PARTS).toContain(`data-p="${id}"`);
    const keys = assetKeysFor(base());
    expect(keys).toEqual(expect.arrayContaining(['guide-wave', 'plush-party', 'plush-wardrobe', 'plush-pilot', 'plush-purse', 'plush-letter']));
    const minimal = assetKeysFor({...base(), managing: null, first: null, last: null, priciest: null});
    for (const key of ['plush-pilot', 'plush-letter', 'plush-purse']) expect(minimal).not.toContain(key);
    expect(Object.keys(ASSETS).filter(k => k.startsWith('mascot-'))).toEqual([]);
    expect(assetKeysFor(base()).filter(k => k.startsWith('mascot-'))).toEqual([]);
    expect(CLIENT).not.toMatch(/\bMascot\(|drawBlob|poseFrames|mascot-mini/);
    // the hero raster is only for canvases (share images, the Konami rain)
    expect(JSON.parse(/id="wrapped-data">([\s\S]*?)<\/script>/.exec(page)![1]!).assets['mascot-hero']).toMatch(/^data:image\/webp;base64,/);
  });

  it('keeps the plush animator and fallback within the offline page budget', () => {
    expect(Buffer.byteLength(CLIENT_PARTS.buddy)).toBeLessThanOrEqual(24 * 1024);
    expect(Buffer.byteLength(ASSETS['plush-wardrobe']!.b64, 'base64')).toBeLessThan(100_000);
    expect(Buffer.byteLength(page + COMPANION_CSS + PAGE_CSS)).toBeLessThan(1.6 * 1024 * 1024);
    expect(Buffer.byteLength(RIG_DEFS + RIG_PARTS)).toBeLessThan(40 * 1024);
  });

  it('is a real button: focusable, labelled, Enter/Space poke it; the stage never sees its pointer', () => {
    const b = CLIENT_PARTS.buddy;
    expect(b).toContain("el('button', 'buddy')");
    expect(b).toContain("btn.setAttribute('aria-label'");
    expect(b).toContain("btn.addEventListener('click'");
    expect(b).toMatch(/btn\.addEventListener\('pointerdown', function \(e\) \{ e\.stopPropagation\(\)/);
  });

  it('lives on the compositor: breathing is CSS on the wrapper, expressions swap groups, reduced motion is still', () => {
    expect(COMPANION_CSS).toMatch(/\.b-fig \{[^}]*animation: plush-breathe/);
    expect(COMPANION_CSS).toContain('@keyframes scarf-lift');
    expect(COMPANION_CSS).toContain('@keyframes plush-wave');
    expect(COMPANION_CSS).toMatch(/prefers-reduced-motion: reduce[^}]*animation: none/);
    expect(PAGE_CSS).toMatch(/@keyframes b-breathe \{ 50% \{ transform: [^}]*\} \}/);
    expect(PAGE_CSS).toMatch(/prefers-reduced-motion: reduce\) \{ \.b-fig, \.b-sh/);
    expect(PAGE_CSS).toMatch(/#card\.still \.buddy \*/); // paused when the card is not visible
    const b = CLIENT_PARTS.buddy;
    expect(b).toContain("g.setAttribute('display', 'none')");
    expect(b).toMatch(/if \(reduced\) return;/); // no blinking under reduced motion
    expect(b).toContain('performance.now() - lastIn > 20000'); // dozes off after ~20 s of nothing
    expect(b).toContain("k !== last"); // never the same reaction twice in a row
    expect(b).toContain('taps === 3'); // dizzy
    expect(b).toContain('taps >= 5'); // the old easter egg
  });

  it('yields to the portrait on the final two pages and matches each narrated chapter', () => {
    const ids = slideIds();
    for (const id of ids) {
      if (id === 'share') { expect(fnSource('openShare')).toContain('Buddy.show(null, card)'); continue; }
      if (id === 'personality') {
        expect(slideSource(id)).toContain('portrait-art');
        expect(slideSource(id)).not.toMatch(/buddy:|FX\.sparkle|foil|shuffle/);
        continue;
      }
      expect(slideSource(id), id).toMatch(/buddy: \{ pose:/);
    }
    expect(fnSource('go')).toContain('Buddy.show(curRes.buddy || null, card)');
    const props: Record<string, string> = {hello: 'party-hat', bill: 'receipt', days: 'winter', models: 'headphones', talk: 'megaphone', length: 'pencil', priciest: 'monocle', projects: 'folders', team: 'pilot'};
    for (const [id, prop] of Object.entries(props)) expect(slideSource(id), id).toContain(`prop: '${prop}'`);
    expect(slideSource('clock')).toContain("prop: 'nightcap'");
    expect(slideSource('clock')).toContain("prop: 'mug'");
    expect(slideSource('manners')).toContain("fx: ['steam-puffs']");
    expect(slideSource('last')).toContain("eyes: 'crying'");
  });
});

describe('the lofi bed', () => {
  it('starts only from a gesture, fades in over 2.5 s, remembers mute, and ducks for reveals', () => {
    expect(CLIENT).toContain('function createLofi()');
    expect(CLIENT_PARTS.player.match(/createLofi\(\)/g)!.length).toBe(1); // called once, inside Music.play
    expect(CLIENT).toContain('begin: function () { if (begun) return; begun = true; if (soundOn) play(2500); }');
    expect(slideSource('hello')).toContain('Music.begin(); go(1);');
    expect(CLIENT).toContain("soundOn = store('slopie.muted') !== '1'");
    expect(fnSource('store')).toContain('try {');
    expect(CLIENT).toContain("var MOODS = { tokens: 'hype', personality: 'hype', bill: 'warm', priciest: 'warm', manners: 'warm', clock: 'night', last: 'tender', nickname: 'tender' };");
    expect(slideSource('personality')).toContain('Music.duck(true)');
    expect(fnSource('singularity')).toContain('Music.duck(true)');
    expect(fnSource('paintSound')).toContain("setIcon(b, soundOn ? 'soundOn' : 'soundOff')");
  });
});

describe('what you call your agent', () => {
  const withPet = (kind: 'name' | 'pet' | 'insult', term: string): WrappedData => {
    const d = base();
    return {...d, talk: {...(d.talk ?? {phrase: null, phraseCount: 0, runnersUp: [], nudge: null, nudgeCount: 0}), petName: term, petCount: 18, petKind: kind, petShare: .3, petOthers: [{term: 'dude', count: 4}]}};
  };
  it('words the slide by kind, one idea, with the term as the accent', async () => {
    const {copyOf} = await import('../../packages/cli/src/wrapped/model.js');
    const say = (d: WrappedData) => copyOf(d)['nickname']!.map(l => l.map(p => p[0]).join(''));
    expect(say(withPet('pet', 'bro'))).toEqual(['you called your agent bro 18 times.', 'it called you nothing. rude.']);
    expect(say(withPet('name', 'claude'))[0]).toBe('you called it claude 18 times.');
    expect(say(withPet('insult', 'i***t'))).toEqual(['you called it i***t 18 times.', "it still said 'you're absolutely right.'"]);
    expect(copyOf(withPet('pet', 'bro'))['nickname']![0]!.find(p => p[1] === 'em')![0]).toBe('bro');
    expect(copyOf({...base(), talk: null})['nickname']).toBeUndefined();
  });
  it('is page only: hidden without data, never on a share image or in the post', () => {
    expect(CLIENT).toContain("if (D.talk && D.talk.petName && D.talk.petCount > 0 && copy('nickname', 0)) slide('nickname'");
    for (const f of ['renderShare', 'post', 'shareKeys']) expect(fnSource(f), f).not.toMatch(/petName|petOthers|nickname|D\.talk/);
  });
});
