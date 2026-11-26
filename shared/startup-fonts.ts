import { useEffect, useRef, useState } from "react";
import { reportError, reportInfo } from "./observability";

const FONT_LOAD_DEADLINE_MS = 3000;

export function useStartupFontDeadline(fontsLoaded: boolean, fontError: Error | null): boolean {
  const startedAt = useRef(Date.now());
  const deadlineFired = useRef(false);
  const lateLoadReported = useRef(false);
  const errorReported = useRef(false);
  const [deadlineReached, setDeadlineReached] = useState(false);

  useEffect(() => {
    if (fontError) {
      if (!errorReported.current) {
        errorReported.current = true;
        reportError(fontError, "startup_fonts", {
          dependency: "expo_fonts",
          errorMessage: fontError.message,
        });
      }
      return;
    }

    if (fontsLoaded) {
      if (deadlineFired.current && !lateLoadReported.current) {
        lateLoadReported.current = true;
        reportInfo({
          operation: "startup_fonts",
          reason: "late_load",
          elapsedMs: Date.now() - startedAt.current,
          fontsLoaded: true,
        });
      }
      return;
    }

    if (deadlineFired.current) return;

    const timer = setTimeout(() => {
      deadlineFired.current = true;
      setDeadlineReached(true);
      reportInfo({
        operation: "startup_fonts",
        reason: "deadline",
        elapsedMs: Date.now() - startedAt.current,
        fontsLoaded: false,
      });
    }, FONT_LOAD_DEADLINE_MS);

    return () => clearTimeout(timer);
  }, [fontsLoaded, fontError]);

  return deadlineReached;
}
