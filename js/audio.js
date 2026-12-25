/* =================================================================
   Pocket Arena — Procedural Web Audio Engine
   Pure Web Audio API synthesis, zero external audio assets.
   ================================================================= */
(function (global) {
  'use strict';

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.noiseBuffer = null;
    }

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.noiseBuffer && this.ctx) {
        const sampleRate = this.ctx.sampleRate;
        const len = Math.floor(sampleRate * 0.6);
        const buf = this.ctx.createBuffer(1, len, sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buf;
      }
      return this.ctx;
    }

    setMuted(flag) {
      this.muted = !!flag;
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    _tone(freq, dur, { type = 'sine', gain = 0.12, delay = 0, endFreq = null, attack = 0.008 } = {}) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
      }
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(gain, now + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(env);
      env.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    _noise(dur, { freq = 1800, q = 1.2, filterType = 'bandpass', gain = 0.12, delay = 0, endFreq = null } = {}) {
      const ctx = this.ensureContext();
      if (!ctx || !this.noiseBuffer) return;
      const now = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), now + dur);
      }
      filter.Q.value = q;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(gain, now + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(filter);
      filter.connect(env);
      env.connect(ctx.destination);
      src.start(now);
      src.stop(now + dur + 0.03);
    }

    playClick() {
      this._tone(520, 0.055, { type: 'triangle', gain: 0.07, endFreq: 340, attack: 0.003 });
    }

    playTear() {
      // Crisp foil-paper rip with rising shimmer
      this._noise(0.32, { freq: 900, endFreq: 3400, q: 1.1, gain: 0.18, filterType: 'bandpass' });
      this._noise(0.18, { freq: 2600, endFreq: 5200, q: 2.0, gain: 0.09, delay: 0.08, filterType: 'highpass' });
      this._tone(420, 0.18, { type: 'sine', gain: 0.06, delay: 0.16, endFreq: 840 });
    }

    playCardFlip() {
      // Soft cardstock snap + brush
      this._noise(0.075, { freq: 1400, endFreq: 680, q: 1.0, gain: 0.1, filterType: 'bandpass' });
      this._tone(240, 0.06, { type: 'triangle', gain: 0.055, endFreq: 160, attack: 0.002 });
    }

    playRarityChime(tier) {
      if (tier <= 1) {
        // Common: single warm marimba tap
        this._tone(392.0, 0.2, { type: 'sine', gain: 0.08 });
      } else if (tier === 2) {
        // Uncommon: gentle rising third
        this._tone(440.0, 0.22, { type: 'triangle', gain: 0.08 });
        this._tone(554.37, 0.28, { type: 'sine', gain: 0.09, delay: 0.07 });
      } else if (tier === 3) {
        // Rare: crisp triad
        [523.25, 659.25, 783.99].forEach((f, i) => {
          this._tone(f, 0.34, { type: 'triangle', gain: 0.085, delay: i * 0.065 });
        });
      } else if (tier === 4) {
        // Double Rare EX: luminous maj7 arpeggio
        [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((f, i) => {
          this._tone(f, 0.45, { type: 'triangle', gain: 0.09, delay: i * 0.06 });
          this._tone(f * 2, 0.3, { type: 'sine', gain: 0.03, delay: i * 0.06 + 0.01 });
        });
      } else if (tier === 5) {
        // Illustration Rare: harp cascade
        [587.33, 739.99, 880.0, 1108.73, 1174.66, 1479.98].forEach((f, i) => {
          this._tone(f, 0.65, { type: 'sine', gain: 0.085, delay: i * 0.065 });
          this._tone(f * 0.5, 0.5, { type: 'triangle', gain: 0.04, delay: i * 0.065 });
        });
      } else {
        // Crown Rare: radiant golden fanfare chord
        this._noise(0.18, { freq: 3800, endFreq: 7200, q: 1.5, gain: 0.06, filterType: 'highpass' });
        [261.63, 392.0, 523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => {
          this._tone(f, 0.95, { type: i < 2 ? 'triangle' : 'sine', gain: i < 2 ? 0.08 : 0.07, delay: i * 0.055 });
        });
        this._tone(1567.98, 0.9, { type: 'sine', gain: 0.05, delay: 0.42 });
      }
    }

    playDiceRoll() {
      // Cluster of wooden/ivory die clacks
      const taps = [0, 0.055, 0.115, 0.185, 0.25, 0.32];
      taps.forEach((d, idx) => {
        const pitch = 760 + (idx % 3) * 140 + Math.random() * 110;
        this._noise(0.032, { freq: pitch, q: 3.0, gain: 0.095 - idx * 0.008, delay: d });
        this._tone(pitch * 0.45, 0.028, { type: 'triangle', gain: 0.045, delay: d, attack: 0.001 });
      });
    }

    playDiceCrit() {
      [783.99, 1046.5, 1318.51, 1567.98].forEach((f, i) => {
        this._tone(f, 0.38, { type: 'triangle', gain: 0.09, delay: i * 0.045 });
      });
    }

    playHit(isMagic = false, isCrit = false) {
      if (isMagic) {
        this._tone(isCrit ? 660 : 480, 0.24, { type: 'sine', gain: 0.14, endFreq: 160 });
        this._noise(0.18, { freq: 2200, endFreq: 700, q: 1.5, gain: 0.11 });
      } else {
        this._tone(isCrit ? 190 : 145, 0.16, { type: 'sawtooth', gain: 0.12, endFreq: 48 });
        this._noise(0.12, { freq: 720, endFreq: 200, q: 0.9, gain: 0.16, filterType: 'lowpass' });
      }
      if (isCrit) {
        this._tone(987.77, 0.2, { type: 'triangle', gain: 0.08, delay: 0.02, endFreq: 1318.5 });
      }
    }

    playHeal() {
      [523.25, 659.25, 783.99].forEach((f, i) => {
        this._tone(f, 0.28, { type: 'sine', gain: 0.075, delay: i * 0.055 });
      });
    }

    playPoison() {
      this._tone(210, 0.22, { type: 'sawtooth', gain: 0.06, endFreq: 130 });
      this._noise(0.16, { freq: 1100, endFreq: 600, q: 4.0, gain: 0.06 });
    }

    playShield() {
      this._tone(330, 0.22, { type: 'triangle', gain: 0.09, endFreq: 440 });
      this._tone(495, 0.26, { type: 'sine', gain: 0.07, delay: 0.04 });
    }

    playVictory() {
      [392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this._tone(f, i === 4 ? 0.8 : 0.28, { type: 'triangle', gain: 0.1, delay: i * 0.09 });
      });
    }

    playDefeat() {
      [392.0, 349.23, 311.13, 261.63].forEach((f, i) => {
        this._tone(f, i === 3 ? 0.65 : 0.25, { type: 'sine', gain: 0.09, delay: i * 0.12 });
      });
    }
  }

  global.AudioFX = new AudioEngine();
})(typeof window !== 'undefined' ? window : globalThis);
