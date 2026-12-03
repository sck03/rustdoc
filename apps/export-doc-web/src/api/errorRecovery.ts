import { ApiError, ApiResponseFormatError, type ApiErrorResponse } from "./index.ts";

export function readErrorResponse(error: ApiError): Partial<ApiErrorResponse> | null {
  try {
    const value: unknown = JSON.parse(error.responseText);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

/** Resolve uncertain writes by receipt; never automatically resend the mutation. */
export function requiresReceipt(error: unknown): boolean {
  if (error instanceof ApiError) {
    const response = readErrorResponse(error);
    if (response?.retryability === "CheckReceipt" || response?.outcome === "Unknown" || response?.outcome === "PartiallyCommitted" || response?.outcome === "Committed") return true;
    if (response?.outcome === "NotCommitted") return false;
    return [500, 502, 503, 504].includes(error.status);
  }
  return error instanceof ApiResponseFormatError || error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError");
}
