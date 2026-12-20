// audio.js — synthesized sound only, no files: a puttering engine whose
// pitch follows the throttle, wind rush that grows with airspeed, a chime
// for each ring, a soft thump for the parcel, and a warning warble for stall.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.stallOsc = null;
    this.stallGain = null;
  }

  // Browsers require a gesture before audio; the game calls this on the
  // first key press or click.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;

    // Engine: two detuned saws through a lowpass, plus a putter LFO on gain.
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 62;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 31;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    const putter = ctx.createOscillator();
    putter.type = 'sine';
    putter.frequency.value = 13;
    const putterGain = ctx.createGain();
    putterGain.gain.value = 0.35;
    putter.connect(putterGain);
    putterGain.connect(this.engineGain.gain);
    this.engineOsc.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(ctx.destination);
    this.engineOsc.start();
    sub.start();
    putter.start();
    this.subOsc = sub;
    this.putter = putter;

    // Wind: filtered noise, gain from airspeed.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noise;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 780;
    windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(ctx.destination);
    windSrc.start();

    // Stall warble, silent until needed.
    this.stallOsc = ctx.createOscillator();
    this.stallOsc.type = 'triangle';
    this.stallOsc.frequency.value = 880;
    this.stallGain = ctx.createGain();
    this.stallGain.gain.value = 0;
    this.stallOsc.connect(this.stallGain);
    this.stallGain.connect(ctx.destination);
    this.stallOsc.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) {
      if (this.muted) this.ctx.suspend();
      else this.ctx.resume();
    }
    return this.muted;
  }

  // Called every frame while flying.
  update(throttle, speed, stalled, time) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = 46 + throttle * 88;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.subOsc.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    this.putter.frequency.setTargetAtTime(9 + throttle * 17, t, 0.1);
    this.engineGain.gain.setTargetAtTime(0.028 + throttle * 0.075, t, 0.12);
    this.windGain.gain.setTargetAtTime(Math.min(0.11, speed * 0.0011), t, 0.2);
    const warble = stalled ? (Math.sin(time * 16) > 0 ? 0.045 : 0.005) : 0;
    this.stallGain.gain.setTargetAtTime(warble, t, 0.03);
  }

  silence() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, t, 0.15);
    this.windGain.gain.setTargetAtTime(0, t, 0.15);
    this.stallGain.gain.setTargetAtTime(0, t, 0.05);
  }

  tone(freq, dur, type = 'sine', gain = 0.12, when = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const start = ctx.currentTime + when;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(gain, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  ringChime(index) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7, 1318.5];
    const f = scale[Math.min(index, scale.length - 1)];
    this.tone(f, 0.55, 'sine', 0.14);
    this.tone(f * 2, 0.35, 'sine', 0.05);
  }

  parcelDrop() {
    this.tone(660, 0.7, 'sine', 0.09, 0, 220);
  }

  parcelLanded(good) {
    if (good) {
      this.tone(392, 0.3, 'triangle', 0.14);
      this.tone(523.25, 0.3, 'triangle', 0.14, 0.12);
      this.tone(659.25, 0.55, 'triangle', 0.15, 0.24);
    } else {
      this.tone(196, 0.6, 'triangle', 0.13, 0, 130);
    }
  }

  thud(hard) {
    this.tone(hard ? 70 : 95, 0.35, 'sine', hard ? 0.3 : 0.16, 0, 42);
  }

  fanfare() {
    [392, 523.25, 659.25, 783.99].forEach((f, i) => {
      this.tone(f, 0.6, 'triangle', 0.14, i * 0.14);
    });
    this.tone(1046.5, 1.1, 'triangle', 0.15, 0.58);
  }

  crash() {
    this.tone(120, 0.9, 'sawtooth', 0.2, 0, 34);
    this.tone(64, 1.1, 'sine', 0.32, 0, 28);
  }
}
