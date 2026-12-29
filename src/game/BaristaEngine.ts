import { RetroAudioEngine } from '../audio/retroAudio';
import { getBeanProfile } from './beans';
import { pickCustomerName, pickOrderForLevel, RECIPES } from './recipes';
import type {
  AccuracyGrade,
  BeanId,
  BrewStep,
  CupEvaluation,
  GameMode,
  HudSnapshot,
  OrderRecipe,
  PlayMode,
  SteamMode,
  TasteDiagnosis,
  TasteLabel,
} from './types';

const BEST_SCORE_KEY = 'kopi_piksel_best_score_v1';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  kind: 'steam' | 'ground' | 'sparkle' | 'drop' | 'dust';
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface HitBox {
  id: 'GRIND' | 'TAMP' | 'PURGE' | 'TARE' | 'EXTRACT' | 'STEAM' | 'KNOCK' | 'SERVE';
  x: number;
  y: number;
  w: number;
  h: number;
}

export class BaristaEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private audio: RetroAudioEngine;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private hudEmitTimer = 0;
  private width = 960;
  private height = 540;
  private dpr = 1;
  private time = 0;

  // Game state
  private mode: GameMode = 'TITLE_MENU';
  private playMode: PlayMode = 'SHIFT';
  private step: BrewStep = 'GRIND';
  private score = 0;
  private bestScore = 0;
  private combo = 0;
  private maxCombo = 0;
  private lives = 3;
  private readonly maxLives = 3;
  private level = 1;
  private cupsServed = 0;
  private cupsPerfect = 0;
  private levelGoal = 3;
  private levelProgress = 0;
  private orderIndex = 0;
  private recipe: OrderRecipe = pickOrderForLevel(1, 0);
  private customerName = pickCustomerName(0);
  private customerMood: 'happy' | 'neutral' | 'impatient' = 'happy';
  private customerEnterProgress = 1;

  // Interactive station states
  private doseGrams = 0;
  private yieldGrams = 0;
  private isTared = false;
  private isGrinding = false;
  private isPumping = false;
  private tampDone = false;
  private portafilterLocked = false;
  private tampAnim = 0; // 0..1 downward press animation
  private tampFlash = 0;
  private scaleFlash = 0;
  private serveAnim = 0;
  private pressureBar = 0;
  private shotElapsedReal = 0;
  private patienceLeft = 40;
  private beanHopperLevel = 1;
  private beanId: BeanId = 'blend-ra';
  private grindSize = 5.0; // 1.0 (Paling Halus) .. 10.0 (Paling Kasar)
  private extractZoom = 0; // 0 (full bar) .. 1 (close-up extraction view)
  private extractZoomEnabled = true;
  // User-controlled 2-finger pinch-to-zoom & pan camera state
  private userZoom = 1.0;
  private userPanX = 0;
  private userPanY = 0;
  private activePointers: Map<number, { x: number; y: number }> = new Map();
  private isPinching = false;
  private pinchStartDist = 0;
  private pinchStartZoom = 1.0;
  private pinchStartMidX = 0;
  private pinchStartMidY = 0;
  private pinchStartPanX = 0;
  private pinchStartPanY = 0;
  private lastBgTapTime = 0;
  private lastViewAdjusted = false;
  private prevShotNote: string | null = null;
  private showDiagnosis = false;
  private diagnosisRevealTimer = 0;

  // Purging, Milk Steaming & Knock Box states
  private isPurging = false;
  private purgeTimer = 0;
  private purgeDone = false;
  private isSteaming = false;
  private steamMode: SteamMode = 'AERATE';
  private milkTempC = 8.0;
  private milkFoamPct = 0;
  private milkTempBeeped = false;
  private milkWarnBeeped = false;
  private knockDone = false;
  private knockAnim = 0;

  // Moving portafilter & cup-on-table animations
  private portaStation: 'GRIND' | 'TAMP' | 'MACHINE' | 'KNOCK' = 'GRIND';
  private portaFromStation: 'GRIND' | 'TAMP' | 'MACHINE' | 'KNOCK' = 'GRIND';
  private portaMoveT = 1;
  private portaToMachineDelay = 0;
  private cupOnTable = false;
  private cupPlaceT = 0;
  private cupPlaceSoundPlayed = false;

  // Audio threshold flags (edge-triggered beeps)
  private doseTargetBeeped = false;
  private doseWarnBeeped = false;
  private doseLastTickGram = 0;
  private yieldTargetBeeped = false;
  private yieldWarnBeeped = false;
  private yieldLastTickGram = 0;
  private patienceWarnBeeped = false;

  // Juice / feel
  private hitstopTimer = 0;
  private shakeMag = 0;
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];
  private hitBoxes: HitBox[] = [];
  private steamTimer = 0;

  // Feedback state
  private lastEval: CupEvaluation | null = null;
  private toastText = '';
  private toastKind: 'good' | 'perfect' | 'warn' | 'bad' = 'good';
  private toastTimer = 0;
  private nextOrderDelay = 0;

  // Hold input guards
  private grindHeld = false;
  private pumpHeld = false;

  // Real cafe bar backdrop (espresso machine is rendered procedurally straight-on for razor-sharp zoom)
  private backdropImg: HTMLImageElement | null = null;
  private backdropLoaded = false;
  private ambientMotes: Array<{ x: number; y: number; r: number; sp: number; ph: number }> = [];

  constructor(
    canvas: HTMLCanvasElement,
    audio: RetroAudioEngine,
    onHudUpdate: (snapshot: HudSnapshot) => void
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Tidak dapat membuat konteks Canvas 2D.');
    }
    this.ctx = ctx;
    this.audio = audio;
    this.onHudUpdate = onHudUpdate;

    try {
      const saved = Number(localStorage.getItem(BEST_SCORE_KEY) || '0');
      if (Number.isFinite(saved) && saved > 0) {
        this.bestScore = Math.floor(saved);
      }
    } catch {
      this.bestScore = 0;
    }

    this.backdropImg = new Image();
    this.backdropImg.onload = () => {
      this.backdropLoaded = true;
    };
    this.backdropImg.src = '/src/assets/images/cafe_bar_masnur_backdrop_1798522754578.jpg';

    for (let i = 0; i < 22; i++) {
      this.ambientMotes.push({
        x: Math.random(),
        y: Math.random() * 0.72,
        r: 1 + Math.random() * 1.8,
        sp: 0.008 + Math.random() * 0.014,
        ph: Math.random() * Math.PI * 2,
      });
    }

    this.resize();
    this.emitHud();
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stopAllHolds();
    this.audio.stopAllContinuous();
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    this.width = Math.max(320, w);
    this.height = Math.max(300, h);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  public getMode(): GameMode {
    return this.mode;
  }

  public startNewGame(playMode: PlayMode = 'SHIFT'): void {
    this.audio.unlock();
    this.audio.playOrderBell();
    this.stopAllHolds();

    this.playMode = playMode;
    this.mode = 'PLAYING';
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.lives = this.maxLives;
    this.level = 1;
    this.cupsServed = 0;
    this.cupsPerfect = 0;
    this.levelGoal = 3;
    this.levelProgress = 0;
    this.orderIndex = 0;
    this.lastEval = null;
    this.showDiagnosis = false;
    this.diagnosisRevealTimer = 0;
    this.prevShotNote = null;
    this.particles = [];
    this.floatingTexts = [];
    this.loadOrder(false);
    this.emitHud();
  }

  public startPracticeGame(recipeId?: string): void {
    this.audio.unlock();
    this.audio.playOrderBell();
    this.stopAllHolds();

    this.playMode = 'PRACTICE';
    this.mode = 'PLAYING';
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.lives = this.maxLives;
    this.level = 1;
    this.cupsServed = 0;
    this.cupsPerfect = 0;
    this.levelGoal = 99;
    this.levelProgress = 0;
    this.orderIndex = 0;
    this.lastEval = null;
    this.showDiagnosis = false;
    this.diagnosisRevealTimer = 0;
    this.prevShotNote = null;
    this.particles = [];
    this.floatingTexts = [];

    const chosen = RECIPES.find((r) => r.id === recipeId) ?? RECIPES[1];
    this.loadSpecificRecipe(chosen, true);
    this.emitHud();
  }

  public selectPracticeRecipe(recipeId: string): void {
    if (this.playMode !== 'PRACTICE' || this.mode !== 'PLAYING') return;
    const chosen = RECIPES.find((r) => r.id === recipeId);
    if (!chosen) return;
    this.audio.unlock();
    this.audio.playButton();
    this.stopAllHolds();
    this.prevShotNote = null;
    this.showDiagnosis = false;
    this.diagnosisRevealTimer = 0;
    this.loadSpecificRecipe(chosen, true);
    this.emitHud();
  }

  public retryPracticeRecipe(): void {
    if (this.playMode !== 'PRACTICE') return;
    this.audio.unlock();
    this.audio.playButton();
    this.stopAllHolds();
    if (this.lastEval) {
      const d = this.lastEval.diagnosis;
      this.prevShotNote = `Sebelumnya: Giling ${d.grindActual.toFixed(1)} · ${d.shotSecondsActual} dtk · ${d.tasteLabel}`;
    }
    this.showDiagnosis = false;
    this.diagnosisRevealTimer = 0;
    this.loadSpecificRecipe(this.recipe, false);
    this.showToast('Sesuaikan gilingan lalu seduh ulang untuk dial-in.', 'good');
    this.emitHud();
  }

  public nextPracticeRecipe(): void {
    if (this.playMode !== 'PRACTICE') return;
    this.audio.unlock();
    this.audio.playOrderBell();
    this.stopAllHolds();
    this.prevShotNote = null;
    this.showDiagnosis = false;
    this.diagnosisRevealTimer = 0;
    const idx = RECIPES.findIndex((r) => r.id === this.recipe.id);
    const next = RECIPES[(idx + 1) % RECIPES.length];
    this.loadSpecificRecipe(next, true);
    this.emitHud();
  }

  public adjustGrindSize(delta: number): void {
    this.setGrindSize(this.grindSize + delta);
  }

  public setGrindSize(value: number): void {
    if (this.mode !== 'PLAYING' || this.showDiagnosis) return;
    if (this.isGrinding || this.isPumping) return;
    const clamped = Math.max(1.0, Math.min(10.0, Math.round(value * 2) / 2));
    if (clamped === this.grindSize) return;
    this.audio.unlock();
    this.grindSize = clamped;
    this.audio.playDialClick(clamped);
    this.emitHud();
  }

  public setBeanId(id: BeanId): void {
    if (this.mode !== 'PLAYING' || this.showDiagnosis) return;
    if (this.isGrinding || this.isPumping || this.isSteaming) return;
    if (id === this.beanId) return;
    this.audio.unlock();
    this.beanId = id;
    const bean = getBeanProfile(id);
    this.audio.playButton();
    if (this.doseGrams > 0 && this.yieldGrams === 0) {
      this.showToast(`Biji diubah ke ${bean.shortName} (${bean.roastLabel}) untuk seduhan berikutnya.`, 'warn');
    } else {
      this.showToast(`${bean.name} · ${bean.roastLabel} — ${bean.shortDesc}`, 'good');
    }
    this.emitHud();
  }

  public toggleExtractZoom(): void {
    this.audio.unlock();
    this.extractZoomEnabled = !this.extractZoomEnabled;
    this.audio.playButton();
    this.showToast(
      this.extractZoomEnabled ? 'Zoom ekstraksi aktif (tampilan dekat crema).' : 'Tampilan lebar bar aktif.',
      'good'
    );
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.mode !== 'PLAYING') return;
    this.stopAllHolds();
    this.mode = 'PAUSED';
    this.audio.playButton();
    this.emitHud();
  }

  public resumeGame(): void {
    if (this.mode !== 'PAUSED') return;
    this.audio.unlock();
    this.audio.playButton();
    this.mode = 'PLAYING';
    this.emitHud();
  }

  public continueNextLevel(): void {
    if (this.mode !== 'ROUND_SUMMARY') return;
    this.audio.unlock();
    this.audio.playOrderBell();
    this.level += 1;
    this.levelProgress = 0;
    this.levelGoal = Math.min(6, 2 + this.level);
    this.mode = 'PLAYING';
    this.loadOrder(false);
    this.emitHud();
  }

  public returnToTitle(): void {
    this.stopAllHolds();
    this.audio.playButton();
    this.mode = 'TITLE_MENU';
    this.particles = [];
    this.floatingTexts = [];
    this.emitHud();
  }

  public stopAllHolds(): void {
    this.grindHeld = false;
    this.pumpHeld = false;
    if (this.isGrinding) {
      this.isGrinding = false;
      this.audio.stopGrinder();
    }
    if (this.isPumping) {
      this.isPumping = false;
      this.audio.stopPump();
    }
    if (this.isSteaming) {
      this.isSteaming = false;
      this.audio.stopSteam();
    }
  }

  private loadSpecificRecipe(recipe: OrderRecipe, offsetGrind: boolean): void {
    this.orderIndex += 1;
    this.recipe = { ...recipe };
    this.customerName = 'Siswa Barista';
    this.customerMood = 'happy';
    this.customerEnterProgress = 0;

    if (offsetGrind) {
      // Offset starting grind slightly so trainee learns to dial in by taste & time
      const shift = Math.random() > 0.5 ? 2.0 : -1.5;
      this.grindSize = Math.max(1.0, Math.min(10.0, Math.round((recipe.idealGrindSize + shift) * 2) / 2));
    }

    this.resetBrewStationState();
  }

  private loadOrder(playBell = true): void {
    this.orderIndex += 1;
    this.recipe = pickOrderForLevel(this.level, this.orderIndex);
    this.customerName = pickCustomerName(this.orderIndex + Math.floor(Math.random() * 5));
    this.customerMood = 'happy';
    this.customerEnterProgress = 0;

    // Gentle dial-in offset on Shift mode too (wider on higher levels)
    const maxOffset = this.level >= 2 ? 2.0 : 1.0;
    const rawOffset = Math.random() > 0.5 ? maxOffset : -maxOffset;
    this.grindSize = Math.max(1.0, Math.min(10.0, Math.round((this.recipe.idealGrindSize + rawOffset) * 2) / 2));

    this.resetBrewStationState();

    if (playBell) {
      this.audio.playOrderBell();
    }
  }

  private resetBrewStationState(): void {
    this.step = 'GRIND';
    this.doseGrams = 0;
    this.yieldGrams = 0;
    this.isTared = false;
    this.isGrinding = false;
    this.isPumping = false;
    this.tampDone = false;
    this.portafilterLocked = false;
    this.tampAnim = 0;
    this.serveAnim = 0;
    this.pressureBar = 0;
    this.shotElapsedReal = 0;
    this.patienceLeft = this.recipe.patienceMax;
    this.beanHopperLevel = Math.max(0.35, 1 - (this.levelProgress / Math.max(1, this.levelGoal)) * 0.45);
    this.nextOrderDelay = 0;
    this.showDiagnosis = false;
    this.diagnosisRevealTimer = 0;

    this.isPurging = false;
    this.purgeTimer = 0;
    this.purgeDone = false;
    this.isSteaming = false;
    this.steamMode = 'AERATE';
    this.milkTempC = 8.0;
    this.milkFoamPct = 0;
    this.milkTempBeeped = false;
    this.milkWarnBeeped = false;
    this.knockDone = false;
    this.knockAnim = 0;

    this.portaFromStation = this.portaStation;
    this.portaStation = 'GRIND';
    this.portaMoveT = this.portaFromStation === 'GRIND' ? 1 : 0;
    this.portaToMachineDelay = 0;
    this.cupOnTable = false;
    this.cupPlaceT = 0;
    this.cupPlaceSoundPlayed = false;
    this.extractZoom = 0;

    this.doseTargetBeeped = false;
    this.doseWarnBeeped = false;
    this.doseLastTickGram = 0;
    this.yieldTargetBeeped = false;
    this.yieldWarnBeeped = false;
    this.yieldLastTickGram = 0;
    this.patienceWarnBeeped = false;
  }

  // --- Player Actions ---
  public resetGrind(): void {
    if (this.mode !== 'PLAYING' || this.nextOrderDelay > 0 || this.showDiagnosis) return;
    if (this.step === 'KNOCK' || this.step === 'STEAM' || this.step === 'SERVE') return;
    if (this.yieldGrams > 0 || (this.doseGrams <= 0 && this.step === 'GRIND')) return;
    this.audio.unlock();
    this.stopAllHolds();
    this.audio.playButton();

    this.step = 'GRIND';
    this.doseGrams = 0;
    this.yieldGrams = 0;
    this.isTared = false;
    this.tampDone = false;
    this.isPurging = false;
    this.purgeTimer = 0;
    this.purgeDone = false;
    this.knockDone = false;
    this.portafilterLocked = false;
    this.tampAnim = 0;
    this.pressureBar = 0;
    this.shotElapsedReal = 0;
    this.portaFromStation = this.portaStation;
    this.portaStation = 'GRIND';
    this.portaMoveT = this.portaFromStation === 'GRIND' ? 1 : 0;
    this.portaToMachineDelay = 0;
    this.cupOnTable = false;
    this.cupPlaceT = 0;
    this.cupPlaceSoundPlayed = false;
    this.doseTargetBeeped = false;
    this.doseWarnBeeped = false;
    this.doseLastTickGram = 0;
    this.yieldTargetBeeped = false;
    this.yieldWarnBeeped = false;
    this.yieldLastTickGram = 0;

    const L = this.getLayout();
    for (let i = 0; i < 12; i++) {
      this.particles.push({
        x: L.grinderX + (Math.random() - 0.5) * 28 * L.scale,
        y: L.grinderY + 70 * L.scale,
        vx: (Math.random() - 0.5) * 95,
        vy: -25 - Math.random() * 65,
        size: 2.5 + Math.random() * 2,
        color: '#4a2614',
        alpha: 1,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.2,
        kind: 'dust',
      });
    }
    this.floatingTexts.push({
      x: L.grinderX,
      y: L.grinderY - 30 * L.scale,
      text: 'RESET DOSIS',
      color: '#fbbf24',
      life: 0,
      maxLife: 0.7,
    });
    this.showToast('Bubuk kopi dikosongkan. Silakan ulangi giling.', 'warn');
    this.emitHud();
  }

  public beginGrind(): void {
    if (this.mode !== 'PLAYING' || this.nextOrderDelay > 0 || this.showDiagnosis) return;
    if (this.step !== 'GRIND') return;
    this.audio.unlock();
    if (!this.grindHeld) {
      this.grindHeld = true;
      this.isGrinding = true;
      this.audio.startGrinder();
      this.emitHud();
    }
  }

  public endGrind(): void {
    if (!this.grindHeld) return;
    this.grindHeld = false;
    if (this.isGrinding) {
      this.isGrinding = false;
      this.audio.stopGrinder();
      if (this.step === 'GRIND' && this.doseGrams >= 4.0) {
        this.step = 'TAMP';
        this.movePortaTo('TAMP');
        this.showToast(`Dosis ${this.doseGrams.toFixed(1)} g siap di-tamp`, 'good');
      }
      this.emitHud();
    }
  }

  private movePortaTo(target: 'GRIND' | 'TAMP' | 'MACHINE' | 'KNOCK'): void {
    if (this.portaStation === target) return;
    this.portaFromStation = this.portaStation;
    this.portaStation = target;
    this.portaMoveT = 0;
  }

  public doTamp(): void {
    if (this.mode !== 'PLAYING' || this.nextOrderDelay > 0 || this.showDiagnosis) return;
    if (this.step === 'GRIND' && this.doseGrams >= 4.0) {
      this.endGrind();
    }
    if (this.step !== 'TAMP') return;
    this.audio.unlock();
    this.audio.playTamp();
    this.tampDone = true;
    this.portafilterLocked = false;
    this.tampAnim = 1;
    this.tampFlash = 1;
    this.hitstopTimer = 0.045;
    this.shakeMag = 6.5;
    this.step = 'PURGE';

    const layout = this.getLayout();
    for (let i = 0; i < 16; i++) {
      this.particles.push({
        x: layout.tamperX + (Math.random() - 0.5) * 34,
        y: layout.counterY - 12,
        vx: (Math.random() - 0.5) * 110,
        vy: -30 - Math.random() * 85,
        size: 2.5 + Math.random() * 2.5,
        color: '#5c3824',
        alpha: 1,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.2,
        kind: 'dust',
      });
    }
    this.floatingTexts.push({
      x: layout.tamperX,
      y: layout.counterY - 62,
      text: 'TAMP MANTAP!',
      color: '#f59e0b',
      life: 0,
      maxLife: 0.75,
    });
    this.showToast('Puck rata! Klik Purge untuk membilas group head.', 'good');
    this.emitHud();
  }

  public doPurge(): void {
    if (this.mode !== 'PLAYING' || this.nextOrderDelay > 0 || this.showDiagnosis) return;
    if (this.step !== 'PURGE' || this.isPurging) return;
    this.audio.unlock();
    this.audio.playPurge();
    this.isPurging = true;
    this.purgeTimer = 0.72;
    this.showToast('Purging group head — menstabilkan suhu & bilas sisa kopi.', 'good');
    this.emitHud();
  }

  public toggleSteam(): void {
    if (this.mode !== 'PLAYING' || this.nextOrderDelay > 0 || this.showDiagnosis) return;
    if (this.step !== 'STEAM') return;
    this.audio.unlock();
    if (!this.isSteaming) {
      this.isSteaming = true;
      this.audio.startSteam();
      this.audio.updateSteam(this.milkTempC, this.steamMode);
      this.showToast(
        this.steamMode === 'AERATE'
          ? 'Fase Aerasi — bentuk microfoam hingga ~38°C, lalu pindah ke Vortex.'
          : `Fase Vortex — panaskan hingga ${this.recipe.targetMilkTempC}°C.`,
        'good'
      );
      this.emitHud();
    } else {
      this.stopSteamAndProceed();
    }
  }

  public toggleSteamMode(): void {
    if (this.mode !== 'PLAYING' || this.showDiagnosis) return;
    this.audio.unlock();
    this.steamMode = this.steamMode === 'AERATE' ? 'VORTEX' : 'AERATE';
    this.audio.playButton();
    if (this.isSteaming) {
      this.audio.updateSteam(this.milkTempC, this.steamMode);
    }
    this.showToast(
      this.steamMode === 'AERATE'
        ? 'Posisi wand: Aerasi (tambah microfoam)'
        : 'Posisi wand: Vortex (haluskan & panaskan susu)',
      'good'
    );
    this.emitHud();
  }

  private stopSteamAndProceed(): void {
    if (this.isSteaming) {
      this.isSteaming = false;
      this.audio.stopSteam();
    }
    if (this.milkTempC >= 38) {
      this.step = 'SERVE';
      this.evaluateAndServe();
    } else {
      this.showToast('Susu masih dingin (<38°C). Klik Steam lagi untuk lanjut memanaskan.', 'warn');
    }
    this.emitHud();
  }

  public doKnockBox(): void {
    if (this.mode !== 'PLAYING' || this.nextOrderDelay > 0 || this.showDiagnosis) return;
    if (this.step !== 'KNOCK' || this.knockDone) return;
    this.audio.unlock();
    this.audio.playKnockBox();
    this.knockDone = true;
    this.knockAnim = 1;
    this.shakeMag = Math.max(this.shakeMag, 7.5);
    this.portafilterLocked = false;

    const L = this.getLayout();
    for (let i = 0; i < 18; i++) {
      this.particles.push({
        x: L.knockX + (Math.random() - 0.5) * 26 * L.scale,
        y: L.counterY - 34 * L.scale,
        vx: (Math.random() - 0.5) * 115,
        vy: -55 - Math.random() * 80,
        size: 3 + Math.random() * 3.5,
        color: Math.random() > 0.35 ? '#3a1d10' : '#522916',
        alpha: 1,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.25,
        kind: 'ground',
      });
    }
    this.floatingTexts.push({
      x: L.knockX,
      y: L.counterY - 76 * L.scale,
      text: 'BERSIH!',
      color: '#6ee7b7',
      life: 0,
      maxLife: 0.75,
    });
    this.showToast('Ampas kopi dibuang ke knock box. Portafilter siap dipakai!', 'good');

    if (this.playMode === 'PRACTICE') {
      this.diagnosisRevealTimer = 0.55;
    } else if (this.lives <= 0) {
      this.nextOrderDelay = 0.85;
    } else if (this.levelProgress >= this.levelGoal) {
      this.nextOrderDelay = 0.85;
    } else {
      this.nextOrderDelay = 0.85;
    }
    this.emitHud();
  }

  public doTare(): void {
    if (this.mode !== 'PLAYING' || this.nextOrderDelay > 0 || this.showDiagnosis) return;
    if (this.step !== 'TARE') return;
    this.audio.unlock();
    this.audio.playScaleBeep('tare');
    this.isTared = true;
    this.scaleFlash = 1;
    this.step = 'EXTRACT';

    const layout = this.getLayout();
    this.floatingTexts.push({
      x: layout.groupX,
      y: layout.counterY - 34,
      text: 'TARA 0.0 g',
      color: '#6ee7b7',
      life: 0,
      maxLife: 0.85,
    });
    this.showToast('Timbangan nol! Klik tombol Pompa untuk mulai.', 'good');
    this.emitHud();
  }

  public togglePump(): void {
    if (this.mode !== 'PLAYING' || this.nextOrderDelay > 0 || this.showDiagnosis) return;
    if (this.step !== 'EXTRACT') return;
    if (this.isPumping) {
      this.stopPumpAndServe();
    } else {
      this.beginPump();
    }
  }

  public beginPump(): void {
    if (this.mode !== 'PLAYING' || this.nextOrderDelay > 0 || this.showDiagnosis) return;
    if (this.step !== 'EXTRACT') return;
    this.audio.unlock();
    if (!this.isPumping) {
      this.pumpHeld = false;
      this.isPumping = true;
      this.audio.startPump();
      this.showToast('Pompa aktif — pantau detik, bar & gram lalu klik Stop.', 'good');
      this.emitHud();
    }
  }

  public stopPumpAndServe(): void {
    this.pumpHeld = false;
    if (this.isPumping) {
      this.isPumping = false;
      this.audio.stopPump();
      if (this.step === 'EXTRACT' && (this.yieldGrams >= 3.0 || this.shotElapsedReal >= 4.0)) {
        if (this.recipe.requiresMilk) {
          this.step = 'STEAM';
          this.milkTempC = 8.0;
          this.milkFoamPct = 0;
          this.steamMode = 'AERATE';
          this.milkTempBeeped = false;
          this.milkWarnBeeped = false;
          this.showToast(
            `Espresso siap! Lanjut steam susu untuk ${this.recipe.name} (${this.recipe.targetMilkTempC}°C).`,
            'good'
          );
        } else {
          this.step = 'SERVE';
          this.evaluateAndServe();
        }
      } else {
        this.showToast('Pompa dihentikan. Klik 5. Pompa untuk lanjutkan ekstraksi.', 'warn');
      }
      this.emitHud();
    }
  }

  public endPump(): void {
    // Pump now operates as a realistic espresso toggle switch; keep method for safe compatibility
    if (!this.pumpHeld) return;
    this.stopPumpAndServe();
  }

  public doServeNow(): void {
    if (this.mode !== 'PLAYING' || this.nextOrderDelay > 0) return;
    if (this.step === 'EXTRACT' && (this.yieldGrams >= 3.0 || this.shotElapsedReal >= 4.0)) {
      this.stopPumpAndServe();
      return;
    }
    if (this.step === 'SERVE') {
      this.evaluateAndServe();
    }
  }

  public handlePrimaryActionDown(): void {
    if (this.mode === 'TITLE_MENU') {
      this.startNewGame();
      return;
    }
    if (this.mode === 'ROUND_SUMMARY') {
      this.continueNextLevel();
      return;
    }
    if (this.mode === 'GAME_OVER') {
      this.startNewGame();
      return;
    }
    if (this.mode !== 'PLAYING' || this.nextOrderDelay > 0 || this.showDiagnosis) return;

    if (this.step === 'GRIND') this.beginGrind();
    else if (this.step === 'TAMP') this.doTamp();
    else if (this.step === 'PURGE') this.doPurge();
    else if (this.step === 'TARE') this.doTare();
    else if (this.step === 'EXTRACT') this.togglePump();
    else if (this.step === 'STEAM') this.toggleSteam();
    else if (this.step === 'KNOCK') this.doKnockBox();
    else if (this.step === 'SERVE') this.doServeNow();
  }

  public handlePrimaryActionUp(): void {
    if (this.grindHeld) this.endGrind();
  }

  public isViewAdjusted(): boolean {
    return (
      Math.abs(this.userZoom - 1.0) > 0.03 ||
      Math.hypot(this.userPanX, this.userPanY) > 6
    );
  }

  public resetCameraView(): void {
    this.userZoom = 1.0;
    this.userPanX = 0;
    this.userPanY = 0;
    this.lastViewAdjusted = false;
    this.emitHud();
  }

  private clampUserPan(): void {
    const maxPanX = this.width * 0.65 * Math.max(0.45, this.userZoom);
    const maxPanY = this.height * 0.55 * Math.max(0.45, this.userZoom);
    this.userPanX = Math.max(-maxPanX, Math.min(maxPanX, this.userPanX));
    this.userPanY = Math.max(-maxPanY, Math.min(maxPanY, this.userPanY));
  }

  private syncViewAdjustedHud(): void {
    const adjusted = this.isViewAdjusted();
    if (adjusted !== this.lastViewAdjusted) {
      this.lastViewAdjusted = adjusted;
      this.emitHud();
    }
  }

  private getPinchMetrics() {
    const pts = Array.from(this.activePointers.values());
    const a = pts[0];
    const b = pts[1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return {
      dist: Math.max(12, Math.hypot(dx, dy)),
      midX: (a.x + b.x) * 0.5,
      midY: (a.y + b.y) * 0.5,
    };
  }

  public handleCanvasPointerDown(clientX: number, clientY: number, pointerId = 0): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    this.activePointers.set(pointerId, { x, y });

    // 2 fingers active -> enter pinch-to-zoom & pan mode (cancel accidental grinder hold)
    if (this.activePointers.size >= 2) {
      this.isPinching = true;
      if (this.grindHeld) this.endGrind();
      const { dist, midX, midY } = this.getPinchMetrics();
      this.pinchStartDist = dist;
      this.pinchStartZoom = this.userZoom;
      this.pinchStartMidX = midX;
      this.pinchStartMidY = midY;
      this.pinchStartPanX = this.userPanX;
      this.pinchStartPanY = this.userPanY;
      return;
    }

    if (this.mode !== 'PLAYING' || this.nextOrderDelay > 0 || this.showDiagnosis) {
      // Allow double-tap to reset camera on title screen too
      if (this.mode === 'TITLE_MENU') {
        const now = performance.now();
        if (now - this.lastBgTapTime < 300 && this.isViewAdjusted()) {
          this.resetCameraView();
        }
        this.lastBgTapTime = now;
      }
      return;
    }

    for (const box of this.hitBoxes) {
      if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
        if (box.id === 'GRIND' && this.step === 'GRIND') this.beginGrind();
        else if (box.id === 'TAMP' && this.step === 'TAMP') this.doTamp();
        else if (box.id === 'PURGE' && this.step === 'PURGE') this.doPurge();
        else if (box.id === 'TARE' && this.step === 'TARE') this.doTare();
        else if (box.id === 'EXTRACT' && this.step === 'EXTRACT') this.togglePump();
        else if (box.id === 'STEAM' && this.step === 'STEAM') this.toggleSteam();
        else if (box.id === 'KNOCK' && this.step === 'KNOCK') this.doKnockBox();
        else if (box.id === 'SERVE' && this.step === 'SERVE') this.doServeNow();
        return;
      }
    }

    // Double-tap on empty background resets zoom & pan
    const now = performance.now();
    if (now - this.lastBgTapTime < 300 && this.isViewAdjusted()) {
      this.resetCameraView();
    }
    this.lastBgTapTime = now;
  }

  public handleCanvasPointerMove(clientX: number, clientY: number, pointerId = 0): void {
    if (!this.activePointers.has(pointerId)) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    this.activePointers.set(pointerId, { x, y });

    if (this.isPinching && this.activePointers.size >= 2) {
      const { dist, midX, midY } = this.getPinchMetrics();
      const rawZoom = this.pinchStartZoom * (dist / this.pinchStartDist);
      const newZoom = Math.max(0.62, Math.min(2.8, rawZoom));
      const zoomRatio = newZoom / this.pinchStartZoom;
      const cx = this.width * 0.5;
      const cy = this.height * 0.5;
      const relStartX = this.pinchStartMidX - cx - this.pinchStartPanX;
      const relStartY = this.pinchStartMidY - cy - this.pinchStartPanY;

      this.userZoom = newZoom;
      this.userPanX = midX - cx - relStartX * zoomRatio;
      this.userPanY = midY - cy - relStartY * zoomRatio;
      this.clampUserPan();
      this.syncViewAdjustedHud();
    }
  }

  public handleCanvasPointerUp(pointerId?: number): void {
    if (typeof pointerId === 'number') {
      this.activePointers.delete(pointerId);
    } else {
      this.activePointers.clear();
    }

    if (this.activePointers.size < 2) {
      this.isPinching = false;
    }
    if (this.activePointers.size === 0) {
      this.handlePrimaryActionUp();
    }
  }

  public handleCanvasWheel(deltaY: number, clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const factor = deltaY < 0 ? 1.1 : 0.91;
    const prevZoom = this.userZoom;
    const newZoom = Math.max(0.62, Math.min(2.8, prevZoom * factor));
    const zoomRatio = newZoom / prevZoom;
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    const relX = x - cx - this.userPanX;
    const relY = y - cy - this.userPanY;

    this.userZoom = newZoom;
    this.userPanX = x - cx - relX * zoomRatio;
    this.userPanY = y - cy - relY * zoomRatio;
    this.clampUserPan();
    this.syncViewAdjustedHud();
  }

  private gradeDiff(diff: number, tolPerfect: number, tolGood: number): AccuracyGrade {
    if (diff <= tolPerfect) return 'SEMPURNA';
    if (diff <= tolGood) return 'BAGUS';
    if (diff <= tolGood * 1.9) return 'KURANG';
    return 'GAGAL';
  }

  private computeSimulatedShotSec(): number {
    if (this.shotElapsedReal <= 0) return 0;
    // Exact 1:1 real-time shot timer seconds
    return Math.round(this.shotElapsedReal);
  }

  private computeLiveCremaMm(shotSecActual: number): number {
    const r = this.recipe;
    const bean = getBeanProfile(this.beanId);
    const effectiveIdealGrind = Math.max(1.0, Math.min(10.0, r.idealGrindSize + bean.grindOffset));
    const grindDelta = this.grindSize - effectiveIdealGrind;
    const yieldDiffRatio = (this.yieldGrams - r.targetYield) / Math.max(1, r.targetYield);
    const timeRatio = shotSecActual > 0 ? (shotSecActual - r.targetShotSec) / r.targetShotSec : 0;
    const balance = timeRatio * 135 + yieldDiffRatio * 35 - grindDelta * 10;

    let qualityMult = 1.08;
    if (balance < -20) {
      qualityMult = Math.max(0.58, 1.0 + (balance + 20) * 0.008);
    } else if (balance > 24) {
      qualityMult = Math.max(0.68, 1.04 - (balance - 24) * 0.006);
    }

    const mm = 4.0 * bean.cremaThicknessMult * qualityMult;
    return Number(Math.max(1.4, Math.min(8.5, mm)).toFixed(1));
  }

  private buildTasteDiagnosis(shotSecActual: number): TasteDiagnosis {
    const r = this.recipe;
    const bean = getBeanProfile(this.beanId);
    const effectiveIdealGrind = Math.max(1.0, Math.min(10.0, Math.round((r.idealGrindSize + bean.grindOffset) * 2) / 2));
    const grindDelta = this.grindSize - effectiveIdealGrind; // <0 fine, >0 coarse
    const doseDiff = this.doseGrams - r.targetDose;
    const yieldDiff = this.yieldGrams - r.targetYield;
    const ratioNum = this.doseGrams > 0 ? this.yieldGrams / this.doseGrams : 0;
    const ratioText = `1:${ratioNum.toFixed(1)}`;
    const targetTimeDiffRatio = (shotSecActual - r.targetShotSec) / r.targetShotSec;
    const yieldDiffRatio = yieldDiff / r.targetYield;

    // Positive balance = bitter / over-extracted; Negative balance = sour / under-extracted
    let balance = targetTimeDiffRatio * 135 + yieldDiffRatio * 35 - grindDelta * 10 + bean.tasteBias;
    balance = Math.max(-100, Math.min(100, Math.round(balance)));

    let grindStatus: 'TERLALU HALUS' | 'IDEAL' | 'TERLALU KASAR';
    if (Math.abs(grindDelta) <= 0.5) grindStatus = 'IDEAL';
    else if (grindDelta < 0) grindStatus = 'TERLALU HALUS';
    else grindStatus = 'TERLALU KASAR';

    const cremaThicknessMm = this.computeLiveCremaMm(shotSecActual);

    let tasteLabel: TasteLabel;
    let cremaLabel: string;
    let headline: string;
    if (balance <= -22) {
      tasteLabel = 'ASAM / ENCER';
      cremaLabel = bean.id === 'robusta-full' ? 'Agak Tipis & Terang' : 'Tipis & Pucat';
      headline = `Under-extracted (${bean.shortName}): rasa asam tajam & bodi terasa encer.`;
    } else if (balance >= 22) {
      tasteLabel = 'PAHIT / OVER';
      cremaLabel = bean.id === 'robusta-full' ? 'Tebal Gelap & Pecah' : 'Gelap & Tipis';
      headline = `Over-extracted (${bean.shortName}): rasa pahit pekat & berbekas sepat.`;
    } else {
      tasteLabel = 'SEIMBANG MANIS';
      cremaLabel =
        bean.id === 'robusta-full'
          ? 'Sangat Tebal Cokelat Gelap'
          : bean.id === 'arabika-full'
          ? 'Tipis Keemasan Halus'
          : 'Tebal Hazelnut Keemasan';
      headline = `Sweet spot (${bean.shortName} ${bean.roastLabel})! ${bean.shortDesc}`;
    }

    const advice: string[] = [];
    if (grindStatus === 'TERLALU KASAR') {
      const clicks = Math.max(1, Math.round(Math.abs(grindDelta)));
      advice.push(
        `Haluskan gilingan sekitar ${clicks} langkah (geser ke kiri menuju ${effectiveIdealGrind.toFixed(1)}) agar aliran melambat dan rasa tidak asam.`
      );
    } else if (grindStatus === 'TERLALU HALUS') {
      const clicks = Math.max(1, Math.round(Math.abs(grindDelta)));
      advice.push(
        `Kasarkan gilingan sekitar ${clicks} langkah (geser ke kanan menuju ${effectiveIdealGrind.toFixed(1)}) agar tidak tersendat dan tidak pahit.`
      );
    }

    if (Math.abs(doseDiff) > r.doseTolGood) {
      advice.push(
        doseDiff < 0
          ? `Dosis kurang ${Math.abs(doseDiff).toFixed(1)} g — tambah waktu giling agar bodi lebih berisi.`
          : `Dosis lebih ${Math.abs(doseDiff).toFixed(1)} g — kurangi waktu giling atau pakai tombol Ulangi Giling.`
      );
    }

    if (Math.abs(yieldDiff) > r.yieldTolGood) {
      advice.push(
        yieldDiff < 0
          ? `Hasil seduh kurang ${Math.abs(yieldDiff).toFixed(1)} g — tahan pompa sedikit lebih lama sampai ${r.targetYield.toFixed(1)} g.`
          : `Hasil seduh lebih ${Math.abs(yieldDiff).toFixed(1)} g — lepas pompa lebih cepat agar tidak over-ekstraksi.`
      );
    }

    // Milk evaluation if recipe requires steamed milk
    let milkStatus: string | undefined;
    if (r.requiresMilk) {
      const tempDiff = this.milkTempC - r.targetMilkTempC;
      const foamDiff = this.milkFoamPct - r.targetFoamPct;
      if (this.milkTempC > 70) {
        milkStatus = 'Terlalu Panas / Gosong';
        advice.push(
          `Susu mencapai ${Math.round(this.milkTempC)}°C (terlalu panas, rasa manis rusak). Matikan steam di ${r.targetMilkTempC}°C.`
        );
      } else if (this.milkTempC < r.targetMilkTempC - 8) {
        milkStatus = 'Kurang Panas';
        advice.push(
          `Suhu susu baru ${Math.round(this.milkTempC)}°C. Panaskan lebih lama hingga ${r.targetMilkTempC}°C.`
        );
      } else if (Math.abs(foamDiff) > 12) {
        milkStatus = foamDiff > 0 ? 'Busa Terlalu Tebal' : 'Busa Terlalu Tipis';
        advice.push(
          foamDiff > 0
            ? `Microfoam terlalu tebal (${Math.round(this.milkFoamPct)}% vs target ${r.targetFoamPct}%). Lebih cepat pindah ke Vortex.`
            : `Microfoam terlalu tipis (${Math.round(this.milkFoamPct)}% vs target ${r.targetFoamPct}%). Tambah durasi fase Aerasi di awal.`
        );
      } else {
        milkStatus = 'Microfoam Halus & Manis';
      }
      if (Math.abs(tempDiff) <= 5 && Math.abs(foamDiff) <= 10 && advice.length === 0) {
        advice.push(`Tekstur susu ${milkStatus} sempurna untuk ${r.name}!`);
      }
    }

    if (advice.length === 0) {
      advice.push(
        `Pertahankan setelan giling ${this.grindSize.toFixed(1)}, dosis ${r.targetDose.toFixed(1)} g, dan rasio ${ratioText}.`
      );
    }

    return {
      tasteBalance: balance,
      tasteLabel,
      beanName: bean.name,
      roastLabel: bean.roastLabel,
      cremaLabel,
      cremaThicknessMm,
      cremaColorHex: bean.cremaColor,
      ratioText,
      shotSecondsActual: shotSecActual,
      shotSecondsTarget: r.targetShotSec,
      grindActual: this.grindSize,
      grindIdeal: effectiveIdealGrind,
      grindStatus,
      milkIncluded: r.requiresMilk,
      milkTempActual: r.requiresMilk ? Math.round(this.milkTempC) : undefined,
      milkTempTarget: r.requiresMilk ? r.targetMilkTempC : undefined,
      milkFoamActual: r.requiresMilk ? Math.round(this.milkFoamPct) : undefined,
      milkFoamTarget: r.requiresMilk ? r.targetFoamPct : undefined,
      milkStatus,
      headline,
      advice: advice.slice(0, 3),
    };
  }

  private getStepHint(): string {
    const r = this.recipe;
    switch (this.step) {
      case 'GRIND':
        return `Atur dial Gilingan jika perlu, lalu tahan 1. Giling hingga ${r.targetDose.toFixed(1)} g.`;
      case 'TAMP':
        return 'Tekan 2. Tamp untuk memadatkan dan meratakan bubuk kopi di basket.';
      case 'PURGE':
        return 'Tekan 3. Purge untuk membilas group head sebelum portafilter dikunci.';
      case 'TARE':
        return 'Portafilter terkunci! Tekan 4. Tara untuk menolkan timbangan digital.';
      case 'EXTRACT':
        return this.isPumping
          ? `Pantau timer & timbangan — tekan Stop saat mencapai ${r.targetYield.toFixed(1)} g (~${r.targetShotSec} dtk).`
          : `Tekan 5. Pompa untuk mulai ekstraksi real-time (target ${r.targetYield.toFixed(1)} g dalam ~${r.targetShotSec} dtk).`;
      case 'STEAM':
        return this.isSteaming
          ? `Target ${r.targetMilkTempC}°C & busa ${r.targetFoamPct}% — tekan Aerasi/Vortex (A) lalu Stop saat pas!`
          : `Klik 6. Steam untuk membuat microfoam susu (${r.targetMilkTempC}°C · busa ${r.targetFoamPct}%).`;
      case 'KNOCK':
        return 'Minuman sudah di meja! Klik Knock Box (K) untuk membuang ampas kopi.';
      case 'SERVE':
        return 'Menyajikan minuman ke meja bar…';
    }
  }

  private evaluateAndServe(): void {
    const r = this.recipe;
    const isPractice = this.playMode === 'PRACTICE';
    const doseDiff = Math.abs(this.doseGrams - r.targetDose);
    const yieldDiff = Math.abs(this.yieldGrams - r.targetYield);
    const bean = getBeanProfile(this.beanId);
    const effectiveIdealGrind = Math.max(1.0, Math.min(10.0, Math.round((r.idealGrindSize + bean.grindOffset) * 2) / 2));
    const grindDiff = Math.abs(this.grindSize - effectiveIdealGrind);
    const shotSecActual = this.computeSimulatedShotSec();
    const diagnosis = this.buildTasteDiagnosis(shotSecActual);

    const doseGrade = this.gradeDiff(doseDiff, r.doseTolPerfect, r.doseTolGood);
    const yieldGrade = this.gradeDiff(yieldDiff, r.yieldTolPerfect, r.yieldTolGood);
    const grindGrade: AccuracyGrade =
      grindDiff <= 0.5 ? 'SEMPURNA' : grindDiff <= 1.5 ? 'BAGUS' : grindDiff <= 2.5 ? 'KURANG' : 'GAGAL';

    const scoreMap: Record<AccuracyGrade, number> = {
      SEMPURNA: 3,
      BAGUS: 2,
      KURANG: 1,
      GAGAL: 0,
    };
    const avg = (scoreMap[doseGrade] + scoreMap[yieldGrade] + scoreMap[grindGrade]) / 3;
    let overallGrade: AccuracyGrade;
    if (avg >= 2.65) overallGrade = 'SEMPURNA';
    else if (avg >= 1.75) overallGrade = 'BAGUS';
    else if (avg >= 0.85) overallGrade = 'KURANG';
    else overallGrade = 'GAGAL';

    let basePoints = 0;
    let speedBonus = 0;
    let summaryText = '';

    if (overallGrade === 'SEMPURNA') {
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.cupsPerfect += 1;
      basePoints = 150 + this.combo * 25;
      speedBonus = isPractice ? 0 : Math.round((this.patienceLeft / r.patienceMax) * 60);
      summaryText = 'Crema emas seimbang! Dial-in sangat presisi.';
      this.customerMood = 'happy';
    } else if (overallGrade === 'BAGUS') {
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      basePoints = 95 + this.combo * 12;
      speedBonus = isPractice ? 0 : Math.round((this.patienceLeft / r.patienceMax) * 30);
      summaryText = 'Rasa nikmat, seduhan cukup seimbang.';
      this.customerMood = 'happy';
    } else if (overallGrade === 'KURANG') {
      this.combo = 0;
      basePoints = 40;
      speedBonus = 0;
      summaryText = diagnosis.headline;
      this.customerMood = 'neutral';
    } else {
      this.combo = 0;
      if (!isPractice) {
        this.lives = Math.max(0, this.lives - 1);
      }
      basePoints = 0;
      speedBonus = 0;
      summaryText = diagnosis.headline;
      this.customerMood = isPractice ? 'neutral' : 'impatient';
      this.shakeMag = 9;
    }

    const totalEarned = isPractice ? 0 : basePoints + speedBonus;
    if (!isPractice) {
      this.score += totalEarned;
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        try {
          localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
        } catch {
          // Ignore storage errors
        }
      }
    }

    if (overallGrade !== 'GAGAL' || isPractice) {
      this.cupsServed += 1;
      if (!isPractice) {
        this.levelProgress += 1;
      }
    }

    this.lastEval = {
      orderName: r.name,
      doseActual: Number(this.doseGrams.toFixed(1)),
      doseTarget: r.targetDose,
      doseGrade,
      yieldActual: Number(this.yieldGrams.toFixed(1)),
      yieldTarget: r.targetYield,
      yieldGrade,
      overallGrade,
      pointsEarned: totalEarned,
      speedBonus,
      comboAfter: this.combo,
      summaryText,
      diagnosis,
    };

    this.serveAnim = 1;
    this.cupOnTable = true;
    this.cupPlaceT = 0;
    this.cupPlaceSoundPlayed = false;
    this.audio.playServe(overallGrade);

    const layout = this.getLayout();
    const sparkleColor =
      overallGrade === 'SEMPURNA'
        ? '#f59e0b'
        : overallGrade === 'BAGUS'
        ? '#10b981'
        : overallGrade === 'KURANG'
        ? '#fbbf24'
        : '#ef4444';

    for (let i = 0; i < (overallGrade === 'SEMPURNA' ? 26 : 12); i++) {
      this.particles.push({
        x: layout.groupX + (Math.random() - 0.5) * 40,
        y: layout.counterY - 58,
        vx: (Math.random() - 0.5) * 190,
        vy: -80 - Math.random() * 140,
        size: 3 + Math.random() * 4,
        color: sparkleColor,
        alpha: 1,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.4,
        kind: 'sparkle',
      });
    }

    this.floatingTexts.push({
      x: layout.groupX,
      y: layout.counterY - 96,
      text: totalEarned > 0 ? `${overallGrade}! +${totalEarned}` : 'GAGAL!',
      color: sparkleColor,
      life: 0,
      maxLife: 1.25,
    });

    this.showToast(
      isPractice
        ? `${overallGrade} · ${diagnosis.tasteLabel} — klik Knock Box untuk bersihkan portafilter.`
        : totalEarned > 0
        ? `${overallGrade}! +${totalEarned} poin · klik Knock Box (K)!`
        : `${diagnosis.tasteLabel}! -1 nyawa · klik Knock Box (K).`,
      overallGrade === 'SEMPURNA'
        ? 'perfect'
        : overallGrade === 'BAGUS'
        ? 'good'
        : overallGrade === 'KURANG'
        ? 'warn'
        : 'bad'
    );

    // Move portafilter from grouphead to Knock Box & pause patience timer until knocked
    this.step = 'KNOCK';
    this.knockDone = false;
    this.movePortaTo('KNOCK');
    this.diagnosisRevealTimer = 0;
    this.nextOrderDelay = 0;
    this.emitHud();
  }

  private handleCustomerTimeout(): void {
    this.stopAllHolds();
    this.lives = Math.max(0, this.lives - 1);
    this.combo = 0;
    this.customerMood = 'impatient';
    this.shakeMag = 8;
    this.audio.playFail();
    this.showToast(`${this.customerName} tidak sabar menunggu! -1 nyawa`, 'bad');
    const timeoutDiagnosis = this.buildTasteDiagnosis(this.computeSimulatedShotSec());
    this.lastEval = {
      orderName: this.recipe.name,
      doseActual: Number(this.doseGrams.toFixed(1)),
      doseTarget: this.recipe.targetDose,
      doseGrade: 'GAGAL',
      yieldActual: Number(this.yieldGrams.toFixed(1)),
      yieldTarget: this.recipe.targetYield,
      yieldGrade: 'GAGAL',
      overallGrade: 'GAGAL',
      pointsEarned: 0,
      speedBonus: 0,
      comboAfter: 0,
      summaryText: 'Waktu tunggu pelanggan habis.',
      diagnosis: {
        ...timeoutDiagnosis,
        headline: 'Waktu tunggu pelanggan habis sebelum pesanan selesai.',
      },
    };
    this.nextOrderDelay = 0.9;
    this.emitHud();
  }

  private showToast(text: string, kind: 'good' | 'perfect' | 'warn' | 'bad'): void {
    this.toastText = text;
    this.toastKind = kind;
    this.toastTimer = 2.0;
  }

  private update(dt: number): void {
    this.time += dt;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.shakeMag > 0.1) {
      this.shakeMag *= Math.pow(0.001, dt);
    } else {
      this.shakeMag = 0;
    }

    this.tampAnim = Math.max(0, this.tampAnim - dt * 3.8);
    this.tampFlash = Math.max(0, this.tampFlash - dt * 4.5);
    this.scaleFlash = Math.max(0, this.scaleFlash - dt * 4.0);
    this.serveAnim = Math.max(0, this.serveAnim - dt * 1.4);
    this.knockAnim = Math.max(0, this.knockAnim - dt * 3.6);
    this.customerEnterProgress = Math.min(1, this.customerEnterProgress + dt * 3.0);

    // Purging hot-water grouphead flush (with gentle vapor ONLY during PURGE!)
    if (this.isPurging) {
      this.purgeTimer -= dt;
      const M = this.getMachineMetrics(this.getLayout());
      if (Math.random() < 0.55) {
        this.particles.push({
          x: M.spoutX + (Math.random() - 0.5) * 16,
          y: M.spoutY + 4,
          vx: (Math.random() - 0.5) * 26,
          vy: -25 - Math.random() * 28,
          size: 4 + Math.random() * 4,
          color: '#f5f2ed',
          alpha: 0.45,
          life: 0,
          maxLife: 0.55,
          kind: 'steam',
        });
      }
      if (this.purgeTimer <= 0) {
        this.isPurging = false;
        this.purgeTimer = 0;
        this.purgeDone = true;
        this.step = 'TARE';
        this.portafilterLocked = true;
        this.portaToMachineDelay = 0.12;
        this.showToast('Group head bersih! Portafilter mengunci, lanjut tekan Tara.', 'good');
        this.emitHud();
      }
    }

    // Milk steaming simulation (steam puffs & hiss ONLY happen here!)
    if (this.isSteaming && this.step === 'STEAM') {
      const heatRate = this.steamMode === 'AERATE' ? 4.4 : 5.8;
      const foamRate = this.steamMode === 'AERATE' ? 6.2 : 0.7;
      this.milkTempC = Math.min(82, this.milkTempC + dt * heatRate);
      this.milkFoamPct = Math.min(55, this.milkFoamPct + dt * foamRate);
      this.audio.updateSteam(this.milkTempC, this.steamMode);
      this.shakeMag = Math.max(this.shakeMag, 0.45);

      const L2 = this.getLayout();
      if (Math.random() < 0.65) {
        this.particles.push({
          x: L2.steamX + (Math.random() - 0.5) * 22 * L2.scale,
          y: L2.counterY - 56 * L2.scale,
          vx: (Math.random() - 0.5) * 24,
          vy: -42 - Math.random() * 34,
          size: 4.5 + Math.random() * 4.5,
          color: '#faf7f2',
          alpha: 0.55,
          life: 0,
          maxLife: 0.72 + Math.random() * 0.25,
          kind: 'steam',
        });
      }

      if (!this.milkTempBeeped && this.milkTempC >= this.recipe.targetMilkTempC - 2) {
        this.milkTempBeeped = true;
        this.audio.playScaleBeep('target');
        this.showToast(`Suhu mendekati target ${this.recipe.targetMilkTempC}°C — siap Stop!`, 'perfect');
      }
      if (!this.milkWarnBeeped && this.milkTempC >= 70) {
        this.milkWarnBeeped = true;
        this.audio.playScaleBeep('warn');
        this.showToast('Susu terlalu panas (>70°C)! Matikan Steam sekarang.', 'warn');
      }
      if (this.milkTempC >= 82) {
        this.stopSteamAndProceed();
      }
    }

    // Trigger glide from tamper mat to espresso machine grouphead after purging
    if (this.portaToMachineDelay > 0) {
      this.portaToMachineDelay -= dt;
      if (this.portaToMachineDelay <= 0) {
        this.portaToMachineDelay = 0;
        this.movePortaTo('MACHINE');
      }
    }

    // Advance portafilter travel animation (0..1)
    if (this.portaMoveT < 1) {
      this.portaMoveT = Math.min(1, this.portaMoveT + dt * 2.25);
      if (this.portaMoveT >= 1 && this.portaStation === 'MACHINE') {
        this.audio.playPortafilterLock();
        this.shakeMag = Math.max(this.shakeMag, 2.5);
      }
    }

    // Advance ceramic cup arc onto the wooden bar counter & play clink on touchdown!
    if (this.cupOnTable && this.cupPlaceT < 1) {
      this.cupPlaceT = Math.min(1, this.cupPlaceT + dt * 2.15);
      if (this.cupPlaceT >= 1 && !this.cupPlaceSoundPlayed) {
        this.cupPlaceSoundPlayed = true;
        this.audio.playCupPlace();
        this.shakeMag = Math.max(this.shakeMag, 2.2);
      }
    }

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
    }

    // Smooth camera dolly zoom-in during active espresso extraction so crema & color shine!
    const targetZoom =
      this.mode === 'PLAYING' && this.step === 'EXTRACT' && this.isPumping && this.extractZoomEnabled
        ? 1
        : 0;
    this.extractZoom += (targetZoom - this.extractZoom) * Math.min(1, dt * 3.8);
    if (Math.abs(targetZoom - this.extractZoom) < 0.002) this.extractZoom = targetZoom;

    // No steam during espresso extraction (steam is reserved strictly for milk frothing & brief purge flush)
    const layout = this.getLayout();
    void this.steamTimer;

    // Active gameplay simulation
    if (this.mode === 'PLAYING') {
      if (this.diagnosisRevealTimer > 0) {
        this.diagnosisRevealTimer -= dt;
        if (this.diagnosisRevealTimer <= 0) {
          this.diagnosisRevealTimer = 0;
          this.showDiagnosis = true;
          this.emitHud();
        }
      }

      if (this.nextOrderDelay > 0) {
        this.nextOrderDelay -= dt;
        if (this.nextOrderDelay <= 0) {
          if (this.lives <= 0) {
            this.mode = 'GAME_OVER';
            this.audio.playGameOver();
          } else if (this.levelProgress >= this.levelGoal) {
            this.mode = 'ROUND_SUMMARY';
            this.audio.playLevelUp();
          } else {
            this.loadOrder(true);
          }
          this.emitHud();
        }
      } else if (!this.showDiagnosis && this.step !== 'SERVE' && this.step !== 'KNOCK') {
        // Customer patience countdown only runs in SHIFT mode
        if (this.playMode === 'SHIFT') {
          this.patienceLeft = Math.max(0, this.patienceLeft - dt);
          const ratio = this.patienceLeft / this.recipe.patienceMax;
          this.customerMood = ratio > 0.5 ? 'happy' : ratio > 0.25 ? 'neutral' : 'impatient';
          if (ratio <= 0.2 && !this.patienceWarnBeeped) {
            this.patienceWarnBeeped = true;
            this.audio.playScaleBeep('warn');
          }
          if (this.patienceLeft <= 0) {
            this.handleCustomerTimeout();
          }
        } else {
          this.patienceLeft = this.recipe.patienceMax;
          this.customerMood = 'happy';
        }

        // 1. Grinding simulation
        if (this.isGrinding && this.step === 'GRIND') {
          const grindSpeed = 6.2 + (this.level - 1) * 0.45;
          this.doseGrams = Math.min(this.recipe.targetDose + 8, this.doseGrams + dt * grindSpeed);
          const prog = this.doseGrams / this.recipe.targetDose;
          this.audio.updateGrinder(prog);
          this.shakeMag = Math.max(this.shakeMag, 1.1);

          // Falling ground particles
          if (Math.random() < 0.78) {
            this.particles.push({
              x: layout.grinderX + (Math.random() - 0.5) * 14,
              y: layout.grinderY + 46,
              vx: (Math.random() - 0.5) * 28,
              vy: 95 + Math.random() * 55,
              size: 2.5 + Math.random() * 2,
              color: Math.random() > 0.4 ? '#3d2113' : '#5e351e',
              alpha: 0.95,
              life: 0,
              maxLife: 0.42,
              kind: 'ground',
            });
          }

          // Audio ticks as scale climbs
          if (Math.floor(this.doseGrams / 2) > Math.floor(this.doseLastTickGram / 2)) {
            this.doseLastTickGram = this.doseGrams;
            if (this.doseGrams < this.recipe.targetDose - this.recipe.doseTolPerfect) {
              this.audio.playScaleBeep('tick');
            }
          }

          // Target chime!
          if (
            !this.doseTargetBeeped &&
            Math.abs(this.doseGrams - this.recipe.targetDose) <= this.recipe.doseTolPerfect
          ) {
            this.doseTargetBeeped = true;
            this.scaleFlash = 0.8;
            this.audio.playScaleBeep('target');
          }

          // Over-dose warning beep & spill particles
          if (
            !this.doseWarnBeeped &&
            this.doseGrams > this.recipe.targetDose + this.recipe.doseTolGood
          ) {
            this.doseWarnBeeped = true;
            this.audio.playScaleBeep('warn');
            this.showToast('Kelebihan dosis! Lepas tombol Giling.', 'warn');
          }

          if (this.doseGrams > this.recipe.targetDose + 2) {
            this.particles.push({
              x: layout.grinderX + (Math.random() - 0.5) * 34,
              y: layout.counterY - 38,
              vx: (Math.random() - 0.5) * 90,
              vy: 20 + Math.random() * 60,
              size: 2.5,
              color: '#4a2917',
              alpha: 1,
              life: 0,
              maxLife: 0.5,
              kind: 'ground',
            });
          }
        }

        // 2. Real-time 1:1 espresso extraction pump simulation
        if (this.isPumping && this.step === 'EXTRACT') {
          this.shotElapsedReal += dt;
          // Realistic ramp to 9 bar modulated by grind fineness, bean offset & coffee dose
          const bean = getBeanProfile(this.beanId);
          const effectiveIdealGrind = Math.max(1.0, Math.min(10.0, this.recipe.idealGrindSize + bean.grindOffset));
          const doseRatio = Math.max(0.5, this.doseGrams / this.recipe.targetDose);
          const grindDelta = this.grindSize - effectiveIdealGrind;
          // Finer grind (negative delta) raises resistance & pressure; coarser lowers pressure
          const targetBar = Math.max(
            5.2,
            Math.min(11.4, 9.0 * Math.pow(doseRatio, 0.5) - grindDelta * 0.58)
          );
          const barRampSpeed = this.shotElapsedReal < 3.0 ? 1.35 : 3.2;
          this.pressureBar += (targetBar - this.pressureBar) * Math.min(1, dt * barRampSpeed);

          // Real-time pre-infusion phase (0..2.2s wetting, 2.2..3.0s first drops), then full espresso flow
          const preInfusionEnd = 3.0;
          const idealMainFlowGps =
            (this.recipe.targetYield - 0.25) / Math.max(10, this.recipe.targetShotSec - preInfusionEnd);
          const doseResistance = Math.pow(1 / Math.max(0.6, doseRatio), 0.45);
          // Coarser grind flows faster, finer grind slows extraction (realistic dial-in curve)
          const grindFlowMult = Math.max(0.45, Math.min(2.1, Math.pow(1.13, grindDelta * 1.35)));

          let phaseMult = 0;
          if (this.shotElapsedReal < 2.2) {
            phaseMult = 0; // puck saturating before first drop
          } else if (this.shotElapsedReal < preInfusionEnd) {
            // Smooth trickle ramp between 2.2s and 3.0s (~0.25g total at ideal grind)
            phaseMult = ((this.shotElapsedReal - 2.2) / 0.8) * 0.44;
          } else {
            phaseMult = 1.0;
          }

          this.yieldGrams = Math.min(
            this.recipe.targetYield + 16,
            this.yieldGrams + dt * idealMainFlowGps * phaseMult * doseResistance * grindFlowMult
          );
          const yProg = this.yieldGrams / this.recipe.targetYield;
          this.audio.updatePump(this.pressureBar, yProg);
          this.shakeMag = Math.max(this.shakeMag, 0.55);

          // Crema droplets in cup once liquid begins flowing
          if (Math.random() < 0.36 && this.shotElapsedReal > 2.35) {
            this.particles.push({
              x: layout.groupX + (Math.random() - 0.5) * 14,
              y: layout.counterY - 56 * layout.scale,
              vx: (Math.random() - 0.5) * 26,
              vy: -16 - Math.random() * 24,
              size: 2.2,
              color: bean.cremaColor,
              alpha: 0.9,
              life: 0,
              maxLife: 0.32,
              kind: 'drop',
            });
          }

          if (Math.floor(this.yieldGrams / 5) > Math.floor(this.yieldLastTickGram / 5)) {
            this.yieldLastTickGram = this.yieldGrams;
            if (this.yieldGrams < this.recipe.targetYield - this.recipe.yieldTolPerfect) {
              this.audio.playScaleBeep('tick');
            }
          }

          if (
            !this.yieldTargetBeeped &&
            Math.abs(this.yieldGrams - this.recipe.targetYield) <= this.recipe.yieldTolPerfect
          ) {
            this.yieldTargetBeeped = true;
            this.scaleFlash = 1;
            this.audio.playScaleBeep('target');
          }

          if (
            !this.yieldWarnBeeped &&
            this.yieldGrams > this.recipe.targetYield + this.recipe.yieldTolGood
          ) {
            this.yieldWarnBeeped = true;
            this.audio.playScaleBeep('warn');
            this.showToast('Kelebihan hasil seduh! Lepas Pompa sekarang.', 'warn');
          }
        } else {
          this.pressureBar = Math.max(0, this.pressureBar - dt * 11.5);
        }
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'ground' || p.kind === 'dust' || p.kind === 'drop') {
        p.vy += 260 * dt;
      } else if (p.kind === 'sparkle') {
        p.vy += 190 * dt;
      } else if (p.kind === 'steam') {
        p.x += Math.sin(this.time * 3 + i) * 14 * dt;
        p.size += dt * 4.5;
      }
      p.alpha = 1 - p.life / p.maxLife;
    }

    // Update floating texts
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y -= 34 * dt;
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.065) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private emitHud(): void {
    const scaleDisplay =
      this.step === 'GRIND' || this.step === 'TAMP'
        ? this.doseGrams
        : this.isTared
        ? this.yieldGrams
        : this.doseGrams;
    const scaleUnitLabel =
      this.step === 'GRIND' || this.step === 'TAMP'
        ? 'DOSIS BUBUK'
        : this.isTared
        ? 'HASIL SEDUH'
        : 'SIAP TARA';

    const scaledShotSec = this.isPumping
      ? Math.floor(this.shotElapsedReal)
      : Math.round(this.shotElapsedReal);

    this.onHudUpdate({
      mode: this.mode,
      playMode: this.playMode,
      step: this.step,
      stepHint: this.getStepHint(),
      score: this.score,
      bestScore: this.bestScore,
      combo: this.combo,
      maxCombo: this.maxCombo,
      lives: this.lives,
      maxLives: this.maxLives,
      level: this.level,
      cupsServed: this.cupsServed,
      cupsPerfect: this.cupsPerfect,
      levelGoal: this.levelGoal,
      levelProgress: this.levelProgress,
      recipe: this.recipe,
      beanId: this.beanId,
      beanProfile: getBeanProfile(this.beanId),
      grindSize: this.grindSize,
      prevShotNote: this.prevShotNote,
      doseGrams: this.doseGrams,
      yieldGrams: this.yieldGrams,
      scaleDisplay,
      isTared: this.isTared,
      scaleUnitLabel,
      pressureBar: this.pressureBar,
      shotSeconds: scaledShotSec,
      extractZoomEnabled: this.extractZoomEnabled,
      extractZoomActive: this.extractZoom > 0.2,
      viewAdjusted: this.isViewAdjusted(),
      milkTempC: this.milkTempC,
      milkFoamPct: this.milkFoamPct,
      steamMode: this.steamMode,
      isPurging: this.isPurging,
      isSteaming: this.isSteaming,
      purgeDone: this.purgeDone,
      knockDone: this.knockDone,
      patienceLeft: this.patienceLeft,
      patienceMax: this.recipe.patienceMax,
      isGrinding: this.isGrinding,
      isPumping: this.isPumping,
      tampDone: this.tampDone,
      portafilterLocked: this.portafilterLocked,
      showDiagnosis: this.showDiagnosis,
      lastEval: this.lastEval,
      toastText: this.toastText,
      toastKind: this.toastKind,
      toastAlpha: this.toastTimer > 0.35 ? 1 : this.toastTimer / 0.35,
      customerName: this.customerName,
    });
  }

  private getLayout() {
    const w = this.width;
    const h = this.height;
    const isTitle = this.mode === 'TITLE_MENU';

    // Ensure grinder, tamper, espresso machine, drip tray, scale & cup ALL stay fully visible
    // between the top order HUD and bottom operational control bar on every screen size.
    const availW = w * (isTitle ? 0.92 : 0.88);
    const availH = h * (isTitle ? 0.62 : 0.50);
    const hasSideCustomer = !isTitle && w >= 1180;
    const refSpanW = hasSideCustomer ? 780 : 620;
    const scale = Math.min(availW / refSpanW, availH / 285, 1.38);

    const counterY = Math.round(h * (isTitle ? 0.79 : 0.72));
    const centerX = hasSideCustomer ? w * 0.44 : w * 0.49;

    const knockX = centerX - 242 * scale;
    const grinderX = centerX - 156 * scale;
    const grinderY = counterY - 122 * scale;
    const tamperX = centerX - 46 * scale;
    const machineX = centerX + 94 * scale;
    const steamX = machineX + 132 * scale;
    // Straight-on front-facing espresso machine: grouphead & spout are perfectly centered
    const groupX = machineX;
    const customerX = Math.min(w - 64 * scale, steamX + 115 * scale);
    return {
      w,
      h,
      scale,
      counterY,
      knockX,
      grinderX,
      grinderY,
      tamperX,
      machineX,
      steamX,
      groupX,
      customerX,
      hasSideCustomer,
    };
  }

  private getMachineMetrics(L: ReturnType<typeof this.getLayout>) {
    const spriteW = 198 * L.scale;
    const spriteH = 228 * L.scale;
    const spriteX = L.machineX - spriteW / 2;
    const spriteY = L.counterY - spriteH;
    const spoutX = L.machineX;
    const spoutY = L.counterY - 102 * L.scale;
    const trayY = L.counterY - 24 * L.scale;
    return { spriteW, spriteH, spriteX, spriteY, spoutX, spoutY, trayY };
  }

  private render(): void {
    const ctx = this.ctx;
    const L = this.getLayout();
    const M = this.getMachineMetrics(L);

    const isNarrow = L.w < 768;
    const safeTop = isNarrow ? 148 : 112;
    const safeBottom = L.h - (isNarrow ? 124 : 96);
    const badgeReserveTop = isNarrow ? 66 : 0;
    const availZoomTop = safeTop + badgeReserveTop;
    const availZoomH = Math.max(160, safeBottom - availZoomTop);

    // Frame full front-facing espresso machine: top analog gauges (Steam/Bar) + LCD + grouphead + stream + crema cup + scale
    const focusTop = L.counterY - 210 * L.scale;
    const focusBottom = L.counterY - 2 * L.scale;
    const focusH = Math.max(100, focusBottom - focusTop);
    const focusW = 204 * L.scale;

    const fitScaleY = (availZoomH * 0.90) / focusH;
    const fitScaleX = (L.w * (isNarrow ? 0.88 : 0.50)) / focusW;
    const targetZoomScale = Math.max(1.12, Math.min(isNarrow ? 2.05 : 1.72, Math.min(fitScaleY, fitScaleX)));

    const zRaw = this.extractZoom;
    const zEase = zRaw < 0.5 ? 2 * zRaw * zRaw : 1 - Math.pow(-2 * zRaw + 2, 2) / 2;
    const zScale = 1 + (targetZoomScale - 1) * zEase;
    const pivotX = M.spoutX;
    const pivotY = (focusTop + focusBottom) * 0.5;
    const targetScreenX = isNarrow ? L.w * 0.5 : L.w * 0.42;
    const targetScreenY = availZoomTop + availZoomH * 0.5;
    const screenPivotX = pivotX * (1 - zEase) + targetScreenX * zEase;
    const screenPivotY = pivotY * (1 - zEase) + targetScreenY * zEase;

    const toScreenX = (wx: number) => {
      const ax = (wx - pivotX) * zScale + screenPivotX;
      return (ax - L.w * 0.5) * this.userZoom + L.w * 0.5 + this.userPanX;
    };
    const toScreenY = (wy: number) => {
      const ay = (wy - pivotY) * zScale + screenPivotY;
      return (ay - L.h * 0.5) * this.userZoom + L.h * 0.5 + this.userPanY;
    };
    const totalScale = zScale * this.userZoom;

    // Seamless dark espresso base so 2-finger zoom-out (<1x) or panning never smears
    ctx.fillStyle = '#1b120e';
    ctx.fillRect(0, 0, L.w, L.h);

    ctx.save();
    if (this.shakeMag > 0.2) {
      const sx = (Math.random() - 0.5) * this.shakeMag;
      const sy = (Math.random() - 0.5) * this.shakeMag;
      ctx.translate(sx, sy);
    }

    // Apply user 2-finger pinch-to-zoom & pan composed over auto extraction zoom
    ctx.save();
    ctx.translate(L.w * 0.5 + this.userPanX, L.h * 0.5 + this.userPanY);
    ctx.scale(this.userZoom, this.userZoom);
    ctx.translate(-L.w * 0.5, -L.h * 0.5);
    ctx.translate(screenPivotX, screenPivotY);
    ctx.scale(zScale, zScale);
    ctx.translate(-pivotX, -pivotY);

    this.drawBackdrop(ctx, L);
    this.drawPendantLamps(ctx, L);
    this.drawShelfAndMenu(ctx, L);
    this.drawCustomerPass(ctx, L);
    this.drawCounter(ctx, L);

    // Update interactive hitboxes transformed into screen space so clicks always hit cleanly
    const rawBoxes: HitBox[] = [
      {
        id: 'KNOCK',
        x: L.knockX - 38 * L.scale,
        y: L.counterY - 72 * L.scale,
        w: 76 * L.scale,
        h: 78 * L.scale,
      },
      {
        id: 'GRIND',
        x: L.grinderX - 62 * L.scale,
        y: L.grinderY - 110 * L.scale,
        w: 124 * L.scale,
        h: 230 * L.scale,
      },
      {
        id: 'TAMP',
        x: L.tamperX - 58 * L.scale,
        y: L.counterY - 104 * L.scale,
        w: 116 * L.scale,
        h: 112 * L.scale,
      },
      {
        id: 'PURGE',
        x: L.groupX - 48 * L.scale,
        y: L.counterY - 150 * L.scale,
        w: 96 * L.scale,
        h: 82 * L.scale,
      },
      {
        id: 'TARE',
        x: L.groupX - 46 * L.scale,
        y: L.counterY - 68 * L.scale,
        w: 92 * L.scale,
        h: 48 * L.scale,
      },
      {
        id: 'EXTRACT',
        x: L.machineX - 104 * L.scale,
        y: L.counterY - 235 * L.scale,
        w: 208 * L.scale,
        h: 230 * L.scale,
      },
      {
        id: 'STEAM',
        x: L.steamX - 48 * L.scale,
        y: L.counterY - 125 * L.scale,
        w: 96 * L.scale,
        h: 130 * L.scale,
      },
      {
        id: 'SERVE',
        x: L.groupX - 38 * L.scale,
        y: L.counterY - 102 * L.scale,
        w: 76 * L.scale,
        h: 60 * L.scale,
      },
    ];
    this.hitBoxes = rawBoxes.map((b) => ({
      id: b.id,
      x: toScreenX(b.x),
      y: toScreenY(b.y),
      w: b.w * totalScale,
      h: b.h * totalScale,
    }));

    this.drawKnockBox(ctx, L);
    this.drawGrinder(ctx, L);
    this.drawTamperStation(ctx, L);
    this.drawEspressoMachine(ctx, L);
    this.drawMilkSteamStation(ctx, L);
    this.drawMovingPortafilter(ctx, L);
    this.drawDigitalScaleAndCup(ctx, L);
    if (zEase < 0.45) {
      this.drawStationGuides(ctx, L);
    }
    this.drawParticles(ctx);
    this.drawFloatingTexts(ctx, L);

    ctx.restore();

    // Crisp unzoomed close-up readout card positioned clearly outside the machine bounds
    if (zEase > 0.35) {
      this.drawExtractionCloseupBadge(ctx, L, zEase, safeTop, targetScreenY, isNarrow);
    }

    ctx.restore();
  }

  private drawExtractionCloseupBadge(
    ctx: CanvasRenderingContext2D,
    L: ReturnType<typeof this.getLayout>,
    zEase: number,
    safeTop: number,
    machineCenterY: number,
    isNarrow: boolean
  ): void {
    const bean = getBeanProfile(this.beanId);
    const t = this.shotElapsedReal;
    const targetSec = this.recipe.targetShotSec;
    const alpha = Math.min(1, (zEase - 0.35) / 0.45);

    let phaseText = 'PRE-INFUSION';
    let phaseColor = '#93c5fd';
    let phaseHint = 'Membasahi bubuk kopi';
    if (t >= 2.2 && t < 3.8) {
      phaseText = 'TETES AWAL';
      phaseColor = '#fde68a';
      phaseHint = 'Ekstrak gelap pertama';
    } else if (t >= 3.8 && t < 9.0) {
      phaseText = 'EKSTRAK AWAL';
      phaseColor = '#f59e0b';
      phaseHint = 'Heart kental & pekat';
    } else if (t >= 9.0 && t < targetSec - 2.0) {
      phaseText = 'BODY & CREMA';
      phaseColor = '#6ee7b7';
      phaseHint = 'Aliran madu keemasan';
    } else if (t >= targetSec - 2.0) {
      phaseText = 'BLONDING';
      phaseColor = '#fca5a5';
      phaseHint = 'Siap Stop — mulai terang';
    }

    const cremaMm = this.computeLiveCremaMm(Math.round(t));

    ctx.save();
    ctx.globalAlpha = alpha;

    if (isNarrow) {
      // Compact horizontal strip directly beneath top HUD — never covers gauges or cup on mobile
      const cardW = Math.min(340, L.w - 24);
      const cardH = 54;
      const cx = (L.w - cardW) * 0.5;
      const cy = safeTop + 4;

      ctx.fillStyle = 'rgba(22, 14, 10, 0.94)';
      ctx.strokeStyle = phaseColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cardW, cardH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = phaseColor;
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(phaseText, cx + 10, cy + 19);

      ctx.fillStyle = '#c7b5a1';
      ctx.font = '500 9.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${bean.shortName} · ${phaseHint}`, cx + 10, cy + 35);

      // Right-aligned crema swatch + mm readout
      const sw = 16;
      const sx = cx + cardW - 76;
      ctx.fillStyle = bean.cremaColor;
      ctx.beginPath();
      ctx.roundRect(sx, cy + 13, sw, sw, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#fde68a';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${cremaMm.toFixed(1)}mm`, sx + 22, cy + 25);

      // Thin crema progress bar along bottom edge
      const barW = cardW - 20;
      ctx.fillStyle = '#2a1c14';
      ctx.fillRect(cx + 10, cy + 43, barW, 4);
      ctx.fillStyle = bean.cremaColor;
      ctx.fillRect(cx + 10, cy + 43, barW * Math.max(0.08, Math.min(1, cremaMm / 8.5)), 4);

      ctx.restore();
      return;
    }

    const cardW = Math.min(208, Math.max(170, L.w * 0.20));
    const cardH = 122;
    const cx = Math.min(L.w - cardW - 18, Math.max(L.w * 0.62, L.w * 0.42 + 190));
    const cy = Math.max(safeTop + 8, Math.min(L.h - cardH - 110, machineCenterY - cardH * 0.5));

    ctx.fillStyle = 'rgba(22, 14, 10, 0.92)';
    ctx.strokeStyle = phaseColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cardW, cardH, 8);
    ctx.fill();
    ctx.stroke();

    // Header
    ctx.fillStyle = phaseColor;
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(phaseText, cx + 12, cy + 20);

    ctx.fillStyle = '#c7b5a1';
    ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(phaseHint, cx + 12, cy + 35);

    // Bean name + roast
    ctx.strokeStyle = '#462f21';
    ctx.beginPath();
    ctx.moveTo(cx + 10, cy + 44);
    ctx.lineTo(cx + cardW - 10, cy + 44);
    ctx.stroke();

    ctx.fillStyle = '#f5efe6';
    ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${bean.shortName} · ${bean.roastLabel}`, cx + 12, cy + 61);

    // Crema thickness swatch & live mm readout
    const sw = 18;
    const sh = 18;
    ctx.fillStyle = bean.cremaColor;
    ctx.beginPath();
    ctx.roundRect(cx + 12, cy + 72, sw, sh, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#d6c7b4';
    ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Tebal Krema', cx + 36, cy + 80);

    ctx.fillStyle = '#fde68a';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.fillText(`${cremaMm.toFixed(1)} mm`, cx + 36, cy + 94);

    // Visual crema thickness bar (max 8.5 mm)
    const barX = cx + 12;
    const barY = cy + 104;
    const barW = cardW - 24;
    ctx.fillStyle = '#2a1c14';
    ctx.fillRect(barX, barY, barW, 6);
    const ratio = Math.max(0.08, Math.min(1, cremaMm / 8.5));
    ctx.fillStyle = bean.cremaColor;
    ctx.fillRect(barX, barY, barW * ratio, 6);

    ctx.restore();
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D, L: ReturnType<typeof this.getLayout>): void {
    // Draw generated real specialty coffee bar photograph with cover-fit framing
    if (this.backdropLoaded && this.backdropImg && this.backdropImg.naturalWidth > 0) {
      const img = this.backdropImg;
      const imgRatio = img.naturalWidth / img.naturalHeight;
      const canvasRatio = L.w / L.h;
      let drawW = L.w;
      let drawH = L.h;
      let drawX = 0;
      let drawY = 0;
      if (canvasRatio > imgRatio) {
        drawW = L.w;
        drawH = L.w / imgRatio;
        drawY = (L.h - drawH) * 0.42;
      } else {
        drawH = L.h;
        drawW = L.h * imgRatio;
        drawX = (L.w - drawW) * 0.5;
      }
      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      // Gentle warm cinematic shadow scrim so foreground steel machines pop sharply
      const scrim = ctx.createLinearGradient(0, 0, 0, L.counterY);
      scrim.addColorStop(0, 'rgba(18, 11, 7, 0.28)');
      scrim.addColorStop(0.55, 'rgba(22, 13, 8, 0.14)');
      scrim.addColorStop(1, 'rgba(18, 10, 6, 0.44)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, L.w, L.counterY);

      // Subtle side vignette framing the coffee bar focus zone
      const rad = ctx.createRadialGradient(
        L.w * 0.5,
        L.counterY * 0.56,
        L.w * 0.16,
        L.w * 0.5,
        L.counterY * 0.56,
        L.w * 0.72
      );
      rad.addColorStop(0, 'rgba(255, 204, 128, 0.05)');
      rad.addColorStop(1, 'rgba(16, 10, 6, 0.48)');
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, L.w, L.counterY);
    } else {
      // Fallback warm cream subway tile wall before image finishes loading
      const wallGrad = ctx.createLinearGradient(0, 0, 0, L.counterY);
      wallGrad.addColorStop(0, '#2b1b14');
      wallGrad.addColorStop(0.35, '#e8dcc9');
      wallGrad.addColorStop(1, '#c8b69e');
      ctx.fillStyle = wallGrad;
      ctx.fillRect(0, 0, L.w, L.counterY);
    }

    // Floating warm golden dust motes drifting under café Edison lights
    for (const m of this.ambientMotes) {
      const mx = ((m.x + Math.sin(this.time * 0.35 + m.ph) * 0.012) % 1) * L.w;
      const my = ((m.y - ((this.time * m.sp) % 0.72) + 0.72) % 0.72) * L.h;
      const flicker = 0.16 + 0.14 * Math.sin(this.time * 1.4 + m.ph);
      ctx.fillStyle = `rgba(255, 226, 168, ${flicker.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawPendantLamps(
    ctx: CanvasRenderingContext2D,
    L: ReturnType<typeof this.getLayout>
  ): void {
    // Subtle dynamic warm light bloom reinforcing the hanging Edison bulbs in the bar photo
    const pulse = 0.92 + Math.sin(this.time * 1.8) * 0.08;
    const spots = [
      { x: L.grinderX, y: L.counterY - 210 * L.scale, r: 220 * L.scale },
      { x: L.machineX, y: L.counterY - 215 * L.scale, r: 250 * L.scale },
    ];
    for (const sp of spots) {
      const glow = ctx.createRadialGradient(sp.x, sp.y, 10, sp.x, sp.y + 40 * L.scale, sp.r);
      glow.addColorStop(0, `rgba(255, 206, 122, ${(0.14 * pulse).toFixed(3)})`);
      glow.addColorStop(0.55, `rgba(245, 166, 66, ${(0.05 * pulse).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(245, 166, 66, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y + 40 * L.scale, sp.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawShelfAndMenu(
    _ctx: CanvasRenderingContext2D,
    _L: ReturnType<typeof this.getLayout>
  ): void {
    // Real walnut shelves, coffee jars, bags, and chalkboard menu are now rendered cleanly
    // inside the specialty cafe bar backdrop photograph for zero duplication.
  }

  private drawCustomerPass(
    ctx: CanvasRenderingContext2D,
    L: ReturnType<typeof this.getLayout>
  ): void {
    if (this.mode === 'TITLE_MENU' || !L.hasSideCustomer) return;
    const s = Math.min(L.scale * 0.85, 1.15);
    const slideOffset = (1 - this.customerEnterProgress) * 120 * s;
    const cx = Math.min(L.w - 74 * s, L.customerX) + slideOffset;
    const baseY = L.counterY - 10 * s;

    // Pass window arch frame
    ctx.fillStyle = '#3b2419';
    ctx.fillRect(cx - 56 * s, baseY - 170 * s, 112 * s, 170 * s);
    ctx.fillStyle = '#231610';
    ctx.fillRect(cx - 48 * s, baseY - 162 * s, 96 * s, 162 * s);

    // Friendly pixel-style customer character
    const bob = Math.sin(this.time * (this.customerMood === 'impatient' ? 8 : 2.5)) * 2.5 * s;
    const headY = baseY - 96 * s + bob;

    // Shoulders
    const shirtColor =
      this.orderIndex % 3 === 0 ? '#3f6212' : this.orderIndex % 3 === 1 ? '#1e40af' : '#9a3412';
    ctx.fillStyle = shirtColor;
    ctx.beginPath();
    ctx.roundRect(cx - 32 * s, headY + 26 * s, 64 * s, 56 * s, 10 * s);
    ctx.fill();

    // Head
    ctx.fillStyle = '#eab68c';
    ctx.beginPath();
    ctx.roundRect(cx - 22 * s, headY - 22 * s, 44 * s, 46 * s, 10 * s);
    ctx.fill();

    // Hair
    ctx.fillStyle = this.orderIndex % 2 === 0 ? '#2b1b14' : '#4a2e1f';
    ctx.beginPath();
    ctx.roundRect(cx - 24 * s, headY - 28 * s, 48 * s, 18 * s, [10 * s, 10 * s, 2 * s, 2 * s]);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#1a110d';
    ctx.fillRect(cx - 11 * s, headY - 2 * s, 5 * s, 5 * s);
    ctx.fillRect(cx + 6 * s, headY - 2 * s, 5 * s, 5 * s);

    // Mouth based on patience mood
    ctx.strokeStyle = '#4a2515';
    ctx.lineWidth = Math.max(2, 2.2 * s);
    ctx.beginPath();
    if (this.customerMood === 'happy') {
      ctx.arc(cx, headY + 7 * s, 7 * s, 0.15 * Math.PI, 0.85 * Math.PI);
    } else if (this.customerMood === 'neutral') {
      ctx.moveTo(cx - 7 * s, headY + 12 * s);
      ctx.lineTo(cx + 7 * s, headY + 12 * s);
    } else {
      ctx.arc(cx, headY + 18 * s, 7 * s, 1.15 * Math.PI, 1.85 * Math.PI);
    }
    ctx.stroke();

    // Patience bar above customer head
    const pRatio = Math.max(0, Math.min(1, this.patienceLeft / this.recipe.patienceMax));
    const barW = 76 * s;
    const barH = 8 * s;
    ctx.fillStyle = '#1a110d';
    ctx.fillRect(cx - barW / 2, baseY - 150 * s, barW, barH);
    ctx.fillStyle = pRatio > 0.5 ? '#10b981' : pRatio > 0.25 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(cx - barW / 2 + 1, baseY - 150 * s + 1, (barW - 2) * pRatio, barH - 2);

    ctx.fillStyle = '#e7dfd4';
    ctx.font = `700 ${Math.max(10, Math.round(11 * s))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(this.customerName, cx, baseY - 130 * s);
  }

  private drawCounter(ctx: CanvasRenderingContext2D, L: ReturnType<typeof this.getLayout>): void {
    const s = L.scale;

    // Grounded soft shadow where back wall meets walnut bar slab
    const wallSeam = ctx.createLinearGradient(0, L.counterY - 18 * s, 0, L.counterY);
    wallSeam.addColorStop(0, 'rgba(0, 0, 0, 0)');
    wallSeam.addColorStop(1, 'rgba(12, 7, 4, 0.58)');
    ctx.fillStyle = wallSeam;
    ctx.fillRect(0, L.counterY - 18 * s, L.w, 18 * s);

    // Thick walnut butcher-block countertop with woodgrain highlights
    const topGrad = ctx.createLinearGradient(0, L.counterY, 0, L.counterY + 26 * s);
    topGrad.addColorStop(0, '#8d5b3a');
    topGrad.addColorStop(0.18, '#6e4226');
    topGrad.addColorStop(0.75, '#4b2a17');
    topGrad.addColorStop(1, '#2b160c');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, L.counterY, L.w, 26 * s);

    // Subtle horizontal woodgrain lines
    ctx.fillStyle = 'rgba(255, 224, 188, 0.08)';
    for (let i = 0; i < 6; i++) {
      const gx = ((i * 237) % Math.max(100, L.w));
      ctx.fillRect(gx, L.counterY + (3 + (i % 3) * 5) * s, 140 * s, 1.5 * s);
    }

    // Specular polished front lip rim
    ctx.fillStyle = 'rgba(255, 226, 184, 0.28)';
    ctx.fillRect(0, L.counterY, L.w, 2.5 * s);

    // Lower matte espresso bar front panel with slatted wood ribs
    const panelGrad = ctx.createLinearGradient(0, L.counterY + 26 * s, 0, L.h);
    panelGrad.addColorStop(0, '#22140d');
    panelGrad.addColorStop(0.35, '#1a0f0a');
    panelGrad.addColorStop(1, '#100906');
    ctx.fillStyle = panelGrad;
    ctx.fillRect(0, L.counterY + 26 * s, L.w, L.h - L.counterY);

    ctx.fillStyle = 'rgba(255, 210, 165, 0.035)';
    const slatGap = 28 * s;
    for (let x = 0; x < L.w; x += slatGap) {
      ctx.fillRect(x, L.counterY + 28 * s, 4 * s, L.h - L.counterY);
    }

    // Subtle barista microfiber towel resting quietly on far left counter edge
    const twX = Math.max(24, L.grinderX - 135 * s);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.roundRect(twX - 2 * s, L.counterY - 3 * s, 56 * s, 7 * s, 3 * s);
    ctx.fill();
    ctx.fillStyle = '#bfb3a3';
    ctx.beginPath();
    ctx.roundRect(twX, L.counterY - 9 * s, 52 * s, 9 * s, 3 * s);
    ctx.fill();
    ctx.fillStyle = '#8b8072';
    ctx.fillRect(twX + 4 * s, L.counterY - 5 * s, 44 * s, 2 * s);
  }

  private drawGrinder(ctx: CanvasRenderingContext2D, L: ReturnType<typeof this.getLayout>): void {
    const s = L.scale;
    const gx = L.grinderX;
    const gy = L.grinderY;
    const vib = this.isGrinding ? Math.sin(this.time * 75) * 1.8 * s : 0;

    ctx.save();
    ctx.translate(gx + vib, 0);

    // Soft grounded ambient-occlusion shadow
    const ao = ctx.createRadialGradient(0, L.counterY - 2 * s, 8 * s, 0, L.counterY - 2 * s, 68 * s);
    ao.addColorStop(0, 'rgba(0,0,0,0.58)');
    ao.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ao;
    ctx.fillRect(-68 * s, L.counterY - 12 * s, 136 * s, 22 * s);

    // Hopper glass with realistic specular edge reflection
    const hopGrad = ctx.createLinearGradient(-34 * s, gy - 88 * s, 34 * s, gy - 16 * s);
    hopGrad.addColorStop(0, 'rgba(255, 250, 240, 0.42)');
    hopGrad.addColorStop(0.3, 'rgba(235, 240, 245, 0.16)');
    hopGrad.addColorStop(0.85, 'rgba(180, 190, 200, 0.22)');
    hopGrad.addColorStop(1, 'rgba(255, 250, 240, 0.36)');
    ctx.fillStyle = hopGrad;
    ctx.beginPath();
    ctx.roundRect(-34 * s, gy - 88 * s, 68 * s, 72 * s, [8 * s, 8 * s, 18 * s, 18 * s]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 248, 232, 0.55)';
    ctx.lineWidth = Math.max(1.5, 2 * s);
    ctx.stroke();

    // Coffee beans inside hopper reflecting selected Medium Roast bean variant
    const bean = getBeanProfile(this.beanId);
    const beanH = 44 * s * this.beanHopperLevel;
    ctx.fillStyle = bean.beanColorDark;
    ctx.fillRect(-30 * s, gy - 18 * s - beanH, 60 * s, beanH);
    for (let i = 0; i < 16; i++) {
      const bx = -24 * s + ((i * 19) % 48) * s;
      const by = gy - 22 * s - ((i * 13) % Math.max(10, Math.round(beanH / s))) * s;
      const bounce = this.isGrinding ? Math.sin(this.time * 35 + i) * 2.5 * s : 0;
      ctx.fillStyle = i % 2 === 0 ? bean.beanColorLight : bean.beanColorDark;
      ctx.beginPath();
      ctx.ellipse(bx, by + bounce, 4.5 * s, 3 * s, 0.4 * i, 0, Math.PI * 2);
      ctx.fill();
    }

    // Specular streak on glass hopper
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.fillRect(-26 * s, gy - 82 * s, 6 * s, 54 * s);

    // Hopper lid
    ctx.fillStyle = '#1b1412';
    ctx.fillRect(-38 * s, gy - 94 * s, 76 * s, 9 * s);

    // Brushed brass collar
    const collarGrad = ctx.createLinearGradient(-28 * s, 0, 28 * s, 0);
    collarGrad.addColorStop(0, '#8f5f25');
    collarGrad.addColorStop(0.35, '#e2ac61');
    collarGrad.addColorStop(0.7, '#b57b33');
    collarGrad.addColorStop(1, '#7a4e1c');
    ctx.fillStyle = collarGrad;
    ctx.fillRect(-28 * s, gy - 16 * s, 56 * s, 10 * s);

    // Brushed gunmetal steel grinder chassis
    const bodyGrad = ctx.createLinearGradient(-42 * s, 0, 42 * s, 0);
    bodyGrad.addColorStop(0, '#1f1b18');
    bodyGrad.addColorStop(0.28, '#4a423d');
    bodyGrad.addColorStop(0.55, '#332c28');
    bodyGrad.addColorStop(1, '#1a1614');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.roundRect(-42 * s, gy - 6 * s, 84 * s, 128 * s, 8 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 235, 205, 0.14)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Chute
    ctx.fillStyle = '#9e978f';
    ctx.beginPath();
    ctx.moveTo(-14 * s, gy + 14 * s);
    ctx.lineTo(14 * s, gy + 14 * s);
    ctx.lineTo(10 * s, gy + 44 * s);
    ctx.lineTo(-10 * s, gy + 44 * s);
    ctx.closePath();
    ctx.fill();

    // Active status LED on grinder
    ctx.fillStyle = this.isGrinding ? '#f59e0b' : '#4a413b';
    ctx.fillRect(-6 * s, gy + 2 * s, 12 * s, 6 * s);

    // Portafilter is now drawn smoothly as an animated traveling object in drawMovingPortafilter()

    // Small pedestal base
    ctx.fillStyle = '#241e1b';
    ctx.fillRect(-46 * s, L.counterY - 12 * s, 92 * s, 12 * s);

    // Label plate showing grinder + active Medium Roast bean variant
    ctx.fillStyle = '#d9cbb8';
    ctx.font = `700 ${Math.max(9, Math.round(10 * s))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('GRINDER', 0, L.counterY - 29 * s);
    ctx.fillStyle = '#f59e0b';
    ctx.font = `700 ${Math.max(7.5, Math.round(8.2 * s))}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(bean.shortName, 0, L.counterY - 18 * s);

    ctx.restore();
  }

  private drawTamperStation(
    ctx: CanvasRenderingContext2D,
    L: ReturnType<typeof this.getLayout>
  ): void {
    const s = L.scale;
    const tx = L.tamperX;
    const cy = L.counterY;

    // Rubber mat
    ctx.fillStyle = '#1f1b19';
    ctx.beginPath();
    ctx.roundRect(tx - 54 * s, cy - 10 * s, 108 * s, 12 * s, 4 * s);
    ctx.fill();

    // Portafilter is now drawn smoothly as an animated traveling object in drawMovingPortafilter()

    // Tamper tool (presses down smoothly on click!)
    const pressOffset = this.tampAnim * 28 * s;
    const hoverBob = this.step === 'TAMP' ? Math.sin(this.time * 5) * 3 * s : 0;
    const baseY =
      this.step === 'TAMP'
        ? cy - 68 * s + pressOffset + hoverBob
        : cy - 12 * s - this.tampAnim * 6 * s;

    // Steel tamper puck base
    ctx.fillStyle = this.tampFlash > 0.2 ? '#fff4d4' : '#d8d2c8';
    ctx.fillRect(tx - 20 * s, baseY - 12 * s, 40 * s, 12 * s);
    // Walnut wood handle
    ctx.fillStyle = '#7c4322';
    ctx.beginPath();
    ctx.roundRect(tx - 12 * s, baseY - 52 * s, 24 * s, 40 * s, 9 * s);
    ctx.fill();
    ctx.fillStyle = '#a05a30';
    ctx.beginPath();
    ctx.roundRect(tx - 10 * s, baseY - 50 * s, 8 * s, 32 * s, 4 * s);
    ctx.fill();

    // Label
    ctx.fillStyle = '#4a2e1f';
    ctx.font = `700 ${Math.max(9, Math.round(10 * s))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('TAMP', tx, cy + 15 * s);
  }

  private drawEspressoMachine(
    ctx: CanvasRenderingContext2D,
    L: ReturnType<typeof this.getLayout>
  ): void {
    const s = L.scale;
    const M = this.getMachineMetrics(L);
    const mx = L.machineX;
    const mw = M.spriteW; // 198 * s
    const topY = M.spriteY; // counterY - 228 * s
    const baseY = L.counterY;
    const vib = this.isPumping ? Math.sin(this.time * 62) * 0.65 * s : 0;

    ctx.save();
    ctx.translate(vib, 0);

    // Grounded contact shadow beneath the front-facing espresso machine
    const ao = ctx.createRadialGradient(mx, baseY + 2 * s, 18 * s, mx, baseY + 2 * s, 126 * s);
    ao.addColorStop(0, 'rgba(0,0,0,0.62)');
    ao.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ao;
    ctx.fillRect(mx - 126 * s, baseY - 10 * s, 252 * s, 22 * s);

    // 1. Top cup warmer rail & two ceramic espresso cups pre-heating
    const railTop = topY + 2 * s;
    ctx.fillStyle = '#1b1412';
    ctx.fillRect(mx - mw * 0.42, railTop, mw * 0.84, 4 * s);
    ctx.strokeStyle = '#d6d0c7';
    ctx.lineWidth = Math.max(1.2, 2.2 * s);
    ctx.beginPath();
    ctx.moveTo(mx - mw * 0.42, railTop + 16 * s);
    ctx.lineTo(mx - mw * 0.42, railTop);
    ctx.lineTo(mx + mw * 0.42, railTop);
    ctx.lineTo(mx + mw * 0.42, railTop + 16 * s);
    ctx.stroke();

    for (const off of [-0.24, -0.02, 0.20]) {
      const cx = mx + mw * off;
      ctx.fillStyle = '#f5efe6';
      ctx.beginPath();
      ctx.roundRect(cx - 11 * s, railTop + 14 * s - 12 * s, 22 * s, 16 * s, [2 * s, 2 * s, 5 * s, 5 * s]);
      ctx.fill();
      ctx.fillStyle = '#d9cfc2';
      ctx.fillRect(cx - 11 * s, railTop + 2 * s, 22 * s, 2.5 * s);
    }

    // 2. Main straight-on body shell (Copper / Burnt-orange retro side pillars)
    const bodyTop = topY + 18 * s;
    const bodyH = baseY - bodyTop;
    const leftX = mx - mw * 0.48;
    const bodyW = mw * 0.96;

    const copperGrad = ctx.createLinearGradient(leftX, 0, leftX + bodyW, 0);
    copperGrad.addColorStop(0, '#9e4618');
    copperGrad.addColorStop(0.10, '#e37e37');
    copperGrad.addColorStop(0.18, '#b8551f');
    copperGrad.addColorStop(0.82, '#b8551f');
    copperGrad.addColorStop(0.90, '#e37e37');
    copperGrad.addColorStop(1, '#8c3c13');
    ctx.fillStyle = copperGrad;
    ctx.beginPath();
    ctx.roundRect(leftX, bodyTop, bodyW, bodyH - 8 * s, [10 * s, 10 * s, 4 * s, 4 * s]);
    ctx.fill();
    ctx.strokeStyle = '#24150e';
    ctx.lineWidth = Math.max(1.2, 2 * s);
    ctx.stroke();

    // 3. Recessed brushed dark espresso backplate (high contrast behind golden espresso stream & cup!)
    const recessX = mx - mw * 0.34;
    const recessW = mw * 0.68;
    const recessTop = bodyTop + 72 * s;
    const recessH = baseY - 26 * s - recessTop;
    const backGrad = ctx.createLinearGradient(recessX, recessTop, recessX, recessTop + recessH);
    backGrad.addColorStop(0, '#1e1612');
    backGrad.addColorStop(0.5, '#2b201b');
    backGrad.addColorStop(1, '#19120e');
    ctx.fillStyle = backGrad;
    ctx.fillRect(recessX, recessTop, recessW, recessH);
    ctx.strokeStyle = '#120d0a';
    ctx.lineWidth = Math.max(1, 1.5 * s);
    ctx.strokeRect(recessX, recessTop, recessW, recessH);

    // Subtle warm vertical chrome guide accents flanking the brewing niche
    ctx.fillStyle = 'rgba(235, 224, 210, 0.25)';
    ctx.fillRect(recessX + 1 * s, recessTop, 2 * s, recessH);
    ctx.fillRect(recessX + recessW - 3 * s, recessTop, 2 * s, recessH);

    // Shot illumination glow inside niche when brewing or on Title Screen
    if (this.isPumping || this.mode === 'TITLE_MENU') {
      const brewGlow = ctx.createRadialGradient(
        M.spoutX,
        M.spoutY + 12 * s,
        4 * s,
        M.spoutX,
        M.spoutY + 34 * s,
        62 * s
      );
      brewGlow.addColorStop(0, 'rgba(255, 216, 138, 0.38)');
      brewGlow.addColorStop(0.55, 'rgba(245, 166, 66, 0.14)');
      brewGlow.addColorStop(1, 'rgba(245, 166, 66, 0)');
      ctx.fillStyle = brewGlow;
      ctx.fillRect(recessX, recessTop, recessW, recessH);
    }

    // 4. Upper cream retro front fascia panel
    const fasciaX = leftX + 6 * s;
    const fasciaW = bodyW - 12 * s;
    const fasciaY = bodyTop + 6 * s;
    const fasciaH = 66 * s;
    const creamGrad = ctx.createLinearGradient(0, fasciaY, 0, fasciaY + fasciaH);
    creamGrad.addColorStop(0, '#f0e7da');
    creamGrad.addColorStop(0.65, '#dcd0bd');
    creamGrad.addColorStop(1, '#bfb19d');
    ctx.fillStyle = creamGrad;
    ctx.beginPath();
    ctx.roundRect(fasciaX, fasciaY, fasciaW, fasciaH, [7 * s, 7 * s, 4 * s, 4 * s]);
    ctx.fill();
    ctx.strokeStyle = '#5c493a';
    ctx.lineWidth = Math.max(1, 1.5 * s);
    ctx.stroke();

    // Dark walnut lower bezel strip under cream fascia
    ctx.fillStyle = '#3b2419';
    ctx.fillRect(fasciaX + 1 * s, fasciaY + fasciaH - 10 * s, fasciaW - 2 * s, 10 * s);

    // 5. Left Analog Gauge: Steam Boiler (steady ~1.2 bar)
    const gR = 17 * s;
    const gY = fasciaY + 29 * s;
    this.drawAnalogGauge(ctx, mx - mw * 0.28, gY, gR, 0.62, '#10b981', 'STEAM', s);

    // 6. Right Analog Gauge: Live Extraction Pump Pressure (0..12 bar)
    const pumpNorm = Math.max(0, Math.min(1, this.pressureBar / 12));
    this.drawAnalogGauge(ctx, mx + mw * 0.28, gY, gR, pumpNorm, '#f59e0b', 'BAR', s);

    // 7. Center digital shot LCD (pressure bar + live real-time seconds)
    const lcdW = 58 * s;
    const lcdH = 26 * s;
    const lcdX = mx - lcdW / 2;
    const lcdY = fasciaY + 14 * s;
    ctx.fillStyle = '#0e1d15';
    ctx.beginPath();
    ctx.roundRect(lcdX, lcdY, lcdW, lcdH, 4 * s);
    ctx.fill();
    ctx.strokeStyle = this.isPumping ? '#10b981' : '#574a3e';
    ctx.lineWidth = Math.max(1, 1.4 * s);
    ctx.stroke();

    ctx.fillStyle = this.isPumping ? '#6ee7b7' : '#7ea893';
    ctx.font = `700 ${Math.max(8, Math.round(9.5 * s))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(`${this.pressureBar.toFixed(1)}b`, mx, lcdY + 11 * s);
    ctx.fillStyle = this.isPumping ? '#fde68a' : '#8da398';
    ctx.font = `600 ${Math.max(7, Math.round(8 * s))}px "JetBrains Mono", monospace`;
    ctx.fillText(`${Math.floor(this.shotElapsedReal)} dtk`, mx, lcdY + 22 * s);

    // Brew indicator LED dot on walnut strip
    ctx.fillStyle = this.isPumping ? '#10b981' : this.isPurging ? '#38bdf8' : '#785a46';
    ctx.beginPath();
    ctx.arc(mx, fasciaY + fasciaH - 5 * s, 3 * s, 0, Math.PI * 2);
    ctx.fill();

    // Small engraved vintage badge above LED
    ctx.fillStyle = '#c9b396';
    ctx.font = `700 ${Math.max(6, Math.round(6.8 * s))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('MASNUR E61', mx, fasciaY + 48 * s);

    // 8. Centered Chrome E61 Grouphead
    const ghY = fasciaY + fasciaH;
    const ghGrad = ctx.createLinearGradient(mx - 26 * s, 0, mx + 26 * s, 0);
    ghGrad.addColorStop(0, '#6e6a64');
    ghGrad.addColorStop(0.32, '#f2ede4');
    ghGrad.addColorStop(0.68, '#a6a098');
    ghGrad.addColorStop(1, '#4f4a45');
    ctx.fillStyle = ghGrad;
    ctx.beginPath();
    ctx.roundRect(mx - 26 * s, ghY, 52 * s, 22 * s, [2 * s, 2 * s, 6 * s, 6 * s]);
    ctx.fill();
    ctx.strokeStyle = '#2d2823';
    ctx.lineWidth = Math.max(1, 1.3 * s);
    ctx.stroke();

    // Brass group collar accent
    ctx.fillStyle = '#d49a4c';
    ctx.fillRect(mx - 26 * s, ghY + 3 * s, 52 * s, 3 * s);

    // Show shower screen underside briefly when portafilter is NOT locked in
    const portaLockedHere =
      this.mode === 'TITLE_MENU' ||
      (this.portaStation === 'MACHINE' && this.portaMoveT >= 1);

    if (portaLockedHere) {
      // Straight-on orthographic locked portafilter pointing toward viewer!
      const pfGrad = ctx.createLinearGradient(mx - 22 * s, 0, mx + 22 * s, 0);
      pfGrad.addColorStop(0, '#6e6a64');
      pfGrad.addColorStop(0.35, '#f4efe7');
      pfGrad.addColorStop(1, '#5d5751');
      ctx.fillStyle = pfGrad;
      ctx.beginPath();
      ctx.roundRect(mx - 22 * s, ghY + 20 * s, 44 * s, 16 * s, [2 * s, 2 * s, 8 * s, 8 * s]);
      ctx.fill();
      ctx.strokeStyle = '#2a241f';
      ctx.stroke();

      // Chrome double spout tip right at M.spoutY
      ctx.fillStyle = '#c9c3ba';
      ctx.fillRect(mx - 6 * s, ghY + 35 * s, 12 * s, 7 * s);
      ctx.fillStyle = '#403933';
      ctx.fillRect(mx - 5 * s, ghY + 41 * s, 10 * s, 2 * s);

      // Front-facing foreshortened walnut portafilter handle pointing straight out
      ctx.fillStyle = '#1f120b';
      ctx.beginPath();
      ctx.arc(mx, ghY + 30 * s, 8.2 * s, 0, Math.PI * 2);
      ctx.fill();
      const knobGrad = ctx.createRadialGradient(mx - 2.5 * s, ghY + 27 * s, 1, mx, ghY + 30 * s, 8 * s);
      knobGrad.addColorStop(0, '#a66238');
      knobGrad.addColorStop(0.65, '#66361b');
      knobGrad.addColorStop(1, '#3b1d0d');
      ctx.fillStyle = knobGrad;
      ctx.beginPath();
      ctx.arc(mx, ghY + 30 * s, 7.2 * s, 0, Math.PI * 2);
      ctx.fill();
      // Tiny brass end-cap highlight
      ctx.fillStyle = 'rgba(255, 224, 178, 0.45)';
      ctx.beginPath();
      ctx.arc(mx - 2 * s, ghY + 27.5 * s, 2 * s, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Exposed dark brass/steel shower screen ready for purge or lock
      ctx.fillStyle = '#38322c';
      ctx.fillRect(mx - 19 * s, ghY + 21 * s, 38 * s, 4 * s);
    }

    // 9. Wide slotted brushed-chrome drip tray & heavy walnut base plinth
    const trayTop = M.trayY;
    const trayH = 18 * s;
    const trayGrad = ctx.createLinearGradient(0, trayTop, 0, trayTop + trayH);
    trayGrad.addColorStop(0, '#eae4db');
    trayGrad.addColorStop(0.35, '#bab3a9');
    trayGrad.addColorStop(1, '#7a746c');
    ctx.fillStyle = trayGrad;
    ctx.fillRect(leftX + 4 * s, trayTop, bodyW - 8 * s, trayH);
    ctx.strokeStyle = '#3b3631';
    ctx.lineWidth = Math.max(1, 1.3 * s);
    ctx.strokeRect(leftX + 4 * s, trayTop, bodyW - 8 * s, trayH);

    // Drainage slots on front edge of drip tray
    ctx.fillStyle = '#2d2723';
    for (let i = -5; i <= 5; i++) {
      ctx.fillRect(mx + i * 13 * s - 3.5 * s, trayTop + 3 * s, 7 * s, 2.5 * s);
    }

    // Heavy walnut base plinth + rubber feet
    ctx.fillStyle = '#3d2417';
    ctx.fillRect(leftX - 2 * s, baseY - 8 * s, bodyW + 4 * s, 8 * s);
    ctx.fillStyle = '#1b1411';
    ctx.fillRect(leftX + 6 * s, baseY - 2 * s, 18 * s, 4 * s);
    ctx.fillRect(leftX + bodyW - 24 * s, baseY - 2 * s, 18 * s, 4 * s);

    ctx.restore();
  }

  private drawAnalogGauge(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    norm: number,
    accent: string,
    label: string,
    s: number
  ): void {
    // Chrome bezel ring
    ctx.fillStyle = '#c8c2b8';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a322b';
    ctx.lineWidth = Math.max(1, 1.2 * s);
    ctx.stroke();

    // Ivory retro dial face
    ctx.fillStyle = '#f8f2e8';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Sweet-spot green zone arc (8-10 bar area)
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.72)';
    ctx.lineWidth = Math.max(2, 3 * s);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, Math.PI * 1.48, Math.PI * 1.78);
    ctx.stroke();

    // Dial caption
    ctx.fillStyle = '#4a3d33';
    ctx.font = `700 ${Math.max(5.5, Math.round(6 * s))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + r * 0.62);

    // Animated needle
    const angle = Math.PI * 0.78 + Math.max(0, Math.min(1, norm)) * Math.PI * 1.44;
    ctx.strokeStyle = accent === '#f59e0b' ? '#b91c1c' : '#1f2937';
    ctx.lineWidth = Math.max(1.2, 1.8 * s);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(angle) * r * 0.78, cy + Math.sin(angle) * r * 0.78);
    ctx.stroke();

    ctx.fillStyle = '#261e19';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawKnockBox(
    ctx: CanvasRenderingContext2D,
    L: ReturnType<typeof this.getLayout>
  ): void {
    const s = L.scale;
    const x = L.knockX;
    const baseY = L.counterY;
    const bw = 54 * s;
    const bh = 42 * s;
    const active = this.step === 'KNOCK' && !this.knockDone;

    ctx.save();
    // Grounded contact shadow on walnut counter
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(x, baseY + 2 * s, bw * 0.56, 5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Active warm amber rim highlight
    if (active) {
      ctx.strokeStyle = `rgba(245, 158, 11, ${(0.55 + Math.sin(this.time * 8) * 0.25).toFixed(2)})`;
      ctx.lineWidth = Math.max(2, 3 * s);
      ctx.beginPath();
      ctx.roundRect(x - bw / 2 - 4 * s, baseY - bh - 4 * s, bw + 8 * s, bh + 6 * s, 6 * s);
      ctx.stroke();
    }

    // Brushed stainless steel knock box body
    const bodyGrad = ctx.createLinearGradient(x - bw / 2, 0, x + bw / 2, 0);
    bodyGrad.addColorStop(0, '#595550');
    bodyGrad.addColorStop(0.32, '#c8c2ba');
    bodyGrad.addColorStop(0.75, '#7e7872');
    bodyGrad.addColorStop(1, '#3d3a36');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.roundRect(x - bw / 2, baseY - bh, bw, bh, [3 * s, 3 * s, 5 * s, 5 * s]);
    ctx.fill();
    ctx.strokeStyle = '#26221e';
    ctx.lineWidth = Math.max(1, 1.3 * s);
    ctx.stroke();

    // Dark recessed interior top & spent espresso grounds
    ctx.fillStyle = '#1b130f';
    ctx.fillRect(x - bw / 2 + 4 * s, baseY - bh + 2 * s, bw - 8 * s, 10 * s);
    ctx.fillStyle = '#3d2113';
    ctx.fillRect(x - bw / 2 + 6 * s, baseY - bh + 5 * s, bw - 12 * s, 5 * s);

    // Thick rubber-coated knock bar across top
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.roundRect(x - bw / 2 - 2 * s, baseY - bh + 4 * s, bw + 4 * s, 7 * s, 3.5 * s);
    ctx.fill();
    ctx.fillStyle = '#3f3f46';
    ctx.fillRect(x - bw / 2 + 4 * s, baseY - bh + 5.2 * s, bw - 8 * s, 1.8 * s);

    // Label stamp
    ctx.fillStyle = 'rgba(28, 22, 18, 0.72)';
    ctx.font = `700 ${Math.max(7, Math.round(7.5 * s))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('KNOCK', x, baseY - 12 * s);
    ctx.restore();
  }

  private drawMilkSteamStation(
    ctx: CanvasRenderingContext2D,
    L: ReturnType<typeof this.getLayout>
  ): void {
    const s = L.scale;
    const x = L.steamX;
    const baseY = L.counterY;
    const M = this.getMachineMetrics(L);
    const active = this.step === 'STEAM';
    const isMilkRecipe = this.recipe.requiresMilk;
    const pw = 52 * s;
    const ph = 54 * s;
    const jugTop = baseY - ph;
    const vib = this.isSteaming ? Math.sin(this.time * 58) * 1.1 * s : 0;

    ctx.save();
    // Chrome articulated steam wand coming straight out of the right side of the front-facing machine
    const wandBaseX = M.spriteX + M.spriteW * 0.94;
    const wandBaseY = M.spriteY + M.spriteH * 0.44;
    const wandTipX = x - 8 * s + vib * 0.3;
    const wandTipY = this.isSteaming
      ? this.steamMode === 'AERATE'
        ? jugTop + 14 * s
        : jugTop + 28 * s
      : jugTop - 4 * s;

    ctx.strokeStyle = '#d6d0c7';
    ctx.lineWidth = Math.max(3, 5.5 * s);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(wandBaseX, wandBaseY);
    ctx.quadraticCurveTo(x - 16 * s, wandBaseY + 18 * s, wandTipX, wandTipY);
    ctx.stroke();
    ctx.strokeStyle = '#47423c';
    ctx.lineWidth = Math.max(1, 1.3 * s);
    ctx.stroke();

    // Rubber anti-burn wand sleeve
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = Math.max(4, 7 * s);
    ctx.beginPath();
    ctx.moveTo(wandBaseX + 12 * s, wandBaseY + 12 * s);
    ctx.lineTo(wandBaseX + 22 * s, wandBaseY + 24 * s);
    ctx.stroke();

    // Grounded shadow under milk pitcher
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(x, baseY + 2 * s, pw * 0.56, 5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dim slightly when current order is pure espresso so focal hierarchy stays razor sharp
    if (!isMilkRecipe && this.mode === 'PLAYING') {
      ctx.globalAlpha = 0.62;
    }

    // Active highlight halo during STEAM step
    if (active) {
      ctx.strokeStyle = `rgba(16, 185, 129, ${(0.55 + Math.sin(this.time * 8) * 0.25).toFixed(2)})`;
      ctx.lineWidth = Math.max(2, 3 * s);
      ctx.beginPath();
      ctx.roundRect(x - pw / 2 - 4 * s, jugTop - 4 * s, pw + 8 * s, ph + 6 * s, 8 * s);
      ctx.stroke();
    }

    // Pitcher handle (right side)
    ctx.strokeStyle = '#c4beb6';
    ctx.lineWidth = Math.max(3, 5 * s);
    ctx.beginPath();
    ctx.arc(x + pw / 2 - 1 * s, jugTop + ph * 0.52, 11 * s, -0.5 * Math.PI, 0.5 * Math.PI);
    ctx.stroke();

    // Stainless steel milk frothing pitcher body
    const jugGrad = ctx.createLinearGradient(x - pw / 2, 0, x + pw / 2, 0);
    jugGrad.addColorStop(0, '#6e6a64');
    jugGrad.addColorStop(0.28, '#f0ebe3');
    jugGrad.addColorStop(0.68, '#9f9991');
    jugGrad.addColorStop(1, '#4f4b46');
    ctx.fillStyle = jugGrad;
    ctx.beginPath();
    ctx.moveTo(x - pw * 0.44, jugTop);
    ctx.lineTo(x + pw * 0.44, jugTop);
    ctx.lineTo(x + pw * 0.52, baseY);
    ctx.lineTo(x - pw * 0.52, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2e2925';
    ctx.lineWidth = Math.max(1, 1.3 * s);
    ctx.stroke();

    // Visible milk surface & rising microfoam band inside pitcher rim
    const foamLift = Math.min(8 * s, (this.milkFoamPct / 45) * 8 * s);
    ctx.fillStyle = '#fbf7f0';
    ctx.beginPath();
    ctx.ellipse(x + vib * 0.25, jugTop + 2 * s - foamLift * 0.35, pw * 0.4, 4.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Swirling vortex ring while steaming!
    if (this.isSteaming) {
      ctx.strokeStyle = this.steamMode === 'AERATE' ? 'rgba(255,255,255,0.9)' : 'rgba(209,213,219,0.8)';
      ctx.lineWidth = Math.max(1, 1.6 * s);
      ctx.beginPath();
      ctx.ellipse(
        x + Math.sin(this.time * 16) * 4 * s,
        jugTop + 2 * s - foamLift * 0.35,
        pw * 0.2,
        2.2 * s,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }

    // Live thermometer badge mounted on pitcher front during milk drinks
    if (isMilkRecipe || active) {
      const tw = 38 * s;
      const th = 15 * s;
      const tx = x - tw / 2;
      const ty = baseY - ph * 0.56;
      const tempColor =
        this.milkTempC > 70
          ? '#f87171'
          : Math.abs(this.milkTempC - this.recipe.targetMilkTempC) <= 4
          ? '#6ee7b7'
          : '#f5efe6';

      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.roundRect(tx, ty, tw, th, 3 * s);
      ctx.fill();
      ctx.strokeStyle = active ? '#10b981' : '#52525b';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = tempColor;
      ctx.font = `700 ${Math.max(8, Math.round(9 * s))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(this.milkTempC)}°C`, x, ty + th - 4 * s);
    }

    ctx.restore();
  }

  private getPortaPos(
    station: 'GRIND' | 'TAMP' | 'MACHINE' | 'KNOCK',
    L: ReturnType<typeof this.getLayout>,
    M: ReturnType<typeof this.getMachineMetrics>
  ) {
    const s = L.scale;
    if (station === 'KNOCK') {
      return { x: L.knockX, y: L.counterY - 58 * s + this.knockAnim * 18 * s };
    }
    if (station === 'GRIND') {
      return { x: L.grinderX, y: L.grinderY + 74 * s };
    }
    if (station === 'TAMP') {
      return { x: L.tamperX, y: L.counterY - 31 * s };
    }
    return { x: M.spoutX, y: M.spoutY - 19 * s };
  }

  private drawMovingPortafilter(
    ctx: CanvasRenderingContext2D,
    L: ReturnType<typeof this.getLayout>
  ): void {
    const s = L.scale;
    const M = this.getMachineMetrics(L);

    // On Title Screen, the attached espresso machine sprite already shows its portafilter locked in
    if (this.mode === 'TITLE_MENU') return;

    // Once settled cleanly in the machine grouphead, hide duplicate overlay since the sprite has one built-in
    if (this.portaStation === 'MACHINE' && this.portaMoveT >= 1) return;

    const from = this.getPortaPos(this.portaFromStation, L, M);
    const to = this.getPortaPos(this.portaStation, L, M);
    const rawT = this.portaMoveT;
    // Smooth ease-in-out cubic with graceful upward carry arc
    const ease = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
    const arcLift = rawT < 1 ? Math.sin(rawT * Math.PI) * 58 * s : 0;

    const px = from.x + (to.x - from.x) * ease;
    const py =
      from.y +
      (to.y - from.y) * ease -
      arcLift +
      (this.portaStation === 'TAMP' && rawT >= 1 ? this.tampAnim * 2.5 * s : 0);
    const knockFlip = this.portaStation === 'KNOCK' && rawT >= 1 ? Math.PI : 0;
    const tilt =
      knockFlip !== 0
        ? knockFlip + Math.sin(this.knockAnim * Math.PI) * 0.25
        : rawT < 1
        ? Math.sin(rawT * Math.PI) * (to.x > from.x ? -0.14 : 0.14)
        : 0;
    const vib = this.isGrinding && this.portaStation === 'GRIND' ? Math.sin(this.time * 75) * 1.6 * s : 0;

    ctx.save();
    ctx.translate(px + vib, py);
    ctx.rotate(tilt);

    // Subtle flying drop shadow while portafilter is lifted between stations
    if (rawT < 1) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(0, arcLift + 26 * s, 22 * s, 5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Walnut wood handle
    ctx.fillStyle = '#5c3119';
    ctx.beginPath();
    ctx.roundRect(20 * s, 4 * s, 44 * s, 10 * s, [2 * s, 5 * s, 5 * s, 2 * s]);
    ctx.fill();
    ctx.fillStyle = '#8b5230';
    ctx.fillRect(24 * s, 5.5 * s, 36 * s, 3 * s);

    // Brushed steel portafilter basket
    const basketGrad = ctx.createLinearGradient(-24 * s, 0, 24 * s, 0);
    basketGrad.addColorStop(0, '#9a938b');
    basketGrad.addColorStop(0.35, '#ebe4db');
    basketGrad.addColorStop(1, '#7d7770');
    ctx.fillStyle = basketGrad;
    ctx.beginPath();
    ctx.roundRect(-24 * s, 0, 48 * s, 20 * s, [3 * s, 3 * s, 9 * s, 9 * s]);
    ctx.fill();
    ctx.strokeStyle = '#38322c';
    ctx.lineWidth = Math.max(1, 1.4 * s);
    ctx.stroke();

    // Fresh ground coffee mound (flattens during tamp into a neat dark puck!)
    if (this.doseGrams > 0.2) {
      const baseH = Math.min(24 * s, (this.doseGrams / this.recipe.targetDose) * 18 * s);
      const moundH = this.tampDone
        ? 3.5 * s
        : this.portaStation === 'TAMP'
        ? Math.max(3.5 * s, baseH * (1 - this.tampAnim * 0.8))
        : baseH;
      const bean = getBeanProfile(this.beanId);
      ctx.fillStyle = this.tampDone ? bean.beanColorDark : bean.beanColorLight;
      ctx.beginPath();
      ctx.moveTo(-21 * s, 0);
      ctx.quadraticCurveTo(0, -moundH, 21 * s, 0);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  private drawDigitalScaleAndCup(
    ctx: CanvasRenderingContext2D,
    L: ReturnType<typeof this.getLayout>
  ): void {
    const s = L.scale;
    const M = this.getMachineMetrics(L);
    const cx = M.spoutX;
    const trayY = M.trayY;

    // Low-profile digital espresso scale sitting flush on the machine's silver drip tray
    const sw = 74 * s;
    const sh = 15 * s;
    const scaleTop = trayY - sh;
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.roundRect(cx - sw / 2 - 2 * s, trayY - 2 * s, sw + 4 * s, 5 * s, 2 * s);
    ctx.fill();

    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.roundRect(cx - sw / 2, scaleTop, sw, sh, 3 * s);
    ctx.fill();
    ctx.strokeStyle = '#3f3f46';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Scale LCD face
    const flashBg = this.scaleFlash > 0.25 ? '#20452e' : '#0b1c12';
    ctx.fillStyle = flashBg;
    ctx.fillRect(cx - sw / 2 + 5 * s, scaleTop + 3 * s, sw - 10 * s, sh - 6 * s);

    // Phosphor green weight reading on scale
    const displayNum =
      this.mode === 'TITLE_MENU'
        ? 36.0
        : this.isTared || this.step === 'EXTRACT' || this.step === 'SERVE'
        ? this.yieldGrams
        : this.doseGrams;

    ctx.fillStyle = '#6ee7b7';
    ctx.font = `700 ${Math.max(8, Math.round(9 * s))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(`${displayNum.toFixed(1)} g`, cx, scaleTop + sh - 4.5 * s);

    // Flowing rich espresso stream straight out of the centered chrome spout!
    const bean = getBeanProfile(this.beanId);
    const cupH = 34 * s;
    const cupW = 40 * s;
    const fillRatio =
      this.mode === 'TITLE_MENU'
        ? 0.78
        : Math.max(0, Math.min(1, this.yieldGrams / this.recipe.targetYield));

    if (this.isPurging) {
      // Brief clear hot-water flush straight from grouphead into drip tray
      const flushGrad = ctx.createLinearGradient(cx, M.spoutY, cx, trayY - 2 * s);
      flushGrad.addColorStop(0, 'rgba(235, 248, 255, 0.9)');
      flushGrad.addColorStop(1, 'rgba(180, 220, 240, 0.55)');
      ctx.fillStyle = flushGrad;
      ctx.fillRect(cx - 2.6 * s, M.spoutY, 5.2 * s, Math.max(8 * s, trayY - M.spoutY));
    } else if (!this.cupOnTable && this.isPumping && this.shotElapsedReal >= 1.6 && this.shotElapsedReal < 2.2) {
      // Glistening pre-infusion hanging dark drop forming at the spout tip
      const dropGrow = (this.shotElapsedReal - 1.6) / 0.6;
      ctx.fillStyle = bean.heartColor;
      ctx.beginPath();
      ctx.ellipse(cx, M.spoutY + (2 + dropGrow * 3.5) * s, (1.5 + dropGrow * 1.4) * s, (2 + dropGrow * 2) * s, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (!this.cupOnTable && ((this.isPumping && this.shotElapsedReal >= 2.2) || this.mode === 'TITLE_MENU')) {
      const targetSec = this.recipe.targetShotSec;
      const t = this.shotElapsedReal;
      const isBlonding = this.mode !== 'TITLE_MENU' && t >= targetSec - 2.0;
      const isEarly = this.mode !== 'TITLE_MENU' && t < 5.5;
      const topColor = isBlonding ? '#d6a154' : isEarly ? bean.heartColor : bean.bodyColor;
      const midColor = isBlonding ? '#e8c484' : isEarly ? bean.bodyColor : bean.cremaColor;
      const endColor = isBlonding ? '#f2d9a6' : bean.cremaColor;

      const flowW =
        this.mode === 'TITLE_MENU'
          ? 3.4 * s
          : isBlonding
          ? 4.4 * s
          : Math.max(2.1, (this.pressureBar / 9) * 3.9) * s;
      const wobble = Math.sin(this.time * 28) * 0.75 * s;
      const streamBottom = scaleTop - 3 * s - Math.max(0, (cupH - 10 * s) * fillRatio) + 2 * s;
      const streamGrad = ctx.createLinearGradient(cx, M.spoutY, cx, streamBottom);
      streamGrad.addColorStop(0, topColor);
      streamGrad.addColorStop(0.55, midColor);
      streamGrad.addColorStop(1, endColor);
      ctx.fillStyle = streamGrad;
      ctx.fillRect(cx - flowW / 2 + wobble * 0.35, M.spoutY, flowW, Math.max(6 * s, streamBottom - M.spoutY));

      // Subtle glossy highlight thread down the side of the honey-like espresso stream
      ctx.fillStyle = 'rgba(255, 240, 210, 0.38)';
      ctx.fillRect(cx - flowW * 0.25 + wobble * 0.35, M.spoutY + 2 * s, Math.max(0.8, flowW * 0.22), Math.max(4 * s, streamBottom - M.spoutY - 4 * s));
    }

    // Cup position: either sitting on digital scale OR arcing to rest neatly beside the machine!
    let cupX = cx;
    let cupBottom = scaleTop;
    let cupShadowAlpha = 0;

    if (this.cupOnTable) {
      const landX = L.tamperX + (M.spriteX - L.tamperX) * 0.45;
      const landY = L.counterY + 2 * s;
      const t = this.cupPlaceT;
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const arc = Math.sin(t * Math.PI) * 52 * s;
      cupX = cx + (landX - cx) * ease;
      cupBottom = scaleTop + (landY - scaleTop) * ease - arc;
      cupShadowAlpha = 0.28 + 0.22 * ease;

      // Grounded shadow on walnut bar table as cup approaches touchdown
      ctx.fillStyle = `rgba(0,0,0,${cupShadowAlpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(cupX, landY - 1 * s, (16 + 4 * ease) * s, 4 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const cupTop = cupBottom - cupH;

    // Ceramic Espresso / Latte Cup
    ctx.strokeStyle = '#f2ebe0';
    ctx.lineWidth = Math.max(2.2, 3.6 * s);
    ctx.beginPath();
    ctx.arc(cupX + cupW / 2 - 1 * s, cupBottom - cupH * 0.48, 8 * s, -0.5 * Math.PI, 0.5 * Math.PI);
    ctx.stroke();

    ctx.fillStyle = '#f5efe6';
    ctx.beginPath();
    ctx.roundRect(cupX - cupW / 2, cupTop, cupW, cupH, [2 * s, 2 * s, 11 * s, 11 * s]);
    ctx.fill();
    ctx.strokeStyle = '#cbbca8';
    ctx.lineWidth = Math.max(0.8, 1 * s);
    ctx.stroke();

    // High-clarity espresso cutaway showing heart -> body gradient + bean-specific crema thickness (mm)!
    const hasMilkPour = this.recipe.requiresMilk && this.cupOnTable;
    if (fillRatio > 0.02 || hasMilkPour) {
      const shownRatio = hasMilkPour ? 0.94 : fillRatio;
      const innerX = cupX - cupW / 2 + 4 * s;
      const innerW = cupW - 8 * s;
      const innerH = (cupH - 7 * s) * shownRatio;
      const innerBottom = cupBottom - 3 * s;
      const innerTop = innerBottom - innerH;

      const bodyGrad = ctx.createLinearGradient(0, innerTop, 0, innerBottom);
      bodyGrad.addColorStop(0, bean.bodyColor);
      bodyGrad.addColorStop(0.55, bean.heartColor);
      bodyGrad.addColorStop(1, '#160904');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.roundRect(innerX, innerTop, innerW, innerH, [2 * s, 2 * s, 8 * s, 8 * s]);
      ctx.fill();

      if (hasMilkPour) {
        const foamBand = Math.max(4 * s, Math.min(innerH * 0.55, (this.milkFoamPct / 50) * innerH * 0.65));
        ctx.fillStyle = '#f7f1e7';
        ctx.fillRect(innerX, innerTop, innerW, foamBand);
      } else {
        const liveMm = this.mode === 'TITLE_MENU' ? 4.4 * bean.cremaThicknessMult : this.computeLiveCremaMm(Math.round(this.shotElapsedReal));
        const cremaPx = Math.min(innerH * 0.44, Math.max(2.2 * s, (liveMm / 8.5) * 10.5 * s));
        const cremaGrad = ctx.createLinearGradient(0, innerTop, 0, innerTop + cremaPx);
        cremaGrad.addColorStop(0, bean.cremaColor);
        cremaGrad.addColorStop(1, bean.bodyColor);
        ctx.fillStyle = cremaGrad;
        ctx.fillRect(innerX, innerTop, innerW, cremaPx);

        // Delicate tiger-striping micro-flecks inside crema cap when extraction is well developed
        if (cremaPx > 3.2 * s && fillRatio > 0.25) {
          ctx.fillStyle = 'rgba(58, 25, 10, 0.35)';
          for (let i = 0; i < 4; i++) {
            const fx = innerX + (0.14 + i * 0.23) * innerW;
            ctx.fillRect(fx, innerTop + cremaPx * 0.35, 3.2 * s, Math.max(1, cremaPx * 0.22));
          }
        }
      }
    }

    // Cup rim highlight
    ctx.fillStyle = '#ded4c5';
    ctx.fillRect(cupX - cupW / 2, cupTop, cupW, 3 * s);
  }

  private drawStationGuides(
    ctx: CanvasRenderingContext2D,
    L: ReturnType<typeof this.getLayout>
  ): void {
    if (this.mode !== 'PLAYING' || this.nextOrderDelay > 0) return;
    const s = L.scale;

    // Dose mini progress gauge beside grinder while grinding
    const safeTop = 108;
    if (this.step === 'GRIND') {
      const barY = Math.max(safeTop + 18, L.grinderY - 122 * s);
      this.drawMiniTargetBar(
        ctx,
        L.grinderX,
        barY,
        Math.min(180, Math.max(112, 118 * s)),
        this.doseGrams,
        this.recipe.targetDose,
        this.recipe.doseTolPerfect,
        'DOSIS (g)'
      );
    }

    // Yield mini progress gauge above espresso machine while extracting
    if (this.step === 'EXTRACT' || this.step === 'TARE') {
      const barY = Math.max(safeTop + 18, L.counterY - 270 * s);
      this.drawMiniTargetBar(
        ctx,
        L.machineX,
        barY,
        Math.min(200, Math.max(132, 142 * s)),
        this.yieldGrams,
        this.recipe.targetYield,
        this.recipe.yieldTolPerfect,
        'HASIL SEDUH (g)'
      );
    }

    // Milk temperature & microfoam gauge above steam pitcher while steaming
    if (this.step === 'STEAM') {
      const barY = Math.max(safeTop + 18, L.counterY - 122 * s);
      this.drawMiniTargetBar(
        ctx,
        L.steamX,
        barY,
        Math.min(160, Math.max(106, 114 * s)),
        this.milkTempC,
        this.recipe.targetMilkTempC,
        3.5,
        `SUHU SUSU (°C) · BUSA ${Math.round(this.milkFoamPct)}%`
      );
    }

    // Subtle crisp floating arrow marker above active station
    let markerX = L.grinderX;
    let markerY = Math.max(safeTop - 4, L.grinderY - 146 * s);
    let label = 'TAHAN GILING';
    if (this.step === 'TAMP') {
      markerX = L.tamperX;
      markerY = Math.max(safeTop, L.counterY - 128 * s);
      label = 'KLIK TAMP';
    } else if (this.step === 'PURGE') {
      markerX = L.groupX;
      markerY = Math.max(safeTop, L.counterY - 154 * s);
      label = this.isPurging ? 'MEMBILAS…' : 'KLIK PURGE';
    } else if (this.step === 'TARE') {
      markerX = L.groupX;
      markerY = Math.max(safeTop, L.counterY - 124 * s);
      label = 'KLIK TARA';
    } else if (this.step === 'EXTRACT') {
      markerX = L.machineX;
      markerY = Math.max(safeTop - 4, L.counterY - 294 * s);
      label = this.isPumping ? 'STOP DI EMAS!' : 'KLIK POMPA';
    } else if (this.step === 'STEAM') {
      markerX = L.steamX;
      markerY = Math.max(safeTop, L.counterY - 148 * s);
      label = this.isSteaming ? 'STOP DI HIJAU!' : 'KLIK STEAM';
    } else if (this.step === 'KNOCK') {
      markerX = L.knockX;
      markerY = Math.max(safeTop, L.counterY - 102 * s);
      label = 'KLIK KNOCK BOX';
    } else if (this.step === 'SERVE') {
      markerX = L.groupX;
      markerY = Math.max(safeTop, L.counterY - 120 * s);
      label = 'SAJIKAN';
    }

    const bob = Math.sin(this.time * 7) * 3.5;
    ctx.fillStyle = '#f59e0b';
    ctx.font = `700 ${Math.max(11, Math.min(15, Math.round(11 * s)))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, markerX, markerY + bob);

    // Down triangle pointer
    ctx.beginPath();
    ctx.moveTo(markerX - 6 * s, markerY + 5 * s + bob);
    ctx.lineTo(markerX + 6 * s, markerY + 5 * s + bob);
    ctx.lineTo(markerX, markerY + 12 * s + bob);
    ctx.closePath();
    ctx.fill();
  }

  private drawMiniTargetBar(
    ctx: CanvasRenderingContext2D,
    cx: number,
    y: number,
    w: number,
    val: number,
    target: number,
    tolPerfect: number,
    caption: string
  ): void {
    const h = 14;
    const maxVal = target * 1.35;
    const fillRatio = Math.max(0, Math.min(1, val / maxVal));
    const minPerfect = Math.max(0, (target - tolPerfect) / maxVal);
    const maxPerfect = Math.min(1, (target + tolPerfect) / maxVal);

    // Dark recessed track
    ctx.fillStyle = '#18100c';
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, y, w, h, 4);
    ctx.fill();
    ctx.strokeStyle = '#6f5a4a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Target emerald zone
    ctx.fillStyle = 'rgba(16, 185, 129, 0.35)';
    ctx.fillRect(cx - w / 2 + minPerfect * w, y + 1, (maxPerfect - minPerfect) * w, h - 2);

    // Live fill
    const inSweet = Math.abs(val - target) <= tolPerfect;
    const over = val > target + tolPerfect;
    ctx.fillStyle = inSweet ? '#10b981' : over ? '#ef4444' : '#f59e0b';
    ctx.fillRect(cx - w / 2 + 2, y + 2, Math.max(0, fillRatio * (w - 4)), h - 4);

    // Target hairline marker
    const tX = cx - w / 2 + (target / maxVal) * w;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(tX - 1, y - 2, 2, h + 4);

    // Text label
    ctx.fillStyle = '#f5efe6';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${caption} ${val.toFixed(1)} / ${target.toFixed(1)}`, cx, y - 5);
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
      ctx.fillStyle = p.color;
      if (p.kind === 'steam') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(Math.round(p.x - p.size / 2), Math.round(p.y - p.size / 2), p.size, p.size);
      }
      ctx.restore();
    }
  }

  private drawFloatingTexts(
    ctx: CanvasRenderingContext2D,
    L: ReturnType<typeof this.getLayout>
  ): void {
    for (const ft of this.floatingTexts) {
      const alpha = 1 - ft.life / ft.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `700 ${Math.max(12, Math.round(14 * L.scale))}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#18100c';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }
}
