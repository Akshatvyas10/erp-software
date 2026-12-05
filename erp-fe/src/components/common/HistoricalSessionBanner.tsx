import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSessionMode } from "@/hooks/useSessionMode";

export function HistoricalSessionBanner() {
  const {
    selectedSession,
    currentSession,
    isPreviousSession,
    switchToCurrentSession,
  } = useSessionMode();

  if (!isPreviousSession || !selectedSession) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs sm:text-sm"
    >
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>
          Viewing historical session{" "}
          <strong className="font-semibold">{selectedSession.name}</strong> in{" "}
          <strong className="font-semibold">Read-Only Mode</strong>. Creating or
          modifying records is disabled.
        </span>
      </div>
      {currentSession && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={switchToCurrentSession}
          className="h-7 px-2.5 text-xs border-amber-300 dark:border-amber-700 bg-white/80 dark:bg-amber-950 hover:bg-amber-100 dark:hover:bg-amber-900 shrink-0 self-start sm:self-auto"
        >
          <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
          Switch to {currentSession.name}
        </Button>
      )}
    </div>
  );
}
