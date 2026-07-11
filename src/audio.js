/**
 * Lightweight procedural audio for the tactical FPS.
 *
 * Every play method returns a Promise<boolean>. The promise resolves to false
 * when Web Audio is unavailable or the browser has not allowed audio yet. It is
 * safe to ignore the promise for fire-and-forget game sounds.
 */
export class AudioEngine {
  constructor({ masterVolume = 0.72, muted = false } = {}) {
    this.context = null;
    this.output = null;
    this.compressor = null;
    this._noiseBuffer = null;
    this._initPromise = null;
    this._volume = clamp(masterVolume, 0, 1);
    this._muted = Boolean(muted);
  }

  static isSupported() {
    return typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext);
  }

  get isReady() {
    return Boolean(this.context && this.context.state === 'running');
  }

  get masterVolume() {
    return this._volume;
  }

  get muted() {
    return this._muted;
  }

  /** Call from a pointer/key event to satisfy browser autoplay policies. */
  async init() {
    if (!AudioEngine.isSupported()) return false;

    if (!this.context) {
      const Context = window.AudioContext || window.webkitAudioContext;
      this.context = new Context();

      this.output = this.context.createGain();
      this.compressor = this.context.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 8;
      this.compressor.attack.value = 0.002;
      this.compressor.release.value = 0.16;
      this.output.gain.value = this._muted ? 0 : this._volume;
      this.output.connect(this.compressor);
      this.compressor.connect(this.context.destination);
    }

    if (this.context.state === 'running') return true;
    if (!this._initPromise) {
      this._initPromise = this.context.resume()
        .then(() => this.context.state === 'running')
        .catch(() => false)
        .finally(() => { this._initPromise = null; });
    }
    return this._initPromise;
  }

  resume() {
    return this.init();
  }

  setMasterVolume(value, rampSeconds = 0.025) {
    this._volume = clamp(Number(value) || 0, 0, 1);
    if (this.output && this.context && !this._muted) {
      this.output.gain.cancelScheduledValues(this.context.currentTime);
      this.output.gain.setTargetAtTime(this._volume, this.context.currentTime, Math.max(0.001, rampSeconds));
    }
    return this._volume;
  }

  setMuted(muted) {
    this._muted = Boolean(muted);
    if (this.output && this.context) {
      const value = this._muted ? 0 : this._volume;
      this.output.gain.cancelScheduledValues(this.context.currentTime);
      this.output.gain.setTargetAtTime(value, this.context.currentTime, 0.012);
    }
    return this._muted;
  }

  toggleMuted() {
    return this.setMuted(!this._muted);
  }

  async dispose() {
    const context = this.context;
    this.context = null;
    this.output = null;
    this.compressor = null;
    this._noiseBuffer = null;
    this._initPromise = null;
    if (context && context.state !== 'closed') await context.close();
  }

  playRifle({ volume = 1, pitch = 1 } = {}) {
    return this._run((t) => {
      const jitter = randomBetween(0.96, 1.04) * pitch;
      this._noise({ start: t, duration: 0.105, volume: 0.95 * volume, frequency: 2450 * jitter, q: 0.55, type: 'bandpass', attack: 0.001 });
      this._noise({ start: t, duration: 0.34, volume: 0.42 * volume, frequency: 620 * jitter, q: 0.8, type: 'lowpass', attack: 0.001 });
      this._tone({ start: t, duration: 0.14, frequency: 118 * jitter, endFrequency: 48, volume: 0.58 * volume, type: 'sine' });
      this._click(t + 0.018, 0.32 * volume, 1800 * jitter);
      this._click(t + 0.072, 0.16 * volume, 1050 * jitter);
    });
  }

  playPistol({ volume = 1, pitch = 1 } = {}) {
    return this._run((t) => {
      const jitter = randomBetween(0.98, 1.04) * pitch;
      this._noise({ start: t, duration: 0.075, volume: 0.72 * volume, frequency: 3300 * jitter, q: 0.62, type: 'bandpass', attack: 0.001 });
      this._noise({ start: t, duration: 0.19, volume: 0.24 * volume, frequency: 820 * jitter, q: 0.7, type: 'lowpass' });
      this._tone({ start: t, duration: 0.08, frequency: 164 * jitter, endFrequency: 70, volume: 0.38 * volume, type: 'triangle' });
      this._click(t + 0.045, 0.22 * volume, 2300 * jitter);
    });
  }

  playKnife({ volume = 1, hit = false } = {}) {
    return this._run((t) => {
      this._noise({ start: t, duration: hit ? 0.11 : 0.2, volume: (hit ? 0.5 : 0.26) * volume, frequency: hit ? 820 : 3000, q: hit ? 0.85 : 0.45, type: 'bandpass', attack: 0.018 });
      this._tone({ start: t + 0.008, duration: hit ? 0.13 : 0.08, frequency: hit ? 170 : 760, endFrequency: hit ? 82 : 310, volume: (hit ? 0.33 : 0.13) * volume, type: hit ? 'triangle' : 'sine' });
      if (hit) this._click(t + 0.016, 0.24 * volume, 560);
    });
  }

  playEmpty({ volume = 1 } = {}) {
    return this._run((t) => {
      this._click(t, 0.27 * volume, 1450);
      this._click(t + 0.035, 0.1 * volume, 920);
    });
  }

  playReload({ volume = 1, weapon = 'rifle' } = {}) {
    return this._run((t) => {
      const rifle = weapon !== 'pistol';
      this._mechanical(t, 0.23 * volume, rifle ? 720 : 1050, 0.075);
      this._mechanical(t + (rifle ? 0.42 : 0.28), 0.34 * volume, rifle ? 510 : 860, 0.11);
      this._click(t + (rifle ? 0.66 : 0.49), 0.19 * volume, 1200);
      this._mechanical(t + (rifle ? 0.94 : 0.67), 0.38 * volume, rifle ? 980 : 1380, 0.09);
      this._click(t + (rifle ? 1.01 : 0.73), 0.21 * volume, rifle ? 620 : 920);
    });
  }

  playFootstep(surface = 'concrete', { volume = 1, speed = 1 } = {}) {
    const surfaces = {
      concrete: { low: 185, high: 1550, crunch: 0.32, length: 0.12 },
      metal: { low: 260, high: 3300, crunch: 0.42, length: 0.16 },
      wood: { low: 145, high: 980, crunch: 0.23, length: 0.15 },
      dirt: { low: 105, high: 620, crunch: 0.52, length: 0.18 },
      grass: { low: 92, high: 1300, crunch: 0.38, length: 0.2 },
      water: { low: 118, high: 2100, crunch: 0.5, length: 0.24 },
    };
    const profile = surfaces[surface] || surfaces.concrete;
    return this._run((t) => {
      const variation = randomBetween(0.88, 1.12);
      const level = volume * clamp(speed, 0.45, 1.45);
      this._tone({ start: t, duration: 0.075, frequency: profile.low * variation, endFrequency: 58, volume: 0.18 * level, type: 'sine' });
      this._noise({ start: t, duration: profile.length, volume: profile.crunch * level, frequency: profile.high * variation, q: surface === 'metal' ? 1.5 : 0.75, type: 'bandpass', attack: 0.003 });
      if (surface === 'metal') this._tone({ start: t + 0.012, duration: 0.12, frequency: 1120 * variation, endFrequency: 760, volume: 0.09 * level, type: 'sine' });
    });
  }

  playHit(headshot = false, { volume = 1 } = {}) {
    if (typeof headshot === 'object') {
      volume = headshot.volume ?? 1;
      headshot = Boolean(headshot.headshot);
    }
    return this._run((t) => {
      this._noise({ start: t, duration: headshot ? 0.09 : 0.12, volume: (headshot ? 0.42 : 0.32) * volume, frequency: headshot ? 2500 : 680, q: headshot ? 2.2 : 0.75, type: 'bandpass' });
      this._tone({ start: t, duration: 0.1, frequency: headshot ? 720 : 150, endFrequency: headshot ? 420 : 72, volume: (headshot ? 0.27 : 0.21) * volume, type: headshot ? 'triangle' : 'sine' });
      if (headshot) {
        this._tone({ start: t + 0.012, duration: 0.24, frequency: 1840, endFrequency: 1320, volume: 0.13 * volume, type: 'sine' });
        this._click(t + 0.006, 0.3 * volume, 3400);
      }
    });
  }

  playDamage({ volume = 1, intensity = 1 } = {}) {
    return this._run((t) => {
      const amount = clamp(intensity, 0.2, 1.5) * volume;
      this._tone({ start: t, duration: 0.28, frequency: 92, endFrequency: 44, volume: 0.5 * amount, type: 'sine' });
      this._noise({ start: t, duration: 0.32, volume: 0.25 * amount, frequency: 420, q: 0.65, type: 'lowpass', attack: 0.006 });
      this._tone({ start: t + 0.16, duration: 0.15, frequency: 74, endFrequency: 48, volume: 0.22 * amount, type: 'sine' });
    });
  }

  playBombBeep({ volume = 1, urgency = 0 } = {}) {
    return this._run((t) => {
      const pitch = 1 + clamp(urgency, 0, 1) * 0.18;
      this._tone({ start: t, duration: 0.075, frequency: 1320 * pitch, endFrequency: 1520 * pitch, volume: 0.23 * volume, type: 'square', attack: 0.003 });
      this._tone({ start: t + 0.085, duration: 0.065, frequency: 1550 * pitch, endFrequency: 1690 * pitch, volume: 0.18 * volume, type: 'square', attack: 0.003 });
    });
  }

  playBombPlant({ volume = 1 } = {}) {
    return this._run((t) => {
      [0, 0.19, 0.37, 0.55, 0.72].forEach((offset, index) => {
        this._tone({ start: t + offset, duration: 0.055, frequency: 760 + index * 75, endFrequency: 880 + index * 75, volume: 0.13 * volume, type: 'square', attack: 0.002 });
      });
      this._tone({ start: t + 0.91, duration: 0.22, frequency: 980, endFrequency: 1480, volume: 0.2 * volume, type: 'sine', attack: 0.008 });
      this._mechanical(t + 1.08, 0.18 * volume, 700, 0.08);
    });
  }

  playBombDefuse({ volume = 1 } = {}) {
    return this._run((t) => {
      this._mechanical(t, 0.24 * volume, 940, 0.08);
      this._noise({ start: t + 0.12, duration: 0.72, volume: 0.11 * volume, frequency: 1800, q: 2.8, type: 'bandpass', attack: 0.06 });
      [0.18, 0.39, 0.61, 0.82].forEach((offset, index) => this._click(t + offset, (0.13 + index * 0.015) * volume, 1100 + index * 120));
      this._tone({ start: t + 0.9, duration: 0.16, frequency: 1180, endFrequency: 720, volume: 0.18 * volume, type: 'triangle' });
    });
  }

  playBombExplosion({ volume = 1 } = {}) {
    return this._run((t) => {
      this._noise({ start: t, duration: 0.22, volume: 1.15 * volume, frequency: 1050, q: 0.42, type: 'lowpass', attack: 0.001 });
      this._noise({ start: t + 0.035, duration: 1.85, volume: 0.7 * volume, frequency: 310, q: 0.55, type: 'lowpass', attack: 0.002 });
      this._noise({ start: t + 0.18, duration: 2.25, volume: 0.3 * volume, frequency: 1450, q: 0.65, type: 'bandpass', attack: 0.02 });
      this._tone({ start: t, duration: 1.4, frequency: 74, endFrequency: 23, volume: 1.0 * volume, type: 'sine', attack: 0.001 });
      this._tone({ start: t + 0.04, duration: 0.58, frequency: 43, endFrequency: 26, volume: 0.62 * volume, type: 'triangle' });
    });
  }

  playRoundCue(result = 'start', { volume = 1 } = {}) {
    const cues = {
      start: [[0, 520, 0.08], [0.105, 700, 0.1]],
      win: [[0, 392, 0.13], [0.13, 523, 0.13], [0.26, 659, 0.26]],
      lose: [[0, 330, 0.14], [0.15, 277, 0.14], [0.3, 220, 0.3]],
      planted: [[0, 440, 0.09], [0.12, 440, 0.09], [0.24, 660, 0.18]],
    };
    const notes = cues[result] || cues.start;
    return this._run((t) => {
      notes.forEach(([offset, frequency, duration]) => {
        this._tone({ start: t + offset, duration, frequency, endFrequency: frequency * 1.012, volume: 0.17 * volume, type: result === 'lose' ? 'triangle' : 'sine', attack: 0.008 });
      });
    });
  }

  playUIClick(kind = 'default', { volume = 1 } = {}) {
    const settings = {
      default: [780, 0.055, 0.12],
      hover: [1080, 0.035, 0.065],
      confirm: [940, 0.075, 0.15],
      error: [260, 0.12, 0.18],
    }[kind] || [780, 0.055, 0.12];
    return this._run((t) => {
      this._tone({ start: t, duration: settings[1], frequency: settings[0], endFrequency: settings[0] * (kind === 'error' ? 0.72 : 1.12), volume: settings[2] * volume, type: kind === 'error' ? 'sawtooth' : 'sine', attack: 0.002 });
      if (kind === 'confirm') this._tone({ start: t + 0.055, duration: 0.075, frequency: 1250, endFrequency: 1450, volume: 0.1 * volume, type: 'sine' });
    });
  }

  // Short aliases keep gameplay call sites readable.
  rifle(options) { return this.playRifle(options); }
  pistol(options) { return this.playPistol(options); }
  knife(options) { return this.playKnife(options); }
  empty(options) { return this.playEmpty(options); }
  reload(options) { return this.playReload(options); }
  footstep(surface, options) { return this.playFootstep(surface, options); }
  hit(headshot, options) { return this.playHit(headshot, options); }
  damage(options) { return this.playDamage(options); }
  bombBeep(options) { return this.playBombBeep(options); }
  bombPlant(options) { return this.playBombPlant(options); }
  bombDefuse(options) { return this.playBombDefuse(options); }
  bombExplosion(options) { return this.playBombExplosion(options); }
  roundCue(result, options) { return this.playRoundCue(result, options); }
  uiClick(kind, options) { return this.playUIClick(kind, options); }

  async _run(buildSound) {
    if (!(await this.init()) || !this.context || !this.output) return false;
    buildSound(this.context.currentTime + 0.004);
    return true;
  }

  _noise({ start, duration, volume, frequency, q = 0.7, type = 'bandpass', attack = 0.001 }) {
    const ctx = this.context;
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = this._getNoiseBuffer();
    source.playbackRate.value = randomBetween(0.94, 1.06);
    filter.type = type;
    filter.frequency.setValueAtTime(Math.max(30, frequency), start);
    filter.Q.value = q;
    this._envelope(gain.gain, start, duration, volume, attack);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.output);
    const offsetMax = Math.max(0, source.buffer.duration - duration - 0.02);
    source.start(start, Math.random() * offsetMax, duration + 0.015);
    source.stop(start + duration + 0.025);
    this._cleanup(source, [source, filter, gain]);
  }

  _tone({ start, duration, frequency, endFrequency = frequency, volume, type = 'sine', attack = 0.001 }) {
    const ctx = this.context;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(Math.max(18, frequency), start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(18, endFrequency), start + duration);
    oscillator.detune.value = randomBetween(-5, 5);
    this._envelope(gain.gain, start, duration, volume, attack);
    oscillator.connect(gain);
    gain.connect(this.output);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
    this._cleanup(oscillator, [oscillator, gain]);
  }

  _click(start, volume, frequency) {
    this._tone({ start, duration: 0.026, frequency, endFrequency: frequency * 0.58, volume, type: 'square', attack: 0.001 });
    this._noise({ start, duration: 0.034, volume: volume * 0.55, frequency: frequency * 1.2, q: 1.4, type: 'bandpass' });
  }

  _mechanical(start, volume, frequency, duration) {
    this._noise({ start, duration, volume, frequency, q: 1.15, type: 'bandpass', attack: 0.002 });
    this._tone({ start, duration: duration * 0.72, frequency, endFrequency: frequency * 0.45, volume: volume * 0.45, type: 'triangle' });
  }

  _envelope(param, start, duration, volume, attack) {
    const peak = Math.max(0.0001, volume);
    const end = start + Math.max(0.012, duration);
    param.cancelScheduledValues(start);
    param.setValueAtTime(0.0001, start);
    param.exponentialRampToValueAtTime(peak, Math.min(end - 0.006, start + Math.max(0.001, attack)));
    param.exponentialRampToValueAtTime(0.0001, end);
  }

  _getNoiseBuffer() {
    if (this._noiseBuffer) return this._noiseBuffer;
    const length = Math.ceil(this.context.sampleRate * 2.5);
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    let previous = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      previous = previous * 0.18 + white * 0.82;
      data[i] = previous;
    }
    this._noiseBuffer = buffer;
    return buffer;
  }

  _cleanup(source, nodes) {
    source.addEventListener('ended', () => {
      nodes.forEach((node) => {
        try { node.disconnect(); } catch { /* already disconnected */ }
      });
    }, { once: true });
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

export default AudioEngine;
