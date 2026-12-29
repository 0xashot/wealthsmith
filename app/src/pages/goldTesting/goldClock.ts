/**
 * goldClock — the clock of ONE case's frame on /testing/gold. Waiting 90 seconds, 3 minutes, a day or a month is not something
 * to do by hand, so inside that frame "now" can be moved on. Only ever installed there (GoldCaseFrame): the frame is its own
 * document, so no other page's clock changes. Timers keep running at their real speed.
 */
const RealDate = Date;
let offsetMs = 0;
const listeners = new Set<() => void>();

export function installGoldClock(): void {
  if ((globalThis as { __goldClock?: boolean }).__goldClock) return;
  (globalThis as { __goldClock?: boolean }).__goldClock = true;
  const now = () => RealDate.now() + offsetMs;
  globalThis.Date = new Proxy(RealDate, {
    construct: (target, args: unknown[]) => (args.length === 0 ? new target(now()) : Reflect.construct(target, args)),
    get: (target, key) => (key === "now" ? now : Reflect.get(target, key)),
  });
}
export function moveGoldClock(ms: number): void {
  offsetMs += ms;
  listeners.forEach((l) => l());
}
export function onGoldClockMoved(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
