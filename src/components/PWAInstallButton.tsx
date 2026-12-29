import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        className="retro-btn inline-flex h-8 items-center gap-1.5 rounded border border-[#f59e0b]/70 bg-[#3a2610]/92 px-2.5 text-[11px] font-bold text-[#fde68a] hover:bg-[#4d3214] whitespace-nowrap cursor-pointer"
        title="Download & install Bar Coffe Masnur gratis ke perangkat Anda"
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="retro-btn inline-flex h-8 items-center gap-1.5 rounded border border-[#f59e0b]/70 bg-[#3a2610]/92 px-2.5 text-[11px] font-bold text-[#fde68a] hover:bg-[#4d3214] whitespace-nowrap cursor-pointer"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span>Install</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#120b08]/80 p-4">
            <div className="w-full max-w-sm rounded-md border border-[#5a3d2b] bg-[#211510] p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold text-[#f5efe6]">
                  Install di iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="rounded p-1 text-[#c7b5a1] hover:bg-[#36241a] hover:text-[#f5efe6] cursor-pointer"
                  aria-label="Tutup panduan"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-xs sm:text-sm text-[#e7dacf] leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#f59e0b]">1.</span>
                  <span>
                    Ketuk ikon <strong className="inline-flex items-center gap-1 text-[#fde68a]"><Share className="inline h-3.5 w-3.5" /> Bagikan</strong> di bar bawah Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#f59e0b]">2.</span>
                  <span>
                    Gulir lalu pilih <strong className="text-[#fde68a]">Tambah ke Layar Utama</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#f59e0b]">3.</span>
                  <span>
                    Ketuk <strong className="text-[#fde68a]">Tambah</strong> — game siap dimainkan &amp; update otomatis saat online!
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="retro-btn mt-4 h-10 w-full rounded bg-[#d97706] text-xs sm:text-sm font-bold text-[#1a110d] hover:bg-[#f59e0b] cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
