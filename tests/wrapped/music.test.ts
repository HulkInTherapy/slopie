import {runInNewContext} from 'node:vm';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import MUSIC from '../../packages/cli/src/wrapped/client/music.js?raw';

type Mood = 'calm' | 'night' | 'warm' | 'hype' | 'tender';
interface Player {
  start(fadeMs?: number): void;
  stop(fadeMs?: number): void;
  isPlaying(): boolean;
  setMood(mood: Mood): void;
  duck(on: boolean): void;
}
interface Automation {id: number; param: string; action: string; value: number; at: number; smoothing?: number}

function harness() {
  const events: Automation[] = [];
  const nodes: {id: number; kind: string; type: string}[] = [];
  const contexts: MockAudioContext[] = [];
  let noise: Float32Array;
  const userActivation = {isActive: false};
  const document = {hidden: false, addEventListener: vi.fn()};
  const makeNode = (kind: string) => {
    const id = nodes.length;
    const param = (name: string) => {
      const record = (action: string) => (value: number, at: number, smoothing?: number) => {
        events.push({id, param: name, action, value, at, smoothing});
      };
      return {value: 0, setValueAtTime: record('set'), linearRampToValueAtTime: record('linear'),
        exponentialRampToValueAtTime: record('exponential'), setTargetAtTime: record('target'), cancelAndHoldAtTime: vi.fn()};
    };
    const node = {id, kind, type: '', frequency: param('frequency'), detune: param('detune'), gain: param('gain'), Q: param('Q'),
      threshold: param('threshold'), knee: param('knee'), ratio: param('ratio'), attack: param('attack'), release: param('release'),
      connect: vi.fn(), start: vi.fn()};
    nodes.push(node);
    return node;
  };
  class MockAudioContext {
    readonly destination = makeNode('destination');
    readonly sampleRate = 48_000;
    state = 'suspended';
    private elapsed = 0;
    private startedAt = 0;
    constructor() { contexts.push(this); }
    get currentTime() { return this.elapsed + (this.state === 'running' ? (Date.now() - this.startedAt) / 1000 : 0); }
    resume = vi.fn(async () => {
      if (this.state !== 'running') this.startedAt = Date.now();
      this.state = 'running';
    });
    suspend = vi.fn(async () => {
      this.elapsed = this.currentTime;
      this.state = 'suspended';
    });
    close = vi.fn(async () => { this.state = 'closed'; });
    createGain = () => makeNode('gain');
    createOscillator = () => makeNode('oscillator');
    createBiquadFilter = () => makeNode('filter');
    createDynamicsCompressor = () => makeNode('compressor');
    createWaveShaper = () => makeNode('shaper');
    createBufferSource = () => makeNode('noise');
    createBuffer(_channels: number, length: number) {
      noise = new Float32Array(length);
      return {getChannelData: () => noise};
    }
  }
  const music: Player = runInNewContext(`(function () { 'use strict';\n${MUSIC}\nreturn createLofi(); })()`, {
    window: {AudioContext: MockAudioContext, navigator: {userActivation}}, document, setInterval, clearInterval, setTimeout, clearTimeout,
  });
  return {
    music, events, nodes, contexts, document, noise: () => noise,
    clickStart(fade?: number) { userActivation.isActive = true; music.start(fade); userActivation.isActive = false; },
    setHidden(hidden: boolean) { document.hidden = hidden; document.addEventListener.mock.calls[0]![1](); },
    notes(type: string) {
      const ids = new Set(nodes.filter(node => node.kind === 'oscillator' && node.type === type).map(node => node.id));
      return events.filter(event => ids.has(event.id) && event.param === 'frequency' && event.action === 'set');
    },
  };
}

const midi = (frequency: number) => Math.round(69 + 12 * Math.log2(frequency / 440));

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); });
afterEach(() => vi.useRealTimers());

describe('Wrapped lofi', () => {
  it('seeds the notes, groove and noise and varies the voicing on the second pass', () => {
    const first = harness(), second = harness();
    first.clickStart(); second.clickStart();
    vi.advanceTimersByTime(28_000);
    expect(first.events).toEqual(second.events);
    expect(first.noise()).toEqual(second.noise());
    const bass = first.notes('triangle');
    const bars = bass.filter((_, i) => i % 2 === 0);
    expect(bars.slice(0, 8).map(note => midi(note.value))).toEqual([29, 26, 31, 24, 29, 26, 31, 24]);
    expect(bars[1]!.at - bars[0]!.at).toBeCloseTo(4 * 60 / 74, 8);
    const notes = first.notes('sine');
    const voicing = (at: number) => notes.filter(event => event.at >= at && event.at <= at + .055 && event.value < 1050);
    expect(voicing(bars[0]!.at).map(event => midi(event.value))).not.toEqual(voicing(bars[4]!.at).map(event => midi(event.value)));
    const backbeat = first.events.find(event => event.action === 'linear' && event.param === 'gain' && event.value > .05 && event.at > .8 && event.at < .9);
    expect(backbeat).toBeDefined();
  });

  it('transitions the filter and tempo and swaps pitch sets on the next bar', () => {
    const a = harness();
    a.clickStart();
    vi.advanceTimersByTime(800);
    a.music.setMood('night');
    vi.advanceTimersByTime(18_000);
    const filter = a.events.find(event => event.action === 'target' && event.param === 'frequency');
    expect(filter).toMatchObject({value: 2400, at: .8, smoothing: .48});
    const bars = a.notes('triangle').filter((_, i) => i % 2 === 0);
    expect(bars.slice(0, 5).map(note => midi(note.value))).toEqual([29, 29, 26, 28, 33]);
    const transitioning = bars[1]!.at - bars[0]!.at;
    expect(transitioning).toBeGreaterThan(4 * 60 / 74);
    expect(transitioning).toBeLessThan(4 * 60 / 71);
    expect(bars[5]!.at - bars[4]!.at).toBeCloseTo(4 * 60 / 71, 3);
  });

  it('spaces offbeat hats with swing and changes drum density with the mood', () => {
    const tender = harness(), hype = harness();
    tender.music.setMood('tender'); hype.music.setMood('hype');
    tender.clickStart(); hype.clickStart();
    vi.advanceTimersByTime(52_000);
    const hats = (a: ReturnType<typeof harness>, density: number) =>
      a.events.filter(event => event.action === 'linear' && event.value === .021 + density * .014);
    expect(hats(hype, .78).length).toBeGreaterThan(hats(tender, .24).length * 1.5);
    for (const hit of hats(hype, .78)) {
      const beats = (hit.at - .035 - .004) / (60 / 78);
      expect(beats - Math.floor(beats)).toBeCloseTo(.58, 7);
    }
  });

  it('uses one gesture-started context and cancels stale stop timers on restart', () => {
    const a = harness();
    a.music.start();
    expect(a.contexts).toHaveLength(0);
    a.clickStart(); a.clickStart();
    const context = a.contexts[0]!;
    expect(context.resume).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
    a.music.duck(true); a.music.duck(true); a.music.duck(false);
    const duck = a.events.filter(event => event.action === 'linear' && (event.value === .32 || event.value === 1));
    expect(duck.map(({value, at}) => [value, at])).toEqual([[.32, .18], [1, .65]]);
    a.music.stop(); a.music.stop();
    expect(a.music.isPlaying()).toBe(false);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(650);
    a.clickStart();
    vi.advanceTimersByTime(800);
    expect(a.contexts).toHaveLength(1);
    expect(context.suspend).not.toHaveBeenCalled();
    expect(a.music.isPlaying()).toBe(true);
    a.music.stop(75);
    vi.advanceTimersByTime(100);
    expect(context.suspend).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('suspends in a hidden tab, resumes once visible, and stays stopped if muted there', () => {
    const a = harness();
    a.clickStart();
    vi.advanceTimersByTime(500);
    a.setHidden(true);
    const count = a.events.length;
    vi.advanceTimersByTime(15_000);
    expect(a.events).toHaveLength(count);
    expect(a.music.isPlaying()).toBe(true);
    expect(a.contexts[0]!.currentTime).toBe(.5);
    a.setHidden(false);
    vi.advanceTimersByTime(700);
    expect(a.events.length).toBeGreaterThan(count);
    a.setHidden(true);
    a.music.stop();
    a.setHidden(false);
    expect(a.contexts[0]!.resume).toHaveBeenCalledTimes(2);
    expect(a.contexts[0]!.suspend).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reuses a fixed pool of nodes over ten minutes of simulated playback', () => {
    const a = harness();
    a.clickStart(0);
    const graphSize = a.nodes.length;
    expect(graphSize).toBeLessThan(65);
    vi.advanceTimersByTime(300_000);
    a.music.setMood('hype');
    vi.advanceTimersByTime(300_000);
    expect(a.nodes).toHaveLength(graphSize);
    expect(a.contexts).toHaveLength(1);
    expect(a.notes('triangle').length).toBeGreaterThan(350);
    expect(vi.getTimerCount()).toBe(1);
  });
});
