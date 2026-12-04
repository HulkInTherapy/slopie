import type {CatalogEntry} from './model-catalog.js';

/**
 * USD per million tokens, verified 2026-12-04.
 * https://docs.x.ai/developers/pricing
 * https://docs.x.ai/developers/pricing?campaign=voice-3-blog (Grok Build 0.1)
 * https://x.ai/news/grok-code-fast-1 (historical launch rates)
 */
const rates = (input: number, cache_read: number, output: number) => ({input, cache_read, output});
const standard = (id: string, short: ReturnType<typeof rates>, long?: ReturnType<typeof rates>): CatalogEntry => ({
  provider: 'xai', id, canonical: null, rates: short,
  ...(long ? {tiers: [{threshold: 200_000, rates: long}]} : {}),
});
const small = rates(1.25, 0.20, 2.50), smallLong = rates(2.50, 0.40, 5);
const full = rates(2, 0.50, 6), fullLong = rates(4, 1, 12);

export const xaiPrices: readonly CatalogEntry[] = [
  standard('grok-4.7', full, fullLong),
  standard('grok-4.7-build-fast', rates(4, 1, 12), rates(6, 1.50, 18)),
  standard('grok-4.6', full, fullLong),
  standard('grok-4.5', rates(2, 0.30, 6), rates(4, 0.60, 12)),
  standard('grok-4.3', small, smallLong),
  standard('grok-4.20-0309-reasoning', small, smallLong),
  standard('grok-4.20-0309-non-reasoning', small, smallLong),
  standard('grok-4.20-multi-agent-0309', small, smallLong),
  standard('grok-build-0.1', rates(1, 0.20, 2), rates(2, 0.40, 4)),
  standard('grok-code-fast-1', rates(0.20, 0.02, 1.50)),
];
