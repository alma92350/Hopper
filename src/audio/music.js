// Generative ambient music: a slow evolving pad plus sparse bell notes, per world.
// Everything is synthesised; the mood comes from the scale/root in data/worlds/*.json "music".
const SCALES = {
  minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
  phrygian: [0, 1, 3, 5, 7, 8, 10], pent: [0, 2, 4, 7, 9],
};

export class Music {
  constructor(sound) {
    this.ctx = sound.ctx;
    this.out = this.ctx.createGain(); this.out.gain.value = 0; this.out.connect(sound.master);
    this.level = 0.5; this.duck = 1; this.params = null; this.timer = null; this.voices = [];
    // a little echo for the bells
    this.delay = this.ctx.createDelay(1.5); this.delay.delayTime.value = 0.42;
    const fb = this.ctx.createGain(); fb.gain.value = 0.38;
    this.delay.connect(fb).connect(this.delay); this.delay.connect(this.out);
    this.rnd = Math.random;
  }

  setVolume(v) { this.level = v; this.apply(); }
  setDuck(on) { this.duck = on ? 0.35 : 1; this.apply(); }
  apply() { this.out.gain.setTargetAtTime(this.level * 0.5 * this.duck * (this.params ? 1 : 0), this.ctx.currentTime, 0.6); }

  setWorld(p) {
    if (this.params === p) return;
    this.params = p;
    clearInterval(this.timer);
    this.stopVoices();
    if (!p) { this.apply(); return; }
    this.chordIdx = 0; this.beat = 0;
    this.newChord();
    this.timer = setInterval(() => this.tick(), 2000);
    this.apply();
  }

  freq(root, scale, degree, octave = 0) {
    const s = SCALES[scale] || SCALES.minor, n = s.length;
    const oct = Math.floor(degree / n) + octave, step = s[((degree % n) + n) % n];
    return root * 2 ** ((step + 12 * oct) / 12);
  }

  stopVoices() {
    const t = this.ctx.currentTime;
    for (const v of this.voices) { v.g.gain.setTargetAtTime(0, t, 1.2); v.o.stop(t + 6); }
    this.voices = [];
  }

  newChord() {
    const p = this.params, t = this.ctx.currentTime;
    this.stopVoices();
    const root = [0, 3, 4, 2, 5][this.chordIdx++ % 5];
    for (const [i, deg] of [root, root + 2, root + 4].entries()) {
      for (const det of [-6, 6]) {
        const o = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
        o.type = i === 0 ? 'triangle' : 'sine'; o.frequency.value = this.freq(p.root, p.scale, deg, i === 0 ? -1 : 0); o.detune.value = det;
        f.type = 'lowpass'; f.frequency.value = 900;
        g.gain.value = 0; g.gain.setTargetAtTime(0.09, t, 2.5);
        o.connect(f).connect(g).connect(this.out); o.start(t);
        this.voices.push({ o, g });
      }
    }
  }

  bell() {
    const p = this.params, t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine'; o.frequency.value = this.freq(p.root, p.scale, Math.floor(this.rnd() * 7), 2);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.1, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, t + 3.5);
    o.connect(g); g.connect(this.out); g.connect(this.delay); o.start(t); o.stop(t + 4);
  }

  tick() {
    if (!this.params) return;
    this.beat++;
    if (this.beat % 5 === 0) this.newChord();
    if (this.rnd() < 0.6) this.bell();
  }
}
