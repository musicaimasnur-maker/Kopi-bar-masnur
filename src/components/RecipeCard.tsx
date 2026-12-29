import { useCallback, useEffect, useRef, useState } from 'react';
import {
  GripHorizontal,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { BEAN_PROFILES } from '../game/beans';
import { RECIPES } from '../game/recipes';
import type { BeanId, HudSnapshot } from '../game/types';

const STORAGE_KEY = 'bar_masnur_recipe_card_v1';
const MIN_SCALE = 0.6;
const MAX_SCALE = 1.3;
const SCALE_STEP = 0.1;

interface CardTransform {
  dx: number;
  dy: number;
  scale: number;
  collapsed: boolean;
}

const DEFAULT_TRANSFORM: CardTransform = {
  dx: 0,
  dy: 0,
  scale: 1,
  collapsed: false,
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function loadSavedTransform(): CardTransform {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_TRANSFORM;
    const parsed = JSON.parse(raw) as Partial<CardTransform>;
    return {
      dx: typeof parsed.dx === 'number' && Number.isFinite(parsed.dx) ? parsed.dx : 0,
      dy: typeof parsed.dy === 'number' && Number.isFinite(parsed.dy) ? parsed.dy : 0,
      scale:
        typeof parsed.scale === 'number' && Number.isFinite(parsed.scale)
          ? clamp(parsed.scale, MIN_SCALE, MAX_SCALE)
          : 1,
      collapsed: Boolean(parsed.collapsed),
    };
  } catch {
    return DEFAULT_TRANSFORM;
  }
}

function getAnchorInset(): number {
  return window.innerWidth >= 640 ? 12 : 8;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('button, select, option, input, label, a'));
}

interface RecipeCardProps {
  hud: HudSnapshot;
  onSelectRecipe: (recipeId: string) => void;
  onSelectBean: (beanId: BeanId) => void;
}

export function RecipeCard({ hud, onSelectRecipe, onSelectBean }: RecipeCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [transform, setTransform] = useState<CardTransform>(() => loadSavedTransform());
  const [isDragging, setIsDragging] = useState(false);

  const transformRef = useRef<CardTransform>(transform);
  transformRef.current = transform;

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startDx: number;
    startDy: number;
  } | null>(null);
  const pinchStateRef = useRef<{
    startDist: number;
    startScale: number;
    startMidX: number;
    startMidY: number;
    startDx: number;
    startDy: number;
  } | null>(null);

  const clampTransform = useCallback((next: CardTransform): CardTransform => {
    const el = cardRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const anchor = getAnchorInset();
    const scale = clamp(next.scale, MIN_SCALE, MAX_SCALE);

    if (!el) {
      return { ...next, scale };
    }

    const w = el.offsetWidth || 240;
    const h = el.offsetHeight || 110;
    const sw = w * scale;
    const sh = h * scale;

    // transform-origin is top right with `fixed top-[anchor] right-[anchor]`.
    // In CSS `translate3d(dx, dy, 0) scale(s)`, dx/dy are screen pixels applied before scaling.
    const minDx = margin + sw - (vw - anchor);
    const maxDx = anchor - margin;
    const minDy = margin - anchor;
    const maxDy = vh - margin - anchor - sh;

    const dx = minDx <= maxDx ? clamp(next.dx, minDx, maxDx) : maxDx;
    const dy = minDy <= maxDy ? clamp(next.dy, minDy, maxDy) : maxDy;

    return { ...next, dx, dy, scale };
  }, []);

  // Persist user preference to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(transform));
    } catch {
      // Ignore storage quota or private mode failures
    }
  }, [transform]);

  // Keep card inside viewport whenever window resizes or card collapses/expands
  useEffect(() => {
    const reclamp = () => {
      setTransform((prev) => {
        const clamped = clampTransform(prev);
        if (
          clamped.dx === prev.dx &&
          clamped.dy === prev.dy &&
          clamped.scale === prev.scale
        ) {
          return prev;
        }
        return clamped;
      });
    };

    reclamp();
    window.addEventListener('resize', reclamp);
    return () => window.removeEventListener('resize', reclamp);
  }, [clampTransform, transform.collapsed, hud.prevShotNote, hud.playMode]);

  const beginPinch = useCallback(() => {
    const pts = Array.from(pointersRef.current.values());
    if (pts.length < 2) return;
    const dx = pts[1].x - pts[0].x;
    const dy = pts[1].y - pts[0].y;
    pinchStateRef.current = {
      startDist: Math.max(20, Math.hypot(dx, dy)),
      startScale: transformRef.current.scale,
      startMidX: (pts[0].x + pts[1].x) * 0.5,
      startMidY: (pts[0].y + pts[1].y) * 0.5,
      startDx: transformRef.current.dx,
      startDy: transformRef.current.dy,
    };
    dragStateRef.current = null;
    setIsDragging(true);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();

    const isSecondTouch = pointersRef.current.size >= 1;
    const interactive = isInteractiveTarget(e.target);

    // Allow dropdowns/buttons to work normally on single tap,
    // but still allow a 2-finger pinch even if a finger starts over them.
    if (interactive && !isSecondTouch) {
      return;
    }

    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (e.currentTarget.setPointerCapture) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unavailable
      }
    }

    if (pointersRef.current.size >= 2) {
      beginPinch();
      return;
    }

    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startDx: transformRef.current.dx,
      startDy: transformRef.current.dy,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    e.stopPropagation();
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size >= 2 && pinchStateRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.max(20, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      const pinch = pinchStateRef.current;

      const rawScale = clamp(
        pinch.startScale * (dist / pinch.startDist),
        MIN_SCALE,
        MAX_SCALE
      );
      const rawDx = pinch.startDx + (midX - pinch.startMidX);
      const rawDy = pinch.startDy + (midY - pinch.startMidY);

      setTransform((prev) =>
        clampTransform({
          ...prev,
          dx: rawDx,
          dy: rawDy,
          scale: rawScale,
        })
      );
      return;
    }

    const drag = dragStateRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const rawDx = drag.startDx + (e.clientX - drag.startX);
      const rawDy = drag.startDy + (e.clientY - drag.startY);
      setTransform((prev) =>
        clampTransform({
          ...prev,
          dx: rawDx,
          dy: rawDy,
        })
      );
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    e.stopPropagation();
    pointersRef.current.delete(e.pointerId);

    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release errors
      }
    }

    if (pointersRef.current.size >= 2) {
      beginPinch();
      return;
    }

    pinchStateRef.current = null;

    if (pointersRef.current.size === 1) {
      // Smoothly hand off remaining finger to single-finger drag without jumping
      const [remainingId, pos] = Array.from(pointersRef.current.entries())[0];
      dragStateRef.current = {
        pointerId: remainingId,
        startX: pos.x,
        startY: pos.y,
        startDx: transformRef.current.dx,
        startDy: transformRef.current.dy,
      };
      return;
    }

    dragStateRef.current = null;
    setIsDragging(false);
  };

  const adjustScale = (delta: number) => {
    setTransform((prev) =>
      clampTransform({
        ...prev,
        scale: Math.round((prev.scale + delta) * 100) / 100,
      })
    );
  };

  const toggleCollapsed = () => {
    setTransform((prev) => clampTransform({ ...prev, collapsed: !prev.collapsed }));
  };

  const resetCard = () => {
    setTransform(DEFAULT_TRANSFORM);
  };

  const isAdjusted =
    Math.abs(transform.dx) > 2 ||
    Math.abs(transform.dy) > 2 ||
    Math.abs(transform.scale - 1) > 0.02;

  const scalePercent = Math.round(transform.scale * 100);

  return (
    <div
      ref={cardRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onWheel={(e) => {
        e.stopPropagation();
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          adjustScale(e.deltaY < 0 ? SCALE_STEP : -SCALE_STEP);
        }
      }}
      className={`pointer-events-auto fixed top-2 right-2 sm:top-3 sm:right-3 z-20 origin-top-right select-none touch-none rounded-md border border-[#5a3d2b] bg-[#211510]/94 shadow-lg ${
        isDragging ? 'border-[#f59e0b]/80 cursor-grabbing' : 'cursor-grab'
      } ${transform.collapsed ? 'max-w-[230px]' : 'w-[252px] sm:w-[300px]'}`}
      style={{
        transform: `translate3d(${transform.dx}px, ${transform.dy}px, 0) scale(${transform.scale})`,
      }}
    >
      {/* Slim draggable header with quick resize, minimize & reset controls */}
      <div
        className={`flex items-center justify-between gap-1.5 px-2 py-1 ${
          transform.collapsed ? '' : 'border-b border-[#3b271b]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[#a89079]" />
          <span
            className={`truncate text-[10px] font-bold leading-none ${
              hud.playMode === 'PRACTICE' ? 'text-[#6ee7b7]' : 'text-[#f59e0b]'
            }`}
          >
            {transform.collapsed
              ? hud.recipe.name
              : hud.playMode === 'PRACTICE'
              ? 'Kolom Latihan'
              : `Pesanan · Lv ${hud.level}`}
          </span>
          {transform.collapsed && hud.playMode === 'SHIFT' && (
            <span
              className={`font-mono text-[10px] font-bold tabular-nums shrink-0 ${
                hud.patienceLeft < 8 ? 'text-[#f87171]' : 'text-[#6ee7b7]'
              }`}
            >
              {Math.ceil(hud.patienceLeft)}d
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {!transform.collapsed && (
            <>
              <button
                type="button"
                onClick={() => adjustScale(-SCALE_STEP)}
                disabled={transform.scale <= MIN_SCALE + 0.001}
                className="flex h-5 w-5 items-center justify-center rounded text-[#d6c7b4] hover:bg-[#3b261c] hover:text-[#fde68a] disabled:opacity-35 cursor-pointer"
                title="Perkecil kolom latihan"
                aria-label="Perkecil kolom latihan"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="min-w-[28px] text-center font-mono text-[9px] tabular-nums text-[#b9a590]">
                {scalePercent}%
              </span>
              <button
                type="button"
                onClick={() => adjustScale(SCALE_STEP)}
                disabled={transform.scale >= MAX_SCALE - 0.001}
                className="flex h-5 w-5 items-center justify-center rounded text-[#d6c7b4] hover:bg-[#3b261c] hover:text-[#fde68a] disabled:opacity-35 cursor-pointer"
                title="Perbesar kolom latihan"
                aria-label="Perbesar kolom latihan"
              >
                <Plus className="h-3 w-3" />
              </button>
            </>
          )}

          {isAdjusted && (
            <button
              type="button"
              onClick={resetCard}
              className="flex h-5 w-5 items-center justify-center rounded text-[#fde68a] hover:bg-[#3b261c] cursor-pointer"
              title="Kembalikan posisi & ukuran kolom latihan"
              aria-label="Reset posisi dan ukuran kolom latihan"
            >
              <RotateCcw className="h-2.5 w-2.5" />
            </button>
          )}

          <button
            type="button"
            onClick={toggleCollapsed}
            className="flex h-5 w-5 items-center justify-center rounded text-[#d6c7b4] hover:bg-[#3b261c] hover:text-[#6ee7b7] cursor-pointer"
            title={transform.collapsed ? 'Perluas kolom latihan' : 'Lipat kolom latihan'}
            aria-label={transform.collapsed ? 'Perluas kolom latihan' : 'Lipat kolom latihan'}
          >
            {transform.collapsed ? (
              <Maximize2 className="h-3 w-3" />
            ) : (
              <Minimize2 className="h-3 w-3" />
            )}
          </button>
        </div>
      </div>

      {/* Expandable body with full recipe & bean controls */}
      {!transform.collapsed && (
        <div className="px-2.5 py-1.5 sm:px-3 sm:py-2">
          <div className="flex items-center justify-between gap-2">
            {hud.playMode === 'PRACTICE' ? (
              <select
                value={hud.recipe.id}
                onChange={(e) => {
                  onSelectRecipe(e.target.value);
                  e.currentTarget.blur();
                }}
                className="min-w-0 flex-1 rounded border border-[#5a3d2b] bg-[#160f0b] px-1.5 py-0.5 text-xs font-bold text-[#f5efe6] focus:border-[#f59e0b] focus:outline-none cursor-pointer"
                aria-label="Pilih resep latihan"
              >
                {RECIPES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="truncate text-xs sm:text-sm font-bold text-[#f5efe6]">
                {hud.recipe.name}
              </span>
            )}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] sm:text-[11px] text-[#d6c7b4] tabular-nums">
            <span>
              Dosis{' '}
              <strong className="font-mono text-[#f5efe6]">
                {hud.recipe.targetDose.toFixed(1)} g
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Hasil{' '}
              <strong className="font-mono text-[#f5efe6]">
                {hud.recipe.targetYield.toFixed(1)} g
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            {hud.playMode === 'PRACTICE' ? (
              <span>
                Target{' '}
                <strong className="font-mono text-[#6ee7b7]">
                  {hud.recipe.targetShotSec} dtk
                </strong>
              </span>
            ) : (
              <span>
                Sisa{' '}
                <strong
                  className={`font-mono ${
                    hud.patienceLeft < 8 ? 'text-[#f87171]' : 'text-[#6ee7b7]'
                  }`}
                >
                  {Math.ceil(hud.patienceLeft)} dtk
                </strong>
              </span>
            )}
          </div>

          <div className="mt-1 flex items-center justify-between gap-2 border-t border-[#3b271b] pt-1">
            <label
              htmlFor="bean-select"
              className="text-[10px] font-semibold text-[#c7b5a1] whitespace-nowrap"
            >
              Biji (Medium)
            </label>
            <select
              id="bean-select"
              value={hud.beanId}
              disabled={hud.isGrinding || hud.isPumping || hud.isSteaming}
              onChange={(e) => {
                onSelectBean(e.target.value as BeanId);
                e.currentTarget.blur();
              }}
              className="max-w-[155px] rounded border border-[#5a3d2b] bg-[#160f0b] px-1.5 py-0.5 text-[10px] sm:text-[11px] font-semibold text-[#fde68a] focus:border-[#f59e0b] focus:outline-none disabled:opacity-50 cursor-pointer"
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
      )}
    </div>
  );
}
