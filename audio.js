// Gritty Industrial Web Audio Synthesizer (Zero External Audio Files)
const ChamberAudio = {
  ctx: null,
  muted: false,
  init() {
    if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
  },
  tone(freq, dur, type = "sawtooth", vol = 0.08, slide = 1) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slide !== 1) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  },
  jump() { this.tone(170, 0.14, "triangle", 0.08, 1.8); },
  shove() { this.tone(140, 0.16, "sawtooth", 0.1, 0.45); },
  warn() { this.tone(620, 0.09, "square", 0.05, 0.9); },
  drop() { this.tone(110, 0.25, "sawtooth", 0.07, 0.38); },
  zap() {
    this.tone(420, 0.22, "sawtooth", 0.12, 0.22);
    this.tone(120, 0.34, "square", 0.1, 0.4);
  },
  tick(urgent = false) { this.tone(urgent ? 940 : 540, 0.06, "square", 0.06); },
  clickBlank() { this.tone(920, 0.045, "triangle", 0.08, 0.6); },
  boom() {
    this.tone(95, 0.5, "sawtooth", 0.14, 0.25);
    this.tone(58, 0.55, "square", 0.11, 0.3);
  },
  tag() { this.tone(360, 0.14, "triangle", 0.09, 1.9); },
  win() {
    [330, 440, 554, 659].forEach((f, i) => setTimeout(() => this.tone(f, 0.25, "triangle", 0.09), i * 95));
  }
};
