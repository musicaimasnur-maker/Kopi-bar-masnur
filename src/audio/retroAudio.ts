/**
 * Retro 8-bit / 16-bit Web Audio API Synthesizer for Bar Coffe Masnur
 * Zero external audio files — purely procedural oscillators & filtered noise.
 */

const MUTE_KEY = 'kopi_piksel_muted_v1';

interface GrinderNodes {
  master: GainNode;
  motorOsc: OscillatorNode;
  subOsc: OscillatorNode;
  burrGain: GainNode;
  burrFilter: BiquadFilterNode;
  noiseSrc: AudioBufferSourceNode;
  lfoOsc: OscillatorNode;
  lfoGain: GainNode;
}

interface PumpNodes {
  master: GainNode;
  humOsc: OscillatorNode;
  pulseOsc: OscillatorNode;
  pulseLfo: OscillatorNode;
  pulseLfoGain: GainNode;
  flowFilter: BiquadFilterNode;
  flowGain: GainNode;
  noiseSrc: AudioBufferSourceNode;
}

export class RetroAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private grinder: GrinderNodes | null = null;
  private pump: PumpNodes | null = null;
  private steamNodes: {
    master: GainNode;
    filter: BiquadFilterNode;
    noise: AudioBufferSourceNode;
  } | null = null;
  private muted: boolean = false;
  private previewTimers: number[] = [];

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      // Ignore storage restrictions
    }
    if (muted) {
      this.stopAllContinuous();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.unlock();
      this.playScaleBeep('tare');
    }
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const length = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Slightly quantized white noise for authentic 8-bit/16-bit texture
    let hold = 0;
    for (let i = 0; i < length; i++) {
      if (i % 3 === 0) {
        hold = Math.round((Math.random() * 2 - 1) * 15) / 15;
      }
      data[i] = hold;
    }
    this.noiseBuffer = buffer;
  }

  private ready(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx || this.ctx.state === 'closed') return null;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * 1. SUARA GRINDER (Continuous 8-bit motor buzz + crunchy burr noise)
   */
  public startGrinder(): void {
    const ctx = this.ready();
    if (!ctx || this.grinder) return;

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.22, now + 0.06);
    master.connect(ctx.destination);

    // Sawtooth motor core
    const motorOsc = ctx.createOscillator();
    motorOsc.type = 'sawtooth';
    motorOsc.frequency.setValueAtTime(112, now);
    const motorFilter = ctx.createBiquadFilter();
    motorFilter.type = 'lowpass';
    motorFilter.frequency.setValueAtTime(480, now);
    const motorGain = ctx.createGain();
    motorGain.gain.setValueAtTime(0.42, now);
    motorOsc.connect(motorFilter);
    motorFilter.connect(motorGain);
    motorGain.connect(master);

    // Square sub harmonic for retro grit
    const subOsc = ctx.createOscillator();
    subOsc.type = 'square';
    subOsc.frequency.setValueAtTime(56, now);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.22, now);
    subOsc.connect(subGain);
    subGain.connect(master);

    // Wobble LFO imitating spinning coffee burrs crunching beans
    const lfoOsc = ctx.createOscillator();
    lfoOsc.type = 'square';
    lfoOsc.frequency.setValueAtTime(19, now);
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(24, now);
    lfoOsc.connect(lfoGain);
    lfoGain.connect(motorOsc.frequency);

    // Burr crunch noise layer
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.noiseBuffer;
    noiseSrc.loop = true;
    const burrFilter = ctx.createBiquadFilter();
    burrFilter.type = 'bandpass';
    burrFilter.frequency.setValueAtTime(1250, now);
    burrFilter.Q.setValueAtTime(1.6, now);
    const burrGain = ctx.createGain();
    burrGain.gain.setValueAtTime(0.55, now);
    noiseSrc.connect(burrFilter);
    burrFilter.connect(burrGain);
    burrGain.connect(master);

    motorOsc.start(now);
    subOsc.start(now);
    lfoOsc.start(now);
    noiseSrc.start(now);

    this.grinder = {
      master,
      motorOsc,
      subOsc,
      burrGain,
      burrFilter,
      noiseSrc,
      lfoOsc,
      lfoGain,
    };
  }

  public updateGrinder(progressRatio: number): void {
    if (!this.ctx || !this.grinder) return;
    const clamped = Math.max(0, Math.min(1.5, progressRatio));
    const now = this.ctx.currentTime;
    // Slight pitch rise as hopper empties and portafilter loads
    this.grinder.motorOsc.frequency.setTargetAtTime(112 + clamped * 44, now, 0.05);
    this.grinder.subOsc.frequency.setTargetAtTime(56 + clamped * 22, now, 0.05);
    this.grinder.burrFilter.frequency.setTargetAtTime(1150 + clamped * 680, now, 0.05);
    this.grinder.lfoOsc.frequency.setTargetAtTime(18 + clamped * 9, now, 0.06);
  }

  public stopGrinder(): void {
    if (!this.ctx || !this.grinder) return;
    const g = this.grinder;
    this.grinder = null;
    const now = this.ctx.currentTime;
    try {
      // Short wind-down pitch drop like a real burr grinder stopping
      g.motorOsc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
      g.subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.14);
      g.master.gain.cancelScheduledValues(now);
      g.master.gain.setValueAtTime(Math.max(0.0001, g.master.gain.value), now);
      g.master.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      setTimeout(() => {
        try {
          g.motorOsc.stop();
          g.subOsc.stop();
          g.lfoOsc.stop();
          g.noiseSrc.stop();
          g.master.disconnect();
        } catch {
          // Already stopped
        }
      }, 200);
    } catch {
      // Ignore cleanup race
    }
  }

  /**
   * 2. BUNYI BEEP TIMBANGAN (Digital retro coffee scale piezo beeps)
   */
  public playScaleBeep(kind: 'tare' | 'tick' | 'target' | 'warn'): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (kind === 'tare') {
      // Classic crisp dual-tone digital scale tare beep
      this.tone(ctx, 'square', 1318, now, 0.055, 0.09);
      this.tone(ctx, 'square', 1760, now + 0.06, 0.075, 0.1);
      return;
    }

    if (kind === 'tick') {
      // Subtle short pip as grams step up
      this.tone(ctx, 'triangle', 980, now, 0.025, 0.045);
      return;
    }

    if (kind === 'target') {
      // Bright 3-note 8-bit target-reached chime
      this.tone(ctx, 'square', 1046.5, now, 0.06, 0.09);
      this.tone(ctx, 'square', 1318.5, now + 0.065, 0.06, 0.09);
      this.tone(ctx, 'square', 2093, now + 0.13, 0.12, 0.11);
      return;
    }

    // warn (over-dosed / over-extracted)
    this.tone(ctx, 'sawtooth', 260, now, 0.09, 0.09);
    this.tone(ctx, 'sawtooth', 195, now + 0.1, 0.12, 0.09);
  }

  /**
   * 3. SUARA ALIRAN POMPA KOPI (9-bar vibration pump hum + extraction flow hiss)
   */
  public startPump(): void {
    const ctx = this.ready();
    if (!ctx || this.pump) return;

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.24, now + 0.1);
    master.connect(ctx.destination);

    // 50Hz AC-inspired vibration pump drone
    const humOsc = ctx.createOscillator();
    humOsc.type = 'sawtooth';
    humOsc.frequency.setValueAtTime(52, now);
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.setValueAtTime(220, now);
    const humGain = ctx.createGain();
    humGain.gain.setValueAtTime(0.55, now);
    humOsc.connect(humFilter);
    humFilter.connect(humGain);
    humGain.connect(master);

    // Secondary chugging pulse for authentic espresso pump vibration
    const pulseOsc = ctx.createOscillator();
    pulseOsc.type = 'triangle';
    pulseOsc.frequency.setValueAtTime(104, now);
    const pulseGain = ctx.createGain();
    pulseGain.gain.setValueAtTime(0.28, now);
    const pulseLfo = ctx.createOscillator();
    pulseLfo.type = 'sine';
    pulseLfo.frequency.setValueAtTime(11, now);
    const pulseLfoGain = ctx.createGain();
    pulseLfoGain.gain.setValueAtTime(0.18, now);
    pulseLfo.connect(pulseLfoGain);
    pulseLfoGain.connect(pulseGain.gain);
    pulseOsc.connect(pulseGain);
    pulseGain.connect(master);

    // Soft low-passed espresso liquid trickle (no high-frequency steam hiss)
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.noiseBuffer;
    noiseSrc.loop = true;
    const flowFilter = ctx.createBiquadFilter();
    flowFilter.type = 'lowpass';
    flowFilter.frequency.setValueAtTime(240, now);
    flowFilter.Q.setValueAtTime(0.7, now);
    const flowGain = ctx.createGain();
    flowGain.gain.setValueAtTime(0.05, now);
    noiseSrc.connect(flowFilter);
    flowFilter.connect(flowGain);
    flowGain.connect(master);

    humOsc.start(now);
    pulseOsc.start(now);
    pulseLfo.start(now);
    noiseSrc.start(now);

    this.pump = {
      master,
      humOsc,
      pulseOsc,
      pulseLfo,
      pulseLfoGain,
      flowFilter,
      flowGain,
      noiseSrc,
    };
  }

  public updatePump(pressureBar: number, yieldRatio: number): void {
    if (!this.ctx || !this.pump) return;
    const now = this.ctx.currentTime;
    const pNorm = Math.max(0, Math.min(1.2, pressureBar / 9));
    // Pure vibration pump tone + gentle liquid espresso flow (no steam sound)
    this.pump.humOsc.frequency.setTargetAtTime(50 + pNorm * 22, now, 0.08);
    this.pump.pulseOsc.frequency.setTargetAtTime(100 + pNorm * 40, now, 0.08);
    this.pump.pulseLfo.frequency.setTargetAtTime(14 - pNorm * 4.5, now, 0.08);
    const flowLevel = 0.04 + Math.min(1, yieldRatio * 1.2) * 0.16;
    this.pump.flowGain.gain.setTargetAtTime(flowLevel, now, 0.08);
    this.pump.flowFilter.frequency.setTargetAtTime(210 + pNorm * 140 + yieldRatio * 60, now, 0.08);
  }

  public stopPump(): void {
    if (!this.ctx || !this.pump) return;
    const p = this.pump;
    this.pump = null;
    const now = this.ctx.currentTime;
    try {
      // Clean mechanical pump cut-off without steam release hiss
      p.humOsc.frequency.exponentialRampToValueAtTime(32, now + 0.09);
      p.master.gain.cancelScheduledValues(now);
      p.master.gain.setValueAtTime(Math.max(0.0001, p.master.gain.value), now);
      p.master.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      setTimeout(() => {
        try {
          p.humOsc.stop();
          p.pulseOsc.stop();
          p.pulseLfo.stop();
          p.noiseSrc.stop();
          p.master.disconnect();
        } catch {
          // Already stopped
        }
      }, 150);
    } catch {
      // Ignore cleanup race
    }
  }

  public playTamp(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Firm weighted thud
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(170, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.12);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);

    // Metallic portafilter lock clink right after tamp
    this.tone(ctx, 'square', 620, now + 0.11, 0.04, 0.06);
    this.tone(ctx, 'square', 880, now + 0.15, 0.045, 0.06);
  }

  /**
   * Realistic retro synthesized ceramic cup placed on wooden bar table ("tuk-kling!")
   */
  public playCupPlace(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Warm hollow wooden counter knock
    const wood = ctx.createOscillator();
    wood.type = 'triangle';
    wood.frequency.setValueAtTime(195, now);
    wood.frequency.exponentialRampToValueAtTime(72, now + 0.075);
    const woodGain = ctx.createGain();
    woodGain.gain.setValueAtTime(0.0001, now);
    woodGain.gain.linearRampToValueAtTime(0.28, now + 0.005);
    woodGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    wood.connect(woodGain);
    woodGain.connect(ctx.destination);
    wood.start(now);
    wood.stop(now + 0.1);

    // Subtle secondary settle tap on wood
    this.tone(ctx, 'triangle', 142, now + 0.045, 0.045, 0.1);

    // Delicate porcelain ceramic ring
    this.tone(ctx, 'sine', 1290, now, 0.14, 0.075);
    this.tone(ctx, 'triangle', 2580, now, 0.08, 0.032);
  }

  public playPortafilterLock(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, 'square', 510, now, 0.045, 0.07);
    this.tone(ctx, 'triangle', 180, now + 0.015, 0.065, 0.11);
    this.tone(ctx, 'square', 780, now + 0.055, 0.04, 0.06);
  }

  /**
   * Brief pressurized hot-water grouphead purge flush ("shhhh-blup").
   */
  public playPurge(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(900, now + 0.65);
    filter.Q.value = 1.1;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.05);
    gain.gain.setValueAtTime(0.16, now + 0.52);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.76);
    // Low solenoid pump hum pulse during purge
    this.tone(ctx, 'sawtooth', 92, now, 0.55, 0.032);
  }

  /**
   * Double rubber-bar knock box thump ("TOK-TOK!") when ejecting the spent espresso puck.
   */
  public playKnockBox(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    const knock = (t: number, f0: number, peak: number) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(46, t + 0.085);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.12);
      // Slight steel basket ring
      this.tone(ctx, 'square', 520, t, 0.025, 0.035);
    };

    knock(now, 155, 0.34);
    knock(now + 0.16, 138, 0.25);
  }

  /**
   * Continuous milk steam wand synth (strictly for milk frothing — NEVER espresso brewing).
   */
  public startSteam(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer || this.steamNodes) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2500, now);
    filter.Q.value = 0.85;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(0.16, now + 0.12);

    noise.connect(filter);
    filter.connect(master);
    master.connect(ctx.destination);
    noise.start(now);

    this.steamNodes = { master, filter, noise };
  }

  public updateSteam(tempC: number, mode: 'AERATE' | 'VORTEX'): void {
    if (!this.steamNodes || !this.ctx) return;
    const now = this.ctx.currentTime;
    const heatNorm = Math.max(0, Math.min(1, (tempC - 8) / 68));
    // Aerating = crisp airy paper-tearing hiss; Vortex = deeper swirling warm milk roar
    const targetFreq =
      mode === 'AERATE' ? 2750 - heatNorm * 550 : 880 + heatNorm * 420;
    const targetQ = mode === 'AERATE' ? 0.75 : 1.5;
    const targetGain = mode === 'AERATE' ? 0.165 : 0.135;

    this.steamNodes.filter.frequency.setTargetAtTime(targetFreq, now, 0.08);
    this.steamNodes.filter.Q.setTargetAtTime(targetQ, now, 0.08);
    this.steamNodes.master.gain.setTargetAtTime(targetGain, now, 0.08);
  }

  public stopSteam(): void {
    if (!this.steamNodes || !this.ctx) return;
    const nodes = this.steamNodes;
    this.steamNodes = null;
    const now = this.ctx.currentTime;
    nodes.master.gain.cancelScheduledValues(now);
    nodes.master.gain.setTargetAtTime(0.0001, now, 0.04);
    window.setTimeout(() => {
      try {
        nodes.noise.stop();
        nodes.noise.disconnect();
        nodes.filter.disconnect();
        nodes.master.disconnect();
      } catch {
        // Ignore stopped nodes
      }
    }, 180);
  }

  public playButton(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, 'square', 660, now, 0.035, 0.06);
  }

  /**
   * Subtle mechanical detent click when adjusting the grinder dial (finer = tighter/higher pitch).
   */
  public playDialClick(grindSize: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const norm = Math.max(0, Math.min(1, (grindSize - 1) / 9));
    const freq = 520 - norm * 210;
    this.tone(ctx, 'triangle', freq, now, 0.028, 0.09);
    this.tone(ctx, 'square', freq * 2.1, now, 0.012, 0.025);
  }

  public playOrderBell(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Classic retro cafe service bell
    this.tone(ctx, 'triangle', 1568, now, 0.18, 0.12);
    this.tone(ctx, 'sine', 3136, now, 0.14, 0.06);
  }

  public playServe(grade: 'SEMPURNA' | 'BAGUS' | 'KURANG' | 'GAGAL'): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (grade === 'SEMPURNA') {
      // Joyful 16-bit arpeggio fanfare
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        this.tone(ctx, 'square', n, now + idx * 0.065, 0.12, 0.1);
      });
    } else if (grade === 'BAGUS') {
      this.tone(ctx, 'square', 523.25, now, 0.08, 0.09);
      this.tone(ctx, 'square', 659.25, now + 0.08, 0.12, 0.09);
    } else if (grade === 'KURANG') {
      this.tone(ctx, 'triangle', 392, now, 0.09, 0.09);
      this.tone(ctx, 'triangle', 330, now + 0.09, 0.14, 0.09);
    } else {
      this.playFail();
    }
  }

  public playFail(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, 'sawtooth', 220, now, 0.14, 0.11);
    this.tone(ctx, 'sawtooth', 155, now + 0.13, 0.22, 0.11);
  }

  public playLevelUp(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const melody = [523.25, 659.25, 783.99, 659.25, 1046.5];
    const times = [0, 0.08, 0.16, 0.24, 0.34];
    melody.forEach((freq, i) => {
      this.tone(ctx, 'square', freq, now + times[i], i === 4 ? 0.26 : 0.09, 0.1);
    });
  }

  public playGameOver(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [392, 349.23, 311.13, 261.63];
    notes.forEach((n, idx) => {
      this.tone(ctx, 'square', n, now + idx * 0.15, 0.18, 0.1);
    });
  }

  /**
   * Short previews so players can audition each signature retro sound effect.
   */
  public previewSound(kind: 'grinder' | 'scale' | 'pump' | 'steam' | 'knock' | 'purge'): void {
    this.clearPreviews();
    this.unlock();
    if (this.muted) {
      this.setMuted(false);
    }
    if (kind === 'grinder') {
      this.startGrinder();
      this.updateGrinder(0.6);
      this.previewTimers.push(
        window.setTimeout(() => this.updateGrinder(1.0), 420),
        window.setTimeout(() => this.stopGrinder(), 900)
      );
    } else if (kind === 'scale') {
      this.playScaleBeep('tare');
      this.previewTimers.push(
        window.setTimeout(() => this.playScaleBeep('target'), 340)
      );
    } else if (kind === 'steam') {
      this.startSteam();
      this.updateSteam(22, 'AERATE');
      this.previewTimers.push(
        window.setTimeout(() => this.updateSteam(56, 'VORTEX'), 450),
        window.setTimeout(() => this.stopSteam(), 1050)
      );
    } else if (kind === 'knock') {
      this.playKnockBox();
    } else if (kind === 'purge') {
      this.playPurge();
    } else {
      this.startPump();
      this.updatePump(6.5, 0.35);
      this.previewTimers.push(
        window.setTimeout(() => this.updatePump(9.0, 0.78), 380),
        window.setTimeout(() => this.stopPump(), 1050)
      );
    }
  }

  private clearPreviews(): void {
    this.previewTimers.forEach((id) => window.clearTimeout(id));
    this.previewTimers = [];
    this.stopGrinder();
    this.stopPump();
    this.stopSteam();
  }

  public stopAllContinuous(): void {
    this.previewTimers.forEach((id) => window.clearTimeout(id));
    this.previewTimers = [];
    this.stopGrinder();
    this.stopPump();
    this.stopSteam();
  }

  public dispose(): void {
    this.stopAllContinuous();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  private tone(
    ctx: AudioContext,
    type: OscillatorType,
    freq: number,
    start: number,
    duration: number,
    peakGain: number
  ): void {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peakGain, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }
}
