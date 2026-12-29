export type GameMode = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'ROUND_SUMMARY' | 'GAME_OVER';

export type PlayMode = 'SHIFT' | 'PRACTICE';

export type BrewStep = 'GRIND' | 'TAMP' | 'PURGE' | 'TARE' | 'EXTRACT' | 'STEAM' | 'KNOCK' | 'SERVE';

export type SteamMode = 'AERATE' | 'VORTEX';

export type BeanId = 'blend-ra' | 'robusta-full' | 'arabika-full';

export interface BeanProfile {
  id: BeanId;
  name: string;
  shortName: string;
  roastLabel: string;
  composition: string;
  shortDesc: string;
  beanColorLight: string;
  beanColorDark: string;
  heartColor: string;
  bodyColor: string;
  cremaColor: string;
  cremaThicknessMult: number; // 0.78 (Arabika delicate) .. 1.55 (Robusta thick)
  tasteBias: number; // slight natural character offset
  grindOffset: number;
}

export interface OrderRecipe {
  id: string;
  name: string;
  shortDesc: string;
  requiresMilk: boolean;
  targetDose: number; // grams of ground coffee
  doseTolPerfect: number;
  doseTolGood: number;
  targetYield: number; // grams of liquid espresso
  yieldTolPerfect: number;
  yieldTolGood: number;
  targetShotSec: number; // real-world extraction seconds (24-32s)
  idealGrindSize: number; // 1 (Paling Halus) .. 10 (Paling Kasar)
  extractionRateGps: number; // reference flow g/s at ideal grind
  targetMilkTempC: number; // ideal milk temperature (58-65C for milk drinks)
  targetFoamPct: number; // ideal microfoam ratio (12-40%)
  patienceMax: number; // seconds before customer leaves
  accentColor: string;
  cupFillColor: string;
  cremaColor: string;
}

export type AccuracyGrade = 'SEMPURNA' | 'BAGUS' | 'KURANG' | 'GAGAL';

export type TasteLabel = 'ASAM / ENCER' | 'SEIMBANG MANIS' | 'PAHIT / OVER';

export interface TasteDiagnosis {
  tasteBalance: number; // -100 (sour/under) .. 0 (sweet spot) .. +100 (bitter/over)
  tasteLabel: TasteLabel;
  beanName: string;
  roastLabel: string;
  cremaLabel: string;
  cremaThicknessMm: number;
  cremaColorHex: string;
  ratioText: string;
  shotSecondsActual: number;
  shotSecondsTarget: number;
  grindActual: number;
  grindIdeal: number;
  grindStatus: 'TERLALU HALUS' | 'IDEAL' | 'TERLALU KASAR';
  milkIncluded: boolean;
  milkTempActual?: number;
  milkTempTarget?: number;
  milkFoamActual?: number;
  milkFoamTarget?: number;
  milkStatus?: string;
  headline: string;
  advice: string[];
}

export interface CupEvaluation {
  orderName: string;
  doseActual: number;
  doseTarget: number;
  doseGrade: AccuracyGrade;
  yieldActual: number;
  yieldTarget: number;
  yieldGrade: AccuracyGrade;
  overallGrade: AccuracyGrade;
  pointsEarned: number;
  speedBonus: number;
  comboAfter: number;
  summaryText: string;
  diagnosis: TasteDiagnosis;
}

export interface HudSnapshot {
  mode: GameMode;
  playMode: PlayMode;
  step: BrewStep;
  stepHint: string;
  score: number;
  bestScore: number;
  combo: number;
  maxCombo: number;
  lives: number;
  maxLives: number;
  level: number;
  cupsServed: number;
  cupsPerfect: number;
  levelGoal: number;
  levelProgress: number;
  recipe: OrderRecipe;
  beanId: BeanId;
  beanProfile: BeanProfile;
  grindSize: number;
  prevShotNote: string | null;
  doseGrams: number;
  yieldGrams: number;
  scaleDisplay: number;
  isTared: boolean;
  scaleUnitLabel: string;
  pressureBar: number;
  shotSeconds: number;
  extractZoomEnabled: boolean;
  extractZoomActive: boolean;
  viewAdjusted: boolean;
  milkTempC: number;
  milkFoamPct: number;
  steamMode: SteamMode;
  isPurging: boolean;
  isSteaming: boolean;
  purgeDone: boolean;
  knockDone: boolean;
  patienceLeft: number;
  patienceMax: number;
  isGrinding: boolean;
  isPumping: boolean;
  tampDone: boolean;
  portafilterLocked: boolean;
  showDiagnosis: boolean;
  lastEval: CupEvaluation | null;
  toastText: string;
  toastKind: 'good' | 'perfect' | 'warn' | 'bad';
  toastAlpha: number;
  customerName: string;
}
