import { useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';

interface OfflineIndicatorProps {
  isUpdating?: boolean;
}

export function OfflineIndicator({ isUpdating = false }: OfflineIndicatorProps) {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isUpdating) {
    return (
      <div className="fixed left-1/2 top-4 z-50 flex -translate-x-1/2 items-center gap-2 rounded-md border border-[#10b981] bg-[#10291d]/95 px-3.5 py-2 text-xs font-semibold text-[#a7f3d0] shadow-xl">
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#6ee7b7]" />
        <span>Memperbarui ke versi terbaru…</span>
      </div>
    );
  }

  if (isOnline) return null;

  return (
    <div className="fixed bottom-3 left-3 z-50 flex items-center gap-2 rounded-md border border-[#f59e0b]/70 bg-[#2a1a10]/95 px-3 py-1.5 text-xs font-semibold text-[#fde68a] shadow-lg">
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#f59e0b]" />
      <span>Mode Offline — game tetap bisa dimainkan</span>
    </div>
  );
}
