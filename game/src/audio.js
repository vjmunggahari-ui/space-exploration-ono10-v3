// Tiny WebAudio synth bleeps: no audio files, no network.
// Everything is an oscillator + gain envelope, created lazily on first user input.

/** Create the sound board. Safe to call where AudioContext does not exist. */
export function createAudio() {
  const board = {
    ctx: null,
    muted: false,
    /** Lazily build the context on the first sound (a user gesture unlocks it). */
    ensure() {
      if (this.ctx || typeof window === 'undefined') return;
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        this.ctx = null;
      }
    },
    /** One blip: frequency, seconds, wave shape, volume. */
    blip(freq, dur, type, vol) {
      if (this.muted) return;
      this.ensure();
      if (!this.ctx) return;
      try {
        const t = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(vol || 0.08, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + dur);
      } catch {
        // Audio is garnish: never let it break the game.
      }
    },
    /** Drill whirr: a falling sawtooth chirp. */
    drill() {
      this.blip(180, 0.35, 'sawtooth', 0.05);
      this.blip(90, 0.4, 'square', 0.04);
    },
    /** Discovery chime: three rising notes. */
    discovery() {
      this.blip(523, 0.18, 'sine', 0.09);
      setTimeout(() => this.blip(659, 0.18, 'sine', 0.09), 110);
      setTimeout(() => this.blip(784, 0.3, 'sine', 0.1), 220);
    },
    /** Low-resource alarm: two short buzzes. */
    alarm() {
      this.blip(220, 0.12, 'square', 0.05);
      setTimeout(() => this.blip(220, 0.12, 'square', 0.05), 160);
    },
    /** Beacon planted: a soft two-tone ping. */
    beacon() {
      this.blip(880, 0.12, 'sine', 0.07);
      setTimeout(() => this.blip(1174, 0.2, 'sine', 0.07), 100);
    },
    /** Shuttle hop: a rising sweep as the rover lifts off. */
    hop() {
      this.blip(330, 0.22, 'sine', 0.08);
      setTimeout(() => this.blip(494, 0.22, 'sine', 0.08), 120);
      setTimeout(() => this.blip(740, 0.3, 'sine', 0.09), 240);
    },
    /** Research unlocked: a bright three-note arpeggio. */
    research() {
      this.blip(392, 0.14, 'triangle', 0.09);
      setTimeout(() => this.blip(523, 0.14, 'triangle', 0.09), 100);
      setTimeout(() => this.blip(659, 0.24, 'triangle', 0.1), 200);
    },
    /** Button / start blip. */
    ui() {
      this.blip(660, 0.08, 'sine', 0.06);
    },
  };
  return board;
}
