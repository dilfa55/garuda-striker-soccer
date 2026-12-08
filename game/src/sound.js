// All sound is synthesised with WebAudio: no audio files, no network. The
// context is created on the first user gesture; until then every call is a
// silent no-op, so staged screenshots never fail on audio.

export function createSound() {
  let context = null;

  function ensure() {
    if (context !== null) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
    } catch {
      context = null;
    }
    return context;
  }

  function unlock() {
    const ctx = ensure();
    if (ctx !== null && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function tone(frequency, duration, type, gainValue, slideTo) {
    const ctx = ensure();
    if (ctx === null) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, ctx.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + duration);
      gain.gain.setValueAtTime(gainValue, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration + 0.02);
    } catch {
      // Audio is decoration: never let it break the game.
    }
  }

  function noise(duration, gainValue, filterFrequency) {
    const ctx = ensure();
    if (ctx === null) return;
    try {
      const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFrequency;
      filter.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainValue, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      source.connect(filter).connect(gain).connect(ctx.destination);
      source.start();
    } catch {
      // Audio is decoration: never let it break the game.
    }
  }

  return {
    unlock,
    /** A boot kick: low thump. */
    kick() {
      tone(140, 0.09, 'sine', 0.35, 55);
      noise(0.05, 0.12, 900);
    },
    /** A pass: short soft tick. */
    pass() {
      tone(520, 0.05, 'triangle', 0.12, 380);
    },
    /** A shot: rising whoosh. */
    shot() {
      noise(0.18, 0.22, 1600);
      tone(220, 0.16, 'sawtooth', 0.06, 520);
    },
    /** A tackle: dull thud. */
    tackle() {
      noise(0.08, 0.2, 500);
    },
    /** A save: glove smack. */
    save() {
      noise(0.1, 0.25, 1200);
    },
    /** A goal: the crowd roars, then a whistle. */
    cheer() {
      noise(2.2, 0.5, 1000);
      noise(2.2, 0.3, 2400);
      tone(880, 0.5, 'sine', 0.08, 1320);
    },
    /** The referee's whistle: two blasts. */
    whistle(long) {
      tone(2350, long ? 0.7 : 0.28, 'square', 0.07);
      setTimeout(() => tone(2350, long ? 0.7 : 0.28, 'square', 0.07), long ? 750 : 320);
    },
    /** A menu blip. */
    click() {
      tone(660, 0.06, 'triangle', 0.14, 880);
    },
  };
}
