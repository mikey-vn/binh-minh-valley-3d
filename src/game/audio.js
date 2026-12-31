export class AmbientAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.windGain = null;
    this.rainGain = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.enabled = true;
    this.birdTimer = 3.0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.34 : 0.0;
      this.master.connect(this.ctx.destination);

      // Pink-filtered noise for soothing lake breeze & rain
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        data[i] = (b0 + b1 + b2 + w * 0.05) * 0.32;
      }

      const makeLoop = (freq, q) => {
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const flt = this.ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.value = freq;
        flt.Q.value = q;
        const g = this.ctx.createGain();
        g.gain.value = 0;
        src.connect(flt);
        flt.connect(g);
        g.connect(this.master);
        src.start();
        return g;
      };

      this.windGain = makeLoop(320, 0.75);
      this.rainGain = makeLoop(1400, 0.55);

      // Soft sedan engine purr
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'triangle';
      this.engineOsc.frequency.value = 60;
      const eFlt = this.ctx.createBiquadFilter();
      eFlt.type = 'lowpass';
      eFlt.frequency.value = 175;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(eFlt);
      eFlt.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOsc.start();
    } catch {
      // AudioContext unavailable
    }
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(on ? 0.34 : 0.0, this.ctx.currentTime, 0.12);
    }
  }

  update(dt, rainFactor, dayFactor, driving, speed) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.14 + rainFactor * 0.12, t, 0.4);
    this.rainGain.gain.setTargetAtTime(rainFactor * 0.44, t, 0.4);
    this.engineGain.gain.setTargetAtTime(
      driving ? 0.08 + Math.min(Math.abs(speed) / 20, 1) * 0.1 : 0.0,
      t,
      0.12
    );
    if (driving) {
      this.engineOsc.frequency.setTargetAtTime(54 + Math.abs(speed) * 4.4, t, 0.1);
    }

    // Occasional peaceful birdsong chirp on clear mornings/afternoons
    if (this.enabled && dayFactor > 0.4 && rainFactor < 0.2) {
      this.birdTimer -= dt;
      if (this.birdTimer <= 0) {
        this.birdTimer = 6 + Math.random() * 9;
        this.birdChirp();
      }
    }
  }

  birdChirp() {
    if (!this.ctx || !this.enabled) return;
    try {
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const f = 2200 + Math.random() * 900;
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 1.32, t + 0.07);
      o.frequency.exponentialRampToValueAtTime(f * 0.92, t + 0.16);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.04, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      o.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + 0.2);
    } catch {}
  }

  chime(freq = 587, dur = 0.18) {
    if (!this.ctx || !this.enabled) return;
    try {
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(freq * 1.25, t + dur);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + dur);
    } catch {}
  }
}
