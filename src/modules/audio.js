// 轻量 Web Audio 合成器：默认关闭，开启后提供交互音效反馈
class SoundLab {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.master = null;
    this.lastHover = 0;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.14;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  toggle() {
    if (!this.enabled) {
      if (!this.ensure()) return false;
      this.enabled = true;
      this.chime([523.25, 659.25, 783.99]);
    } else {
      this.enabled = false;
    }
    return this.enabled;
  }

  tone(freq = 440, duration = 0.12, type = 'sine', gain = 0.5, slideTo = null) {
    if (!this.enabled || !this.ensure()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  hover() {
    const now = performance.now();
    if (now - this.lastHover < 70) return;
    this.lastHover = now;
    this.tone(880 + Math.random() * 160, 0.045, 'sine', 0.16);
  }

  click() {
    this.tone(520, 0.09, 'triangle', 0.35, 880);
  }

  pulse() {
    this.tone(160, 0.65, 'sawtooth', 0.4, 38);
    this.tone(420, 0.5, 'sine', 0.5, 90);
  }

  chime(notes) {
    notes.forEach((n, i) => setTimeout(() => this.tone(n, 0.35, 'sine', 0.35), i * 75));
  }
}

export const sound = new SoundLab();
