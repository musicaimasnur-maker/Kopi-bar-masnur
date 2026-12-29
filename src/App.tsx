import { useEffect, useRef, useState } from 'react';
import {
  Coffee,
  Droplets,
  Gauge,
  GraduationCap,
  Heart,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scale,
  Trash2,
  Volume2,
  VolumeX,
  Wind,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { RetroAudioEngine } from './audio/retroAudio';
import { BEAN_PROFILES } from './game/beans';
import { BaristaEngine } from './game/BaristaEngine';
import { RECIPES } from './game/recipes';
import type { BeanId, HudSnapshot } from './game/types';
import { TitleLockup } from './components/TitleLockup';
import { DiagnosisModal } from './components/DiagnosisModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { useAutoUpdate } from './hooks/useAutoUpdate';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<RetroAudioEngine | null>(null);
  const engineRef = useRef<BaristaEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [muted, setMuted] = useState<boolean>(false);
  const [showSoundTest, setShowSoundTest] = useState<boolean>(false);
  const { isUpdating } = useAutoUpdate();

  useEffect(() => {
    const audio = new RetroAudioEngine();
    audioRef.current = audio;
    setMuted(audio.isMuted());

    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new BaristaEngine(canvas, audio, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    engine.start();

    const onResize = () => engine.resize();
    const onBlur = () => engine.stopAllHolds();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement) return;
      if (e.repeat && (e.code === 'Space' || e.code === 'Enter')) return;
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.code === 'KeyM') {
        setMuted(audio.toggleMute());
        return;
      }
      if (e.code === 'Escape') {
        const mode = engine.getMode();
        if (mode === 'PLAYING') engine.pauseGame();
        else if (mode === 'PAUSED') engine.resumeGame();
        return;
      }
      const mode = engine.getMode();
      if (mode === 'TITLE_MENU' || mode === 'GAME_OVER') {
        if (e.code === 'Enter' || e.code === 'Space') {
          engine.startNewGame();
        }
        return;
      }
      if (mode === 'ROUND_SUMMARY') {
        if (e.code === 'Enter' || e.code === 'Space') {
          engine.continueNextLevel();
        }
        return;
      }
      if (mode === 'PLAYING') {
        if (e.code === 'Space') engine.handlePrimaryActionDown();
        else if (e.code === 'Digit1') engine.beginGrind();
        else if (e.code === 'Digit2') engine.doTamp();
        else if (e.code === 'Digit3') engine.doPurge();
        else if (e.code === 'Digit4') engine.doTare();
        else if (e.code === 'Digit5') engine.togglePump();
        else if (e.code === 'Digit6') engine.toggleSteam();
        else if (e.code === 'KeyA') engine.toggleSteamMode();
        else if (e.code === 'KeyK') engine.doKnockBox();
        else if (e.code === 'KeyR') engine.resetGrind();
        else if (e.code === 'BracketLeft' || e.code === 'ArrowLeft') engine.adjustGrindSize(-0.5);
        else if (e.code === 'BracketRight' || e.code === 'ArrowRight') engine.adjustGrindSize(0.5);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') engine.handlePrimaryActionUp();
      else if (e.code === 'Digit1') engine.endGrind();
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onBlur);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      engine.destroy();
      audio.dispose();
    };
  }, []);

  const handleToggleMute = () => {
    const audio = audioRef.current;
    if (!audio) return;
    setMuted(audio.toggleMute());
  };

  const handlePreviewSound = (kind: 'grinder' | 'scale' | 'pump' | 'steam' | 'knock' | 'purge') => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.previewSound(kind);
    setMuted(audio.isMuted());
  };

  const mode = hud?.mode ?? 'TITLE_MENU';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#1b120e] text-[#f5efe6]">
      {/* Isolated full-viewport game canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={(e) => engineRef.current?.handleCanvasPointerDown(e.clientX, e.clientY)}
        onPointerUp={() => engineRef.current?.handleCanvasPointerUp()}
        onPointerCancel={() => engineRef.current?.handleCanvasPointerUp()}
        onPointerLeave={() => engineRef.current?.handleCanvasPointerUp()}
        className="block h-full w-full cursor-pointer touch-none"
        aria-label="Arena permainan barista Bar Coffe Masnur"
      />

      {/* TOP HUD (Active Gameplay) */}
      {mode === 'PLAYING' && hud && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-10 flex flex-wrap items-start justify-between gap-2.5 p-2.5 sm:p-3.5">
          {/* Left: Current Order / Practice Recipe Card */}
          <div className="pointer-events-auto max-w-[330px] sm:max-w-[400px] rounded-md border border-[#5a3d2b] bg-[#211510]/92 px-3 py-2 shadow-lg">
            <div className="flex items-center justify-between gap-3">
              {hud.playMode === 'PRACTICE' ? (
                <select
                  value={hud.recipe.id}
                  onChange={(e) => {
                    engineRef.current?.selectPracticeRecipe(e.target.value);
                    e.currentTarget.blur();
                  }}
                  className="max-w-[190px] sm:max-w-[220px] rounded border border-[#5a3d2b] bg-[#160f0b] px-2 py-0.5 text-xs sm:text-sm font-bold text-[#f5efe6] focus:border-[#f59e0b] focus:outline-none cursor-pointer"
                  aria-label="Pilih resep latihan"
                >
                  {RECIPES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-sm font-bold text-[#f5efe6] whitespace-nowrap truncate">
                  {hud.recipe.name}
                </span>
              )}
              <span
                className={`text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 ${
                  hud.playMode === 'PRACTICE' ? 'text-[#6ee7b7]' : 'text-[#f59e0b]'
                }`}
              >
                {hud.playMode === 'PRACTICE' ? 'Mode Latihan' : `Level ${hud.level}`}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] sm:text-xs text-[#d6c7b4] tabular-nums">
              <span>
                Dosis <strong className="font-mono text-[#f5efe6]">{hud.recipe.targetDose.toFixed(1)} g</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Hasil <strong className="font-mono text-[#f5efe6]">{hud.recipe.targetYield.toFixed(1)} g</strong>
              </span>
              <span aria-hidden="true">·</span>
              {hud.playMode === 'PRACTICE' ? (
                <span>
                  Target <strong className="font-mono text-[#6ee7b7]">{hud.recipe.targetShotSec} dtk</strong>
                </span>
              ) : (
                <span>
                  Sisa <strong className={`font-mono ${hud.patienceLeft < 8 ? 'text-[#f87171]' : 'text-[#6ee7b7]'}`}>
                    {Math.ceil(hud.patienceLeft)} dtk
                  </strong>
                </span>
              )}
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[#3b271b] pt-1.5">
              <label htmlFor="bean-select" className="text-[10px] font-semibold text-[#c7b5a1] whitespace-nowrap">
                Biji (Medium Roast)
              </label>
              <select
                id="bean-select"
                value={hud.beanId}
                disabled={hud.isGrinding || hud.isPumping || hud.isSteaming}
                onChange={(e) => {
                  engineRef.current?.setBeanId(e.target.value as BeanId);
                  e.currentTarget.blur();
                }}
                className="max-w-[185px] rounded border border-[#5a3d2b] bg-[#160f0b] px-1.5 py-0.5 text-[11px] font-semibold text-[#fde68a] focus:border-[#f59e0b] focus:outline-none disabled:opacity-50 cursor-pointer"
                aria-label="Pilih varian biji kopi Medium Roast"
              >
                {BEAN_PROFILES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.shortName} · Medium
                  </option>
                ))}
              </select>
            </div>
            {hud.playMode === 'PRACTICE' && hud.prevShotNote && (
              <div className="mt-1 border-t border-[#3b271b] pt-1 text-[10px] font-medium text-[#fde68a]">
                {hud.prevShotNote}
              </div>
            )}
          </div>

          {/* Right: Score/Lives (Shift) or Practice Counter, Sound & Pause */}
          <div className="pointer-events-auto flex items-center gap-2 sm:gap-2.5 rounded-md border border-[#5a3d2b] bg-[#211510]/92 px-2.5 sm:px-3 py-1.5 sm:py-2 shadow-lg">
            {hud.playMode === 'PRACTICE' ? (
              <div className="flex items-center gap-3 text-xs tabular-nums pr-2 border-r border-[#462f21]">
                <div>
                  <div className="text-[10px] text-[#b9a590] leading-none">Latihan</div>
                  <div className="font-mono font-bold text-[#f5efe6] leading-tight">
                    {hud.cupsServed} cup
                  </div>
                </div>
                <div className="hidden sm:block">
                  <div className="text-[10px] text-[#b9a590] leading-none">Ideal</div>
                  <div className="font-mono font-bold text-[#6ee7b7] leading-tight">
                    {hud.cupsPerfect}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 text-xs sm:text-sm tabular-nums pr-2 border-r border-[#462f21]">
                <div>
                  <div className="text-[10px] text-[#b9a590] leading-none">Skor</div>
                  <div className="font-mono font-bold text-[#f5efe6] leading-tight">{hud.score}</div>
                </div>
                {hud.combo > 1 && (
                  <div>
                    <div className="text-[10px] text-[#b9a590] leading-none">Kombo</div>
                    <div className="font-mono font-bold text-[#f59e0b] leading-tight">x{hud.combo}</div>
                  </div>
                )}
                <div className="hidden sm:block">
                  <div className="text-[10px] text-[#b9a590] leading-none">Target</div>
                  <div className="font-mono font-bold text-[#f5efe6] leading-tight">
                    {hud.levelProgress}/{hud.levelGoal}
                  </div>
                </div>
                <div className="flex items-center gap-0.5" aria-label={`Nyawa tersisa ${hud.lives}`}>
                  {Array.from({ length: hud.maxLives }).map((_, i) => (
                    <Heart
                      key={i}
                      className={`h-4 w-4 ${
                        i < hud.lives ? 'fill-[#ef4444] text-[#ef4444]' : 'text-[#5b4335]'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {hud.step === 'EXTRACT' && (
              <button
                type="button"
                onClick={() => engineRef.current?.toggleExtractZoom()}
                className={`retro-btn inline-flex h-9 items-center gap-1.5 rounded border px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  hud.extractZoomEnabled
                    ? 'border-[#f59e0b] bg-[#3a2610] text-[#fde68a] hover:bg-[#4d3214]'
                    : 'border-[#5a3d2b] bg-[#36241a] text-[#f5efe6] hover:bg-[#473023]'
                }`}
                title="Alihkan zoom dekat ekstraksi & tampilan lebar bar"
                aria-label={hud.extractZoomEnabled ? 'Ganti ke tampilan lebar' : 'Aktifkan zoom ekstraksi'}
              >
                {hud.extractZoomEnabled ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
                <span className="hidden md:inline">{hud.extractZoomEnabled ? 'Lebar' : 'Zoom'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleMute}
              className="retro-btn inline-flex h-9 items-center gap-1.5 rounded bg-[#36241a] px-2.5 text-xs font-semibold text-[#f5efe6] hover:bg-[#473023] whitespace-nowrap shrink-0 cursor-pointer"
              title={muted ? 'Aktifkan suara (M)' : 'Bisukan suara (M)'}
              aria-label={muted ? 'Aktifkan suara' : 'Bisukan suara'}
            >
              {muted ? <VolumeX className="h-4 w-4 text-[#f87171]" /> : <Volume2 className="h-4 w-4 text-[#6ee7b7]" />}
              <span className="hidden md:inline">{muted ? 'Bisu' : 'Suara'}</span>
            </button>

            <button
              type="button"
              onClick={() => engineRef.current?.pauseGame()}
              className="retro-btn inline-flex h-9 items-center justify-center rounded bg-[#36241a] px-2.5 text-xs font-semibold text-[#f5efe6] hover:bg-[#473023] whitespace-nowrap shrink-0 cursor-pointer"
              title="Jeda permainan (Esc)"
              aria-label="Jeda permainan"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Compact feedback toast inside active playfield */}
      {mode === 'PLAYING' && hud && hud.toastAlpha > 0.05 && hud.toastText && (
        <div
          className="pointer-events-none fixed left-1/2 top-20 z-10 -translate-x-1/2 rounded border px-3.5 py-1.5 text-xs sm:text-sm font-semibold shadow-md transition-opacity"
          style={{
            opacity: hud.toastAlpha,
            backgroundColor: '#1f140f',
            borderColor:
              hud.toastKind === 'perfect'
                ? '#f59e0b'
                : hud.toastKind === 'good'
                ? '#10b981'
                : hud.toastKind === 'warn'
                ? '#fbbf24'
                : '#ef4444',
            color:
              hud.toastKind === 'perfect'
                ? '#fde68a'
                : hud.toastKind === 'good'
                ? '#a7f3d0'
                : hud.toastKind === 'warn'
                ? '#fef08a'
                : '#fecaca',
          }}
        >
          {hud.toastText}
        </div>
      )}

      {/* BOTTOM TACTILE CONSOLE BAR — Slim & compact with Grind Size dial & live shot timer */}
      {mode === 'PLAYING' && hud && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 px-2 pb-2 sm:px-4 sm:pb-2.5">
          {hud.playMode === 'PRACTICE' && !hud.showDiagnosis && (
            <div className="mx-auto mb-1 max-w-4xl text-center">
              <span className="inline-block rounded border border-[#2f5c46]/80 bg-[#11241a]/92 px-3 py-0.5 text-[11px] font-medium text-[#a7f3d0] shadow">
                {hud.stepHint}
              </span>
            </div>
          )}
          <div className="pointer-events-auto mx-auto flex max-w-4xl flex-col gap-1.5 rounded-md border border-[#5a3d2b] bg-[#1e130e]/95 p-2 lg:flex-row lg:items-center lg:justify-between lg:gap-2 shadow-2xl">
            <div className="flex items-stretch gap-1.5">
              {/* Digital Scale Live Readout + Shot Timer / Milk Temp */}
              <div className="flex flex-1 items-center justify-between gap-2.5 rounded border border-[#2f4537] bg-[#0e1c14] px-2.5 py-1 lg:min-w-[178px]">
                {hud.step === 'STEAM' ? (
                  <>
                    <div>
                      <div className="text-[9px] font-semibold tracking-wide text-[#70a68b] leading-none">
                        SUHU SUSU
                      </div>
                      <div
                        className={`font-mono text-sm sm:text-base font-bold tabular-nums leading-tight ${
                          hud.milkTempC > 70
                            ? 'text-[#f87171]'
                            : Math.abs(hud.milkTempC - hud.recipe.targetMilkTempC) <= 4
                            ? 'text-[#6ee7b7]'
                            : 'text-[#fde68a]'
                        }`}
                      >
                        {Math.round(hud.milkTempC)}°C
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[9px] text-[#70a68b] leading-none">Busa · Target</div>
                      <div className="font-mono text-[11px] sm:text-xs font-bold tabular-nums text-[#a7f3d0] leading-tight whitespace-nowrap">
                        {Math.round(hud.milkFoamPct)}% · {hud.recipe.targetMilkTempC}°C
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <div className="text-[9px] font-semibold tracking-wide text-[#70a68b] leading-none">
                        {hud.scaleUnitLabel}
                      </div>
                      <div className="font-mono text-sm sm:text-base font-bold tabular-nums text-[#6ee7b7] leading-tight">
                        {hud.scaleDisplay.toFixed(1)} g
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[9px] text-[#70a68b] leading-none">Tekanan · Waktu</div>
                      <div className="font-mono text-[11px] sm:text-xs font-bold tabular-nums text-[#a7f3d0] leading-tight whitespace-nowrap">
                        {hud.pressureBar.toFixed(1)}b · {hud.shotSeconds}s
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Grind Size Dial-In Control (Halus <-> Kasar) */}
              <div
                className="flex shrink-0 flex-col justify-center rounded border border-[#5a3d2b] bg-[#261812] px-2 py-0.5"
                title="Atur kehalusan gilingan ([ / ] atau panah kiri/kanan)"
              >
                <div className="flex items-center justify-between gap-1.5 text-[9px] leading-none text-[#c7b5a1]">
                  <span>Gilingan</span>
                  {hud.playMode === 'PRACTICE' && (
                    <span className="font-mono text-[#6ee7b7]">
                      ~{hud.recipe.idealGrindSize.toFixed(1)}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex items-center gap-1">
                  <button
                    type="button"
                    disabled={hud.isGrinding || hud.isPumping || hud.showDiagnosis}
                    onClick={() => engineRef.current?.adjustGrindSize(-0.5)}
                    className="retro-btn flex h-6 w-6 items-center justify-center rounded bg-[#3b261c] text-[#f5efe6] hover:bg-[#523526] disabled:opacity-40 cursor-pointer"
                    aria-label="Haluskan gilingan"
                    title="Lebih halus"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="min-w-[30px] text-center font-mono text-xs font-bold tabular-nums text-[#f59e0b]">
                    {hud.grindSize.toFixed(1)}
                  </span>
                  <button
                    type="button"
                    disabled={hud.isGrinding || hud.isPumping || hud.showDiagnosis}
                    onClick={() => engineRef.current?.adjustGrindSize(0.5)}
                    className="retro-btn flex h-6 w-6 items-center justify-center rounded bg-[#3b261c] text-[#f5efe6] hover:bg-[#523526] disabled:opacity-40 cursor-pointer"
                    aria-label="Kasarkan gilingan"
                    title="Lebih kasar"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* Compact Contextual Tactile Barista Controls */}
            <div className="flex flex-1 items-center gap-1.5">
              {hud.step === 'STEAM' ? (
                <div className="grid flex-1 grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleSteamMode()}
                    className={`retro-btn flex min-h-[40px] sm:min-h-[38px] items-center justify-center gap-1.5 rounded border px-2.5 text-xs font-bold whitespace-nowrap cursor-pointer ${
                      hud.steamMode === 'AERATE'
                        ? 'border-[#f59e0b] bg-[#3a2610] text-[#fde68a] hover:bg-[#4d3214]'
                        : 'border-[#38bdf8] bg-[#102636] text-[#bae6fd] hover:bg-[#17364c]'
                    }`}
                    title="Ganti posisi steam wand (A)"
                  >
                    <Wind className="h-3.5 w-3.5 shrink-0" />
                    <span>{hud.steamMode === 'AERATE' ? 'Mode: Aerasi' : 'Mode: Vortex'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleSteam()}
                    className={`retro-btn flex min-h-[40px] sm:min-h-[38px] items-center justify-center gap-1.5 rounded px-2.5 text-xs font-bold whitespace-nowrap cursor-pointer ${
                      hud.isSteaming
                        ? 'bg-[#10b981] text-[#082118] hover:bg-[#34d399]'
                        : 'bg-[#d97706] text-[#1a110d] hover:bg-[#f59e0b]'
                    }`}
                  >
                    <Wind className="h-3.5 w-3.5 shrink-0" />
                    <span>{hud.isSteaming ? 'Stop Steam' : '6. Mulai Steam'}</span>
                  </button>
                </div>
              ) : hud.step === 'KNOCK' ? (
                <button
                  type="button"
                  disabled={hud.knockDone}
                  onClick={() => engineRef.current?.doKnockBox()}
                  className="retro-btn flex flex-1 min-h-[40px] sm:min-h-[38px] items-center justify-center gap-2 rounded bg-[#d97706] px-3 text-xs sm:text-sm font-bold text-[#1a110d] hover:bg-[#f59e0b] cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4 shrink-0" />
                  <span>{hud.knockDone ? 'Portafilter Bersih' : 'Knock Box · Buang Ampas (K)'}</span>
                </button>
              ) : (
                <div className="grid flex-1 grid-cols-5 gap-1">
                  <button
                    type="button"
                    disabled={hud.step !== 'GRIND'}
                    onPointerDown={() => engineRef.current?.beginGrind()}
                    onPointerUp={() => engineRef.current?.endGrind()}
                    onPointerLeave={() => engineRef.current?.endGrind()}
                    onPointerCancel={() => engineRef.current?.endGrind()}
                    className={`retro-btn flex min-h-[40px] sm:min-h-[38px] items-center justify-center gap-1 rounded px-1.5 text-[10px] sm:text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:cursor-not-allowed touch-none ${
                      hud.step === 'GRIND'
                        ? hud.isGrinding
                          ? 'bg-[#f59e0b] text-[#1a110d]'
                          : 'bg-[#d97706] text-[#1a110d] hover:bg-[#f59e0b]'
                        : 'bg-[#2c1d16] text-[#7f6d5d]'
                    }`}
                  >
                    <Coffee className="hidden md:block h-3.5 w-3.5 shrink-0" />
                    <span>{hud.isGrinding ? 'Lepas' : '1.Giling'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={hud.step !== 'TAMP'}
                    onClick={() => engineRef.current?.doTamp()}
                    className={`retro-btn flex min-h-[40px] sm:min-h-[38px] items-center justify-center gap-1 rounded px-1.5 text-[10px] sm:text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:cursor-not-allowed ${
                      hud.step === 'TAMP'
                        ? 'bg-[#d97706] text-[#1a110d] hover:bg-[#f59e0b]'
                        : 'bg-[#2c1d16] text-[#7f6d5d]'
                    }`}
                  >
                    <span>2.Tamp</span>
                  </button>

                  <button
                    type="button"
                    disabled={hud.step !== 'PURGE' || hud.isPurging}
                    onClick={() => engineRef.current?.doPurge()}
                    className={`retro-btn flex min-h-[40px] sm:min-h-[38px] items-center justify-center gap-1 rounded px-1.5 text-[10px] sm:text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:cursor-not-allowed ${
                      hud.step === 'PURGE'
                        ? 'bg-[#38bdf8] text-[#082032] hover:bg-[#7dd3fc]'
                        : 'bg-[#2c1d16] text-[#7f6d5d]'
                    }`}
                    title="Bilas group head sebelum kunci portafilter (3)"
                  >
                    <Droplets className="hidden md:block h-3.5 w-3.5 shrink-0" />
                    <span>{hud.isPurging ? 'Bilas…' : '3.Purge'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={hud.step !== 'TARE'}
                    onClick={() => engineRef.current?.doTare()}
                    className={`retro-btn flex min-h-[40px] sm:min-h-[38px] items-center justify-center gap-1 rounded px-1.5 text-[10px] sm:text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:cursor-not-allowed ${
                      hud.step === 'TARE'
                        ? 'bg-[#10b981] text-[#082118] hover:bg-[#34d399]'
                        : 'bg-[#2c1d16] text-[#7f6d5d]'
                    }`}
                  >
                    <Scale className="hidden md:block h-3.5 w-3.5 shrink-0" />
                    <span>4.Tara</span>
                  </button>

                  <button
                    type="button"
                    disabled={hud.step !== 'EXTRACT'}
                    onClick={() => engineRef.current?.togglePump()}
                    className={`retro-btn flex min-h-[40px] sm:min-h-[38px] items-center justify-center gap-1 rounded px-1.5 text-[10px] sm:text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:cursor-not-allowed ${
                      hud.step === 'EXTRACT'
                        ? hud.isPumping
                          ? 'bg-[#10b981] text-[#082118] hover:bg-[#34d399]'
                          : 'bg-[#d97706] text-[#1a110d] hover:bg-[#f59e0b]'
                        : 'bg-[#2c1d16] text-[#7f6d5d]'
                    }`}
                  >
                    <Gauge className="hidden md:block h-3.5 w-3.5 shrink-0" />
                    <span>{hud.isPumping ? 'Stop' : '5.Pompa'}</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={!(hud.doseGrams > 0 && hud.yieldGrams === 0)}
                onClick={() => engineRef.current?.resetGrind()}
                className="retro-btn inline-flex min-h-[40px] sm:min-h-[38px] shrink-0 items-center justify-center gap-1 rounded border border-[#5a3d2b] bg-[#302018] px-2 text-[11px] font-semibold text-[#f5efe6] hover:bg-[#442d21] whitespace-nowrap cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                title="Kosongkan bubuk kopi & ulangi giling (R)"
                aria-label="Ulangi giling"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden xl:inline">Ulangi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TITLE SCREEN OVERLAY — Compact left corner title so chalkboard menu & bar stay fully clear */}
      {mode === 'TITLE_MENU' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-3.5">
          {/* Two tiny floating corner badges — nothing covers the center chalkboard menu */}
          <div className="flex items-start justify-between gap-2">
            {/* Compact top-left title badge */}
            <div className="pointer-events-auto inline-flex flex-col rounded-md border border-[#5a3d2b]/75 bg-[#1b120e]/80 px-2.5 py-1.5 shadow-lg">
              <TitleLockup />
              {hud && hud.bestScore > 0 && (
                <span className="mt-0.5 text-[10px] font-medium text-[#d6c7b4] tabular-nums leading-none">
                  Rekor: <strong className="font-mono text-[#fde68a]">{hud.bestScore}</strong>
                </span>
              )}
            </div>

            {/* Compact top-right utility buttons */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => setShowSoundTest((v) => !v)}
                className="retro-btn inline-flex h-8 items-center rounded border border-[#5a3d2b]/80 bg-[#1b120e]/82 px-2.5 text-[11px] font-semibold text-[#e7dacf] hover:bg-[#3b261c] whitespace-nowrap cursor-pointer"
              >
                Uji Suara
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                className="retro-btn inline-flex h-8 w-8 items-center justify-center rounded border border-[#5a3d2b]/80 bg-[#1b120e]/82 text-[#f5efe6] hover:bg-[#3b261c] cursor-pointer"
                aria-label={muted ? 'Aktifkan suara' : 'Bisukan suara'}
                title={muted ? 'Aktifkan suara' : 'Bisukan suara'}
              >
                {muted ? (
                  <VolumeX className="h-3.5 w-3.5 text-[#f87171]" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-[#6ee7b7]" />
                )}
              </button>
            </div>
          </div>

          {/* Primary actions tucked neatly over the dark wooden lower counter (never covers chalkboard or machines) */}
          <div className="pointer-events-auto flex flex-col items-center gap-2 pb-1">
            {showSoundTest && (
              <div className="flex flex-wrap items-center justify-center gap-2 rounded-md border border-[#5a3d2b] bg-[#1b120e]/92 px-3.5 py-2 shadow-lg">
                <button
                  type="button"
                  onClick={() => handlePreviewSound('grinder')}
                  className="retro-btn h-9 rounded border border-[#6c4832] bg-[#2a1a13] px-3 text-xs font-semibold text-[#f5efe6] hover:bg-[#3d261c] whitespace-nowrap cursor-pointer"
                >
                  Suara Grinder
                </button>
                <button
                  type="button"
                  onClick={() => handlePreviewSound('scale')}
                  className="retro-btn h-9 rounded border border-[#2f5c46] bg-[#13291d] px-3 text-xs font-semibold text-[#6ee7b7] hover:bg-[#1a3a29] whitespace-nowrap cursor-pointer"
                >
                  Beep Timbangan
                </button>
                <button
                  type="button"
                  onClick={() => handlePreviewSound('pump')}
                  className="retro-btn h-9 rounded border border-[#6c4832] bg-[#2a1a13] px-3 text-xs font-semibold text-[#f5efe6] hover:bg-[#3d261c] whitespace-nowrap cursor-pointer"
                >
                  Aliran Pompa
                </button>
                <button
                  type="button"
                  onClick={() => handlePreviewSound('purge')}
                  className="retro-btn h-9 rounded border border-[#38bdf8]/50 bg-[#102636] px-3 text-xs font-semibold text-[#bae6fd] hover:bg-[#17364c] whitespace-nowrap cursor-pointer"
                >
                  Purge
                </button>
                <button
                  type="button"
                  onClick={() => handlePreviewSound('steam')}
                  className="retro-btn h-9 rounded border border-[#2f5c46] bg-[#13291d] px-3 text-xs font-semibold text-[#6ee7b7] hover:bg-[#1a3a29] whitespace-nowrap cursor-pointer"
                >
                  Steam Susu
                </button>
                <button
                  type="button"
                  onClick={() => handlePreviewSound('knock')}
                  className="retro-btn h-9 rounded border border-[#6c4832] bg-[#2a1a13] px-3 text-xs font-semibold text-[#f5efe6] hover:bg-[#3d261c] whitespace-nowrap cursor-pointer"
                >
                  Knock Box
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => engineRef.current?.startPracticeGame()}
                className="retro-btn inline-flex h-9 items-center gap-1.5 rounded border border-[#2f5c46] bg-[#13291d]/95 px-4 text-xs sm:text-sm font-bold text-[#6ee7b7] hover:bg-[#1a3a29] shadow-lg whitespace-nowrap cursor-pointer"
              >
                <GraduationCap className="h-4 w-4 shrink-0" />
                <span>Mode Latihan</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.startNewGame('SHIFT')}
                className="retro-btn inline-flex h-9 items-center gap-2 rounded bg-[#d97706] px-5 text-xs sm:text-sm font-bold text-[#1a110d] hover:bg-[#f59e0b] shadow-lg whitespace-nowrap cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current shrink-0" />
                <span>Mulai Shift</span>
              </button>
            </div>

            <div className="text-center text-[11px] sm:text-xs text-[#e7dacf]/85 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
              1 Giling · 2 Tamp · 3 Purge · 4 Tara · 5 Pompa · 6 Steam · K Knock Box
            </div>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {mode === 'PAUSED' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#120b08]/75 p-4">
          <div className="w-full max-w-sm rounded-md border border-[#5a3d2b] bg-[#211510] p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-[#f5efe6]">Permainan Dijeda</h2>
            <p className="mt-1 text-sm text-[#c7b5a1]">
              Atur audio retro atau lanjutkan seduhan pesanan Anda.
            </p>

            <div className="mt-5 border-t border-[#462f21] pt-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-semibold text-[#e7dacf]">Efek Suara Retro</span>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="retro-btn inline-flex h-9 items-center gap-1.5 rounded border border-[#5a3d2b] bg-[#302018] px-3 text-xs font-semibold text-[#f5efe6] hover:bg-[#412b20] whitespace-nowrap cursor-pointer"
                >
                  {muted ? (
                    <VolumeX className="h-4 w-4 text-[#f87171]" />
                  ) : (
                    <Volume2 className="h-4 w-4 text-[#6ee7b7]" />
                  )}
                  <span>{muted ? 'Bisu' : 'Aktif'}</span>
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handlePreviewSound('grinder')}
                  className="retro-btn h-10 rounded border border-[#5a3d2b] bg-[#2a1a13] px-2 text-xs font-semibold text-[#f5efe6] hover:bg-[#3d261c] cursor-pointer"
                >
                  Grinder
                </button>
                <button
                  type="button"
                  onClick={() => handlePreviewSound('scale')}
                  className="retro-btn h-10 rounded border border-[#2f5c46] bg-[#13291d] px-2 text-xs font-semibold text-[#6ee7b7] hover:bg-[#1a3a29] cursor-pointer"
                >
                  Timbangan
                </button>
                <button
                  type="button"
                  onClick={() => handlePreviewSound('pump')}
                  className="retro-btn h-10 rounded border border-[#5a3d2b] bg-[#2a1a13] px-2 text-xs font-semibold text-[#f5efe6] hover:bg-[#3d261c] cursor-pointer"
                >
                  Pompa
                </button>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => engineRef.current?.resumeGame()}
                className="retro-btn h-11 rounded bg-[#d97706] text-sm font-bold text-[#1a110d] hover:bg-[#f59e0b] cursor-pointer"
              >
                Lanjutkan Bermain
              </button>
              <button
                type="button"
                onClick={() =>
                  hud?.playMode === 'PRACTICE'
                    ? engineRef.current?.startPracticeGame(hud.recipe.id)
                    : engineRef.current?.startNewGame('SHIFT')
                }
                className="retro-btn h-10 rounded bg-[#36241a] text-sm font-semibold text-[#f5efe6] hover:bg-[#473023] cursor-pointer"
              >
                {hud?.playMode === 'PRACTICE' ? 'Ulangi Sesi Latihan' : 'Ulangi dari Awal'}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="retro-btn h-10 rounded text-sm font-semibold text-[#c7b5a1] hover:text-[#f5efe6] cursor-pointer"
              >
                Kembali ke Menu Utama
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LEVEL / ROUND SUMMARY MODAL */}
      {mode === 'ROUND_SUMMARY' && hud && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#120b08]/75 p-4">
          <div className="w-full max-w-sm rounded-md border border-[#5a3d2b] bg-[#211510] p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-[#f59e0b]">Level {hud.level} Selesai</h2>
            <p className="mt-1 text-sm text-[#c7b5a1]">
              Pesanan terpenuhi! Pelanggan berikutnya akan sedikit lebih cepat.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-4 border-y border-[#462f21] py-4 text-sm tabular-nums">
              <div>
                <div className="text-xs text-[#b9a590]">Total Skor</div>
                <div className="font-mono text-xl font-bold text-[#f5efe6]">{hud.score}</div>
              </div>
              <div>
                <div className="text-xs text-[#b9a590]">Seduhan Sempurna</div>
                <div className="font-mono text-xl font-bold text-[#6ee7b7]">{hud.cupsPerfect}</div>
              </div>
              <div>
                <div className="text-xs text-[#b9a590]">Kombo Tertinggi</div>
                <div className="font-mono text-lg font-bold text-[#f59e0b]">x{hud.maxCombo}</div>
              </div>
              <div>
                <div className="text-xs text-[#b9a590]">Cangkir Disajikan</div>
                <div className="font-mono text-lg font-bold text-[#f5efe6]">{hud.cupsServed}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => engineRef.current?.continueNextLevel()}
              className="retro-btn mt-5 h-11 w-full rounded bg-[#d97706] text-sm font-bold text-[#1a110d] hover:bg-[#f59e0b] cursor-pointer"
            >
              Lanjut ke Level {hud.level + 1}
            </button>
          </div>
        </div>
      )}

      {/* GAME OVER MODAL */}
      {mode === 'GAME_OVER' && hud && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#120b08]/80 p-4">
          <div className="w-full max-w-sm rounded-md border border-[#5a3d2b] bg-[#211510] p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-[#f5efe6]">Shift Berakhir</h2>
            <p className="mt-1 text-sm text-[#c7b5a1]">
              {hud.score >= hud.bestScore && hud.score > 0
                ? 'Rekor baru tercapai di kedai Bar Coffe Masnur!'
                : 'Terus latih ritme giling, tara, dan aliran pompa kopi Anda.'}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-4 border-y border-[#462f21] py-4 text-sm tabular-nums">
              <div>
                <div className="text-xs text-[#b9a590]">Skor Akhir</div>
                <div className="font-mono text-2xl font-bold text-[#f59e0b]">{hud.score}</div>
              </div>
              <div>
                <div className="text-xs text-[#b9a590]">Skor Terbaik</div>
                <div className="font-mono text-2xl font-bold text-[#f5efe6]">{hud.bestScore}</div>
              </div>
              <div>
                <div className="text-xs text-[#b9a590]">Cangkir Disajikan</div>
                <div className="font-mono text-lg font-bold text-[#f5efe6]">{hud.cupsServed}</div>
              </div>
              <div>
                <div className="text-xs text-[#b9a590]">Level Dicapai</div>
                <div className="font-mono text-lg font-bold text-[#6ee7b7]">{hud.level}</div>
              </div>
            </div>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => engineRef.current?.startNewGame()}
                className="retro-btn inline-flex h-11 items-center justify-center gap-2 rounded bg-[#d97706] text-sm font-bold text-[#1a110d] hover:bg-[#f59e0b] cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Main Lagi</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="retro-btn h-10 rounded text-sm font-semibold text-[#c7b5a1] hover:text-[#f5efe6] cursor-pointer"
              >
                Kembali ke Menu Utama
              </button>
            </div>
          </div>
        </div>
      )}
      {/* TASTE DIAGNOSIS MODAL (Practice Mode) */}
      {mode === 'PLAYING' && hud && hud.showDiagnosis && hud.lastEval && (
        <DiagnosisModal
          evaluation={hud.lastEval}
          onRetryRecipe={() => engineRef.current?.retryPracticeRecipe()}
          onNextRecipe={() => engineRef.current?.nextPracticeRecipe()}
        />
      )}
      <OfflineIndicator isUpdating={isUpdating} />
    </div>
  );
}
