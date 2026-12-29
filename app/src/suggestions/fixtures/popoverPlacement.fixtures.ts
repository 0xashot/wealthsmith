/** Which side an info icon's hover text opens on (components/popoverPlacement.ts; owner, 2026-12-28). */
import type { FixtureCheck } from "./fixtureCheck";
import { popoverOpensUp } from "../../components/popoverPlacement";

export function runPopoverPlacementFixtureChecks(): FixtureCheck[] {
  const up = (iconTop: number, popoverHeight: number, prefersUp = false, windowHeight = 900) =>
    popoverOpensUp({ prefersUp, iconTop, iconBottom: iconTop + 16, popoverHeight, windowHeight });
  const got = {
    room: up(400, 130), lastRow: up(803, 130), justFits: up(900 - 16 - 142, 130), onePixelShort: up(900 - 16 - 141, 130),
    upPreferred: up(400, 130, true), upNoRoom: up(60, 130, true), neitherRoomierBelow: up(80, 280, false, 300), neitherRoomierAbove: up(180, 280, false, 300),
  };
  const want = { room: false, lastRow: true, justFits: false, onePixelShort: true, upPreferred: true, upNoRoom: false, neitherRoomierBelow: false, neitherRoomierAbove: true };
  const pass = JSON.stringify(got) === JSON.stringify(want);
  return [{ name: "PP-1: \"make them open upward when there isn't enough room\" (owner, 2026-12-28) — an info icon's hover text opens on its usual side when it fits there, on the other when it does not, and on the roomier one when it fits on neither", pass, detail: pass ? "ok" : JSON.stringify(got) }];
}
