import { ArrowRight, RotateCcw } from 'lucide-react';
import type { CupEvaluation } from '../game/types';

interface DiagnosisModalProps {
  evaluation: CupEvaluation;
  onRetryRecipe: () => void;
  onNextRecipe: () => void;
}

export function DiagnosisModal({
  evaluation,
  onRetryRecipe,
  onNextRecipe,
}: DiagnosisModalProps) {
  const { diagnosis } = evaluation;
  const markerPercent = Math.max(4, Math.min(96, ((diagnosis.tasteBalance + 100) / 200) * 100));

  const gradeStyle =
    evaluation.overallGrade === 'SEMPURNA'
      ? 'border-[#f59e0b] bg-[#3a2610] text-[#fde68a]'
      : evaluation.overallGrade === 'BAGUS'
      ? 'border-[#10b981] bg-[#123325] text-[#6ee7b7]'
      : evaluation.overallGrade === 'KURANG'
      ? 'border-[#eab308] bg-[#362b10] text-[#fef08a]'
      : 'border-[#ef4444] bg-[#3b1515] text-[#fecaca]';

  const grindColor =
    diagnosis.grindStatus === 'IDEAL'
      ? 'text-[#6ee7b7]'
      : diagnosis.grindStatus === 'TERLALU HALUS'
      ? 'text-[#fca5a5]'
      : 'text-[#fde68a]';

  const tasteBadgeColor =
    diagnosis.tasteLabel === 'SEIMBANG MANIS'
      ? 'text-[#6ee7b7]'
      : diagnosis.tasteLabel === 'ASAM / ENCER'
      ? 'text-[#fde68a]'
      : 'text-[#fca5a5]';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#120b08]/78 p-3 sm:p-4">
      <div className="w-full max-w-md rounded-md border border-[#5a3d2b] bg-[#211510] p-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#b9a590]">
              Diagnosis Rasa · {evaluation.orderName}
            </div>
            <h2 className={`mt-0.5 text-lg font-bold ${tasteBadgeColor}`}>
              {diagnosis.tasteLabel}
            </h2>
          </div>
          <span
            className={`shrink-0 rounded border px-2.5 py-1 text-xs font-bold tracking-wide ${gradeStyle}`}
          >
            {evaluation.overallGrade}
          </span>
        </div>

        <p className="mt-1.5 text-xs sm:text-sm text-[#e7dacf] leading-relaxed">
          {diagnosis.headline}
        </p>

        {/* Visual Taste Balance Gauge */}
        <div className="mt-4 rounded border border-[#462f21] bg-[#180f0b] p-3">
          <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold tracking-wide">
            <span className="text-[#fde68a]">Asam / Encer</span>
            <span className="text-[#6ee7b7]">Seimbang Manis</span>
            <span className="text-[#fca5a5]">Pahit / Over</span>
          </div>
          <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-gradient-to-r from-[#d97706] via-[#10b981] to-[#b91c1c]">
            <div
              className="absolute top-1/2 h-4 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-sm border border-[#1a110d] bg-[#f5efe6] shadow"
              style={{ left: `${markerPercent}%` }}
              aria-hidden="true"
            />
          </div>
        </div>

        {/* Key Dial-In Metrics */}
        <div className="mt-3.5 grid grid-cols-2 gap-2 text-xs tabular-nums">
          <div className="rounded border border-[#3d281b] bg-[#1b120e] px-2.5 py-2">
            <div className="text-[10px] text-[#b9a590]">Dosis / Target</div>
            <div className="font-mono font-bold text-[#f5efe6]">
              {evaluation.doseActual.toFixed(1)} g / {evaluation.doseTarget.toFixed(1)} g
            </div>
          </div>
          <div className="rounded border border-[#3d281b] bg-[#1b120e] px-2.5 py-2">
            <div className="text-[10px] text-[#b9a590]">Hasil · Rasio</div>
            <div className="font-mono font-bold text-[#f5efe6]">
              {evaluation.yieldActual.toFixed(1)} g · {diagnosis.ratioText}
            </div>
          </div>
          <div className="rounded border border-[#3d281b] bg-[#1b120e] px-2.5 py-2">
            <div className="text-[10px] text-[#b9a590]">Waktu Ekstraksi</div>
            <div className="font-mono font-bold text-[#f5efe6]">
              {diagnosis.shotSecondsActual} dtk{' '}
              <span className="font-sans font-normal text-[#b9a590]">
                (target {diagnosis.shotSecondsTarget})
              </span>
            </div>
          </div>
          <div className="rounded border border-[#3d281b] bg-[#1b120e] px-2.5 py-2">
            <div className="text-[10px] text-[#b9a590]">Gilingan · Crema</div>
            <div className={`font-mono font-bold ${grindColor}`}>
              {diagnosis.grindActual.toFixed(1)}{' '}
              <span className="font-sans text-[10px] font-semibold">
                ({diagnosis.grindStatus === 'IDEAL' ? 'Ideal' : diagnosis.grindStatus === 'TERLALU HALUS' ? 'Halus' : 'Kasar'})
              </span>
            </div>
          </div>
          <div className="col-span-2 flex items-center justify-between gap-2 rounded border border-[#4f3422] bg-[#1b120e] px-2.5 py-2">
            <div>
              <div className="text-[10px] text-[#b9a590]">Varian Biji · Roasting</div>
              <div className="font-semibold text-[#f5efe6]">
                {diagnosis.beanName}{' '}
                <span className="font-normal text-[#f59e0b]">({diagnosis.roastLabel})</span>
              </div>
            </div>
            <div className="flex items-center gap-2 text-right">
              <div>
                <div className="text-[10px] text-[#b9a590]">Tebal Krema</div>
                <div className="font-mono font-bold text-[#fde68a]">
                  {diagnosis.cremaThicknessMm.toFixed(1)} mm
                </div>
              </div>
              <span
                className="inline-block h-6 w-6 shrink-0 rounded border border-white/25 shadow-inner"
                style={{ backgroundColor: diagnosis.cremaColorHex }}
                title={`Warna krema: ${diagnosis.cremaLabel}`}
                aria-hidden="true"
              />
            </div>
          </div>
          {diagnosis.milkIncluded && (
            <div className="col-span-2 flex items-center justify-between rounded border border-[#2f5c46]/80 bg-[#12241a] px-3 py-2">
              <div>
                <div className="text-[10px] text-[#70a68b]">Susu &amp; Microfoam</div>
                <div className="font-mono font-bold text-[#f5efe6]">
                  {diagnosis.milkTempActual}°C{' '}
                  <span className="font-sans font-normal text-[#b9a590]">
                    (target {diagnosis.milkTempTarget}°C)
                  </span>{' '}
                  · Busa {diagnosis.milkFoamActual}%
                  <span className="font-sans font-normal text-[#b9a590]">
                    /{diagnosis.milkFoamTarget}%
                  </span>
                </div>
              </div>
              <span className="text-right text-[11px] font-semibold text-[#6ee7b7]">
                {diagnosis.milkStatus}
              </span>
            </div>
          )}
        </div>

        {/* Actionable Barista Advice */}
        <div className="mt-3.5 rounded border border-[#462f21] bg-[#180f0b] px-3 py-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#f59e0b]">
            Saran Barista · Krema: {diagnosis.cremaLabel} ({diagnosis.cremaThicknessMm.toFixed(1)} mm)
          </div>
          <ul className="mt-1.5 space-y-1 text-xs text-[#e7dacf] leading-relaxed">
            {diagnosis.advice.map((tip, i) => (
              <li key={i} className="flex gap-2">
                <span className="text-[#f59e0b] shrink-0">•</span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Actions */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onRetryRecipe}
            className="retro-btn inline-flex h-10 items-center justify-center gap-1.5 rounded border border-[#5a3d2b] bg-[#302018] px-3 text-xs sm:text-sm font-semibold text-[#f5efe6] hover:bg-[#442d21] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span>Ulangi Dial-In</span>
          </button>
          <button
            type="button"
            onClick={onNextRecipe}
            className="retro-btn inline-flex h-10 items-center justify-center gap-1.5 rounded bg-[#d97706] px-3 text-xs sm:text-sm font-bold text-[#1a110d] hover:bg-[#f59e0b] cursor-pointer"
          >
            <span>Resep Berikutnya</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          </button>
        </div>
      </div>
    </div>
  );
}
