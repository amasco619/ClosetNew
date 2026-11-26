import { classifyError, ClassifiedError } from "./error-codes";

export type ErrorReport = {
  category: ClassifiedError["category"];
  code: ClassifiedError["code"];
  operation: string;
  dependency?: string;
  route?: string;
  status?: number;
  providerCode?: string;
  retryable?: boolean;
  requestId?: string;
  durationMs?: number;
  errorType?: string;
  errorMessage?: string;
};

export type InfoReport = {
  operation: string;
  reason: string;
  elapsedMs: number;
  fontsLoaded: boolean;
};

function safeReport(report: ErrorReport): ErrorReport {
  return {
    category: report.category,
    code: report.code,
    operation: report.operation.slice(0, 80),
    ...(report.dependency ? { dependency: report.dependency.slice(0, 40) } : {}),
    ...(report.route ? { route: report.route.slice(0, 120) } : {}),
    ...(typeof report.status === "number" ? { status: report.status } : {}),
    ...(report.providerCode && /^[a-z0-9_-]{1,64}$/i.test(report.providerCode)
      ? { providerCode: report.providerCode }
      : {}),
    ...(typeof report.retryable === "boolean" ? { retryable: report.retryable } : {}),
    ...(report.requestId ? { requestId: report.requestId.slice(0, 100) } : {}),
    ...(typeof report.durationMs === "number" ? { durationMs: Math.max(0, Math.round(report.durationMs)) } : {}),
    ...(report.errorType ? { errorType: report.errorType.slice(0, 40) } : {}),
    ...(report.errorMessage
      ? {
          errorMessage: report.errorMessage
            .replace(/\b(Bearer|Basic)\s+\S+/gi, "$1 [redacted]")
            .replace(/([?&](?:access_token|refresh_token|token|key|secret|code|password)=)[^&\s]*/gi, "$1[redacted]")
            .replace(/\b(access[_-]?token|refresh[_-]?token|api[_-]?key|password|secret|token)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]")
            .slice(0, 240),
        }
      : {}),
  };
}

export function reportInfo(report: InfoReport): void {
  const safe = {
    operation: report.operation.slice(0, 80),
    reason: report.reason.slice(0, 40),
    elapsedMs: Number.isFinite(report.elapsedMs) ? Math.max(0, Math.round(report.elapsedMs)) : 0,
    fontsLoaded: report.fontsLoaded,
  };
  try {
    console.info(JSON.stringify({ type: "event", severity: report.reason === "deadline" ? "warning" : "info", ...safe }));
  } catch {
    // Observability must never interrupt startup.
  }
}

export function reportError(error: unknown, operation: string, context: Partial<ErrorReport> = {}): void {
  const classified = classifyError(error, context.dependency);
  const report = safeReport({
    category: context.category ?? classified.category,
    code: context.code ?? classified.code,
    operation,
    dependency: context.dependency ?? classified.dependency,
    route: context.route,
    status: context.status,
    providerCode: context.providerCode,
    retryable: context.retryable ?? classified.retryable,
    requestId: context.requestId,
    durationMs: context.durationMs,
    errorType: error instanceof Error ? error.name : typeof error,
    errorMessage: context.errorMessage,
  });
  try {
    console.error(JSON.stringify({ type: "error", ...report }));
  } catch {
    // Observability must never break the application or the error fallback.
  }
}