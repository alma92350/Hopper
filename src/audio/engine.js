// Synthesised audio (Web Audio). No sample files. Must be created from a user gesture.
export class Sound {
  constructor() {
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.7; this.master.connect(c.destination);

    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    const noise = () => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; return s; };

    // thruster: noise -> lowpass -> gain, plus a sub rumble
    this.thr = { src: noise(), filt: c.createBiquadFilter(), gain: c.createGain(), osc: c.createOscillator(), og: c.createGain() };
    this.thr.filt.type = 'lowpass';
    this.thr.gain.gain.value = 0; this.thr.og.gain.value = 0;
    this.thr.osc.type = 'sawtooth'; this.thr.osc.frequency.value = 40;
    this.thr.src.connect(this.thr.filt).connect(this.thr.gain).connect(this.master);
    this.thr.osc.connect(this.thr.og).connect(this.master);
    this.thr.src.start(); this.thr.osc.start();

    // RCS hiss
    this.rcs = { src: noise(), filt: c.createBiquadFilter(), gain: c.createGain() };
    this.rcs.filt.type = 'highpass'; this.rcs.filt.frequency.value = 3000;
    this.rcs.gain.gain.value = 0;
    this.rcs.src.connect(this.rcs.filt).connect(this.rcs.gain).connect(this.master);
    this.rcs.src.start();

    // wind: bandpassed noise, louder with relative airspeed x air density
    this.wind = { src: noise(), filt: c.createBiquadFilter(), gain: c.createGain() };
    this.wind.filt.type = 'bandpass'; this.wind.filt.frequency.value = 500; this.wind.filt.Q.value = 0.6;
    this.wind.gain.gain.value = 0;
    this.wind.src.connect(this.wind.filt).connect(this.wind.gain).connect(this.master);
    this.wind.src.start();

    this.beepAt = 0;
  }

  resume() { return this.ctx.resume(); }
  setVolume(v) { this.master.gain.value = v; }

  // density 0 = vacuum: only sound conducted through the hull (muffled, quiet)
  update(throttle, rcsActivity, density, dt, airspeed = 0) {
    const t = this.ctx.currentTime, air = Math.min(1, 0.3 + density * 2);
    this.thr.gain.gain.setTargetAtTime(throttle * 0.5 * air, t, 0.05);
    this.thr.filt.frequency.setTargetAtTime(150 + throttle * (500 + 1500 * density), t, 0.08);
    this.thr.og.gain.setTargetAtTime(throttle * 0.25, t, 0.05);
    this.thr.osc.frequency.setTargetAtTime(32 + throttle * 28, t, 0.1);
    const w = Math.min(0.35, density * airspeed * 0.04);
    this.wind.gain.gain.setTargetAtTime(w, t, 0.2);
    this.wind.filt.frequency.setTargetAtTime(300 + airspeed * 14, t, 0.2);
    this.rcs.gain.gain.setTargetAtTime(Math.min(1, rcsActivity) * 0.05 * air, t, 0.02);
  }

  tone(freq, dur, type = 'sine', vol = 0.2, when = 0) {
    const c = this.ctx, t = c.currentTime + when, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  burst(dur, freq, vol, when = 0) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + when;
    s.buffer = this.noiseBuf; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(60, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t); s.stop(t + dur + 0.1);
  }

  beep(minGap = 0.4) {
    const t = this.ctx.currentTime;
    if (t < this.beepAt) return;
    this.beepAt = t + minGap;
    this.tone(1100, 0.12, 'square', 0.08);
  }

  touchdown(hard) { this.burst(hard ? 0.5 : 0.3, hard ? 900 : 500, hard ? 0.9 : 0.5); this.tone(70, 0.3, 'sine', 0.5); }
  crash() { this.burst(1.4, 2500, 1); this.tone(45, 1, 'sawtooth', 0.4); }
  success() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.18, i * 0.14)); }
  fail() { [330, 247, 185].forEach((f, i) => this.tone(f, 0.5, 'sawtooth', 0.12, i * 0.2)); }
  thunder() { this.burst(2.6, 420, 0.8); this.tone(36, 2.2, 'sawtooth', 0.22); }
  hiss() { this.burst(1.4, 7000, 0.22); }
  click() { this.tone(800, 0.05, 'square', 0.06); }
}
