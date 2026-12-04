/* Wrapped background music. No audio is allocated until start() is called.
 * const music = createLofi();
 * Call music.start(fadeMs = 2500) from a user click. music.stop(fadeMs = 1200)
 * fades and suspends audio. music.isPlaying() reports the requested play state,
 * including while the tab is hidden. music.setMood('calm'|'night'|'warm'|'hype'|'tender')
 * changes the arrangement. music.duck(true/false) lowers or restores its level.
 */
function createLofi() {
  // MIDI root and four Rhodes notes. Alternate voicings on the second pass.
  const moods = {
    calm: {bpm: 74, cutoff: 3200, drums: .48, chords: [
      [41, 57, 60, 64, 67], [38, 53, 57, 60, 64], [43, 53, 58, 62, 69], [36, 52, 58, 62, 69],
    ]}, // Fmaj9 · Dm9 · Gm9 · C13
    night: {bpm: 71, cutoff: 2400, drums: .32, chords: [
      [45, 55, 59, 60, 64], [41, 55, 57, 60, 64], [38, 53, 57, 60, 64], [40, 53, 56, 62, 67],
    ]}, // Am9 · Fmaj9 · Dm9 · E7(b9,#9)
    warm: {bpm: 75, cutoff: 3450, drums: .58, chords: [
      [36, 55, 59, 62, 64], [40, 55, 59, 62, 66], [45, 55, 59, 60, 64], [41, 55, 57, 60, 64],
    ]}, // Cmaj9 · Em9 · Am9 · Fmaj9
    hype: {bpm: 78, cutoff: 3900, drums: .78, chords: [
      [38, 53, 57, 60, 64], [43, 53, 57, 59, 64], [36, 55, 59, 62, 64], [45, 55, 59, 61, 64],
    ]}, // Dm9 · G13 · Cmaj9 · A9
    tender: {bpm: 70, cutoff: 2700, drums: .24, chords: [
      [46, 57, 60, 62, 65], [45, 53, 57, 60, 67], [43, 53, 57, 58, 62], [41, 55, 57, 60, 64],
    ]}, // Bbmaj9 · Fadd9/A · Gm9 · Fmaj9
  };
  const LOOKAHEAD = .11;
  const LEVEL = .29;
  let context, voices, bass, kick, snare, hats, crackle, tone, master, dynamics;
  let playing = false, ducked = false, requestedState, transportRequest = 0;
  let interval, stopTimer;
  let nextTime, chord, mood = moods.calm;
  let step = 0, bpm = mood.bpm, drumDensity = mood.drums;
  // The same sequence and noise on each page load. Noise generation has its own seed.
  let sequenceSeed = 0x5a17f00d;
  function random() {
    sequenceSeed = (Math.imul(sequenceSeed, 1664525) + 1013904223) >>> 0;
    return sequenceSeed / 4294967296;
  }
  const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);

  function gain(value, destination) {
    const node = context.createGain();
    node.gain.value = value;
    node.connect(destination);
    return node;
  }
  function filter(type, frequency, q, destination) {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    node.connect(destination);
    return node;
  }
  function oscillator(type, frequency, destination) {
    const node = context.createOscillator();
    node.type = type;
    node.frequency.value = frequency;
    node.connect(destination);
    node.start();
    return node;
  }
  function lfo(frequency, depth, destination) {
    const output = gain(depth, destination);
    oscillator('sine', frequency, output);
    return output;
  }
  function buildGraph() {
    const out = gain(0, context.destination);
    master = out.gain;
    const duckBus = gain(ducked ? .32 : 1, out);
    dynamics = duckBus.gain;
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -23;
    compressor.knee.value = 18;
    compressor.ratio.value = 2;
    compressor.attack.value = .018;
    compressor.release.value = .26;
    compressor.connect(duckBus);
    tone = filter('lowpass', mood.cutoff, .65, compressor);
    const tape = context.createWaveShaper();
    tape.curve = Float32Array.from({length: 257}, (_, i) => Math.tanh(1.55 * (i / 128 - 1)) / 1.55);
    tape.connect(tone);

    const keysBus = gain(.86, tape);
    lfo(3.15, .12, keysBus.gain);
    const bassEnv = gain(0, tape);
    const bassOsc = oscillator('triangle', 65, bassEnv);
    const wow = lfo(.43, 4.8, bassOsc.detune);
    const flutter = lfo(6.3, 1.15, bassOsc.detune);
    bass = {amp: bassEnv.gain, pitch: bassOsc.frequency};
    voices = Array.from({length: 9}, () => {
      const env = gain(0, keysBus);
      const carrier = oscillator('sine', 220, env);
      wow.connect(carrier.detune);
      flutter.connect(carrier.detune);
      const bell = gain(0, carrier.frequency);
      const overtone = oscillator('sine', 660, bell);
      wow.connect(overtone.detune);
      flutter.connect(overtone.detune);
      return {amp: env.gain, pitch: carrier.frequency, fm: bell.gain, overtone: overtone.frequency, freeAt: 0};
    });

    const kickEnv = gain(0, tape);
    const kickOsc = oscillator('sine', 48, kickEnv);
    kick = {amp: kickEnv.gain, pitch: kickOsc.frequency};
    const noise = context.createBufferSource();
    const buffer = context.createBuffer(1, Math.round(context.sampleRate * 1.73), context.sampleRate);
    let noiseSeed = 0x173bdeaf;
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      noiseSeed = (Math.imul(noiseSeed, 1664525) + 1013904223) >>> 0;
      data[i] = noiseSeed / 2147483648 - 1;
    }
    noise.buffer = buffer;
    noise.loop = true;
    snare = noiseChannel(noise, 'bandpass', 1560, .83, 0, tape);
    hats = noiseChannel(noise, 'highpass', 4500, .55, 0, tape);
    crackle = noiseChannel(noise, 'bandpass', 2150, 1.3, 0, tape);
    noiseChannel(noise, 'lowpass', 1450, .6, .004, tape);
    noise.start();
  }
  function noiseChannel(source, type, cutoff, q, level, output) {
    const envelope = gain(level, output);
    source.connect(filter(type, cutoff, q, envelope));
    return envelope.gain;
  }

  function envelope(param, at, peak, attack, end) {
    param.setValueAtTime(0, at);
    param.linearRampToValueAtTime(peak, at + attack);
    param.exponentialRampToValueAtTime(.0001, at + end - .008);
    param.linearRampToValueAtTime(0, at + end);
  }
  function key(note, at, beat, length, volume) {
    const voice = voices.find(candidate => candidate.freeAt <= at);
    if (!voice) return;
    const pitch = hz(note);
    voice.freeAt = at + length;
    voice.pitch.setValueAtTime(pitch, at);
    voice.overtone.setValueAtTime(pitch * 3.003, at);
    voice.fm.setValueAtTime(pitch * .70, at);
    voice.fm.exponentialRampToValueAtTime(pitch * .08, at + Math.min(beat * .65, length - .018));
    envelope(voice.amp, at, volume, .023, length);
  }
  function bassNote(note, at, beat, volume) {
    bass.pitch.setValueAtTime(hz(note - 12), at);
    bass.amp.setValueAtTime(0, at);
    bass.amp.linearRampToValueAtTime(volume, at + .04);
    bass.amp.exponentialRampToValueAtTime(volume * .48, at + beat * .51);
    bass.amp.exponentialRampToValueAtTime(.0001, at + beat * 1.28);
    bass.amp.linearRampToValueAtTime(0, at + beat * 1.30);
  }
  function kickNote(at, strength) {
    kick.pitch.setValueAtTime(107, at);
    kick.pitch.exponentialRampToValueAtTime(43, at + .105);
    envelope(kick.amp, at, strength, .007, .26);
  }

  function schedule(at) {
    const place = step % 8;
    const bar = Math.floor(step / 8);
    const beat = 60 / bpm;
    const accent = random();
    const variation = random();
    const texture = random();
    if (place === 0) {
      const [root, ...notes] = mood.chords[bar % 4];
      if (bar >= 4) {
        // Lift the bottom voice or drop the top one an octave on the second pass.
        if (bar % 2 === 0) notes.push(notes.shift() + 12);
        else notes.unshift(notes.pop() - 12);
      }
      chord = {root, notes};
      chord.notes.forEach((note, i) => key(note, at + i * .018, beat, beat * 2.8, (.051 - i * .003) * (.85 + accent * .24)));
      bassNote(chord.root, at, beat, .15);
    } else if (place === 4) {
      bassNote(chord.root, at, beat, .077 + accent * .026);
    } else if (place === (bar % 2 === 0 ? 5 : 6) && accent < .72) {
      chord.notes.slice(1).forEach((note, i) => key(note, at + i * .022, beat, beat * 1.6, .030));
    } else if (place === 3 && accent < .39) {
      key(chord.notes[1 + Math.floor(variation * 3)] + 12, at, beat, beat * 1.3, .023);
    }

    if (place === 0 || (place === 4 && accent < .52 + drumDensity * .42) || (place === 7 && accent < drumDensity * .28)) {
      kickNote(at, place === 0 ? .17 : .092 + .035 * drumDensity);
    }
    if (place === 2 || (place === 6 && accent < .76 + .22 * drumDensity)) {
      envelope(snare, at + .014, (.042 + .043 * drumDensity) * (.87 + variation * .24), .014, .165);
    }
    if (place % 2 === 1 && variation < .26 + drumDensity * .62) {
      envelope(hats, at, .021 + drumDensity * .014, .004, .047);
    }
    if (texture < .19) {
      envelope(crackle, at + .049 + variation * .12, .012 + accent * .024, .0015, .019);
    }
    step = (step + 1) % 64;
    nextTime += beat * (place % 2 ? .42 : .58);
    bpm += (mood.bpm - bpm) * .17;
    drumDensity += (mood.drums - drumDensity) * .18;
  }

  function tick() {
    if (!playing || document.hidden || context.state !== 'running') return;
    const now = context.currentTime;
    // A delayed callback skips the backlog and picks up on the current step.
    if (nextTime === undefined || nextTime < now) nextTime = now + .035;
    while (nextTime < now + LOOKAHEAD) schedule(nextTime);
  }
  function clearSchedule() {
    if (interval !== undefined) clearInterval(interval);
    interval = undefined;
  }
  function wake() {
    if (requestedState !== 'running') {
      requestedState = 'running';
      const request = ++transportRequest;
      context.resume().catch(() => {
        if (request !== transportRequest || context.state === 'running') return;
        requestedState = undefined;
        playing = false;
        clearSchedule();
      });
    }
    if (interval === undefined) interval = setInterval(tick, 25);
    tick();
  }
  function sleep() {
    clearSchedule();
    if (requestedState === 'suspended') return;
    requestedState = 'suspended';
    const request = ++transportRequest;
    context.suspend().catch(() => {
      if (request === transportRequest) requestedState = undefined;
    });
  }
  function ramp(param, value, ms) {
    const now = context.currentTime;
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
    else {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
    }
    if (ms > 0) param.linearRampToValueAtTime(value, now + ms / 1000);
    else param.setValueAtTime(value, now);
  }
  function visibilityChanged() {
    if (document.hidden) {
      clearTimeout(stopTimer);
      if (!playing) ramp(master, 0, 0);
      sleep();
    } else if (playing) wake();
  }
  function start(fadeMs = 2500) {
    if (playing || document.hidden || window.navigator?.userActivation?.isActive === false) return;
    if (!context) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      try {
        context = new Audio();
        buildGraph();
      } catch {
        if (context) context.close().catch(() => {});
        context = undefined;
        return;
      }
      document.addEventListener('visibilitychange', visibilityChanged);
    }
    clearTimeout(stopTimer);
    playing = true;
    ramp(master, LEVEL, fadeMs);
    wake();
  }
  function stop(fadeMs = 1200) {
    if (!playing) return;
    playing = false;
    clearSchedule();
    if (document.hidden || context.state !== 'running' || fadeMs <= 0) {
      ramp(master, 0, 0);
      sleep();
    } else {
      ramp(master, 0, fadeMs);
      stopTimer = setTimeout(sleep, fadeMs + 25);
    }
  }
  function setMood(name) {
    if (!Object.prototype.hasOwnProperty.call(moods, name) || mood === moods[name]) return;
    mood = moods[name];
    if (tone) tone.frequency.setTargetAtTime(mood.cutoff, context.currentTime, .48);
    else { bpm = mood.bpm; drumDensity = mood.drums; }
  }
  function duck(on) {
    if (ducked === Boolean(on)) return;
    ducked = Boolean(on);
    if (dynamics) ramp(dynamics, ducked ? .32 : 1, ducked ? 180 : 650);
  }
  return {start, stop, isPlaying: () => playing, setMood, duck};
}
