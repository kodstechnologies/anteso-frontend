import { formatDegreeAfterValue } from "./shared/mainTestTableDisplay";

export const CENTRAL_BEAM_ALLOWED_OPERATORS = ["<", ">"] as const;
export type CentralBeamOperator = (typeof CENTRAL_BEAM_ALLOWED_OPERATORS)[number];

/** Normalize stored/CSV central beam tolerance operator to '<' or '>' (default '<'). */
export function normalizeCentralBeamOperator(raw: unknown): CentralBeamOperator {
  const s = String(raw ?? "").trim().replace(/\s+/g, "").toLowerCase();
  if (s === ">" || s === ">=" || s === "≥" || s === "gt" || s === "gte" || s.startsWith("greater")) {
    return ">";
  }
  return "<";
}

/** Evaluate central beam tilt: '<' passes when observed <= tolerance; '>' passes when observed > tolerance. */
export function evaluateCentralBeamTilt(
  observedRaw: unknown,
  toleranceRaw: unknown,
  operatorRaw: unknown
): { remark: "Pass" | "Fail" | ""; pass: boolean } {
  const obsText = String(observedRaw ?? "").trim();
  const tolText = String(toleranceRaw ?? "").trim();
  if (!obsText || !tolText) {
    return { remark: "", pass: false };
  }
  const observed = parseFloat(obsText);
  const tolerance = parseFloat(tolText);
  if (Number.isNaN(observed) || Number.isNaN(tolerance)) {
    return { remark: "", pass: false };
  }
  const operator = normalizeCentralBeamOperator(operatorRaw);
  const pass = operator === "<" ? observed <= tolerance : observed > tolerance;
  return {
    remark: pass ? "Pass" : "Fail",
    pass,
  };
}

/** Format central beam observed tilt for display (degree symbol after value). */
export function formatCentralBeamObservedTilt(value: unknown): string {
  return formatDegreeAfterValue(value);
}
