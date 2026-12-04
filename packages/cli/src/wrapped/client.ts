/**
 * The Wrapped page runtime: plain browser JS in a few files under client/, joined in order into one IIFE and
 * inlined into the page (the CLI build and vitest both read them with `?raw`). They share one scope, so the
 * order matters: core → motion → art → buddy → music → fx → slides → share → player.
 */
import CORE from './client/core.js?raw';
import MOTION from './client/motion.js?raw';
import ART from './client/art.js?raw';
import BUDDY from './client/buddy.js?raw';
import MUSIC from './client/music.js?raw';
import FXJS from './client/fx.js?raw';
import SLIDES_A from './client/slides-a.js?raw';
import SLIDES_B from './client/slides-b.js?raw';
import SHARE from './client/share.js?raw';
import PLAYER from './client/player.js?raw';

export const CLIENT_PARTS = {core: CORE, motion: MOTION, art: ART, buddy: BUDDY, music: MUSIC, fx: FXJS, 'slides-a': SLIDES_A, 'slides-b': SLIDES_B, share: SHARE, player: PLAYER} as const;
export const CLIENT = `(function () {\n'use strict';\n${Object.values(CLIENT_PARTS).join('\n')}\n})();\n`;
