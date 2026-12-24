/**
 * A tiny slopie for the terminal: the waving plush at 23×24 half-block pixels (3 bytes each, 000000 = nothing).
 * The face is drawn on top, so it can blink.
 */
import {Buffer} from 'node:buffer';
import type {Canvas} from '../audit-ui/gfx/canvas.js';
import {hx} from '../audit-ui/gfx/color.js';

export const SPRITE = {w: 23, h: 24} as const;
const PIXELS = Buffer.from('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', 'base64');
const INK = hx('2a2340'), GLINT = hx('ffffff'), MOUTH = hx('c4557a');

/** Draws it with its top-left at cell (x, y). It bobs by one half-block and blinks every few seconds. */
export function drawSlopie(c: Canvas, x: number, y: number, ms: number, happy = false): void {
  const lift = Math.sin(ms / 420) > 0.2 ? 0 : 1, blink = ms % 3400 > 3270;
  const at = (px: number, py: number, color: number) => c.px(x + px, y * 2 + py + lift, color);
  for (let py = 0; py < SPRITE.h; py++) for (let px = 0; px < SPRITE.w; px++) {
    const i = (py * SPRITE.w + px) * 3, color = (PIXELS[i]! << 16) | (PIXELS[i + 1]! << 8) | PIXELS[i + 2]!;
    if (color) at(px, py, color);
  }
  for (const ex of [FACE.x - 3, FACE.x + 3]) {
    if (happy) { at(ex - 1, FACE.y, INK); at(ex, FACE.y - 1, INK); at(ex + 1, FACE.y, INK); }
    else if (blink) { at(ex, FACE.y, INK); at(ex + 1, FACE.y, INK); }
    else { at(ex, FACE.y - 1, INK); at(ex + 1, FACE.y - 1, INK); at(ex, FACE.y, INK); at(ex + 1, FACE.y, INK); at(ex, FACE.y - 1, GLINT); }
  }
  at(FACE.x, FACE.y + 2, happy ? MOUTH : INK); at(FACE.x + 1, FACE.y + 2, happy ? MOUTH : INK);
  if (happy) at(FACE.x, FACE.y + 3, MOUTH), at(FACE.x + 1, FACE.y + 3, MOUTH);
}
const FACE = {x: 11, y: 9} as const;
