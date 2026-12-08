/** Tracks the background evaluation started by the last dev-clock jump (tests await it). */
const g = globalThis as unknown as { __respecDevClockEval?: Promise<number> };

export function setLastDevClockEvaluation(p: Promise<number>): void {
  g.__respecDevClockEval = p;
}

export function lastDevClockEvaluation(): Promise<number> {
  return g.__respecDevClockEval ?? Promise.resolve(0);
}
