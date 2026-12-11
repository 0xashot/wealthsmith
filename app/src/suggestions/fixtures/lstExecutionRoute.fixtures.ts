/**
 * lstExecutionRoute.fixtures — the recorded route decision for LST Add / Convert to SOL (2026-12-10).
 *   LSR-1 the record is the product owner's own, authorized, and names Jupiter for both directions
 *   LSR-2 it covers exactly the four supported LSTs, bound by mint; anything else has no route
 *   LSR-3 the measured evidence it carries agrees with the decision at every size
 *   LSR-4 a re-measurement asks for a review only when Jupiter costs more than the pool route by over 0.10%
 */
import type { FixtureCheck } from "./fixtureCheck";
import {
  LST_EXECUTION_ROUTE_DECISION as D,
  LST_EXECUTION_ROUTE_DECISION_VALIDATION,
  ROUTE_REVIEW_THRESHOLD_BPS,
  lstExecutionRoute,
  lstRouteReviewDue,
} from "../lstExecutionRouteDecision";
import { SUPPORTED_LSTS } from "../../wallet/lstUnderlyingNormalization";

export function runLstExecutionRouteFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  add("LSR-1: the record is the product owner's own decision, authorized: a swap for both directions, providers compared, cheapest wins",
    LST_EXECUTION_ROUTE_DECISION_VALIDATION.valid && D.approverAuthorized === true && D.approverDisplayLabel === "Ashot Gyulzatyan" &&
    D.productOwnerWords === "agree, go with Jupiter for both" && D.providerSelectionWords === "Compare, cheapest wins" && D.providerSelection === "lowest_total_cost" &&
    D.route.add === "swap_lowest_cost" && D.route.convert_to_sol === "swap_lowest_cost" && D.directPoolRouteUsed === false,
    LST_EXECUTION_ROUTE_DECISION_VALIDATION.errors.join("; ") || "valid");

  const mints = Object.values(SUPPORTED_LSTS).map((l) => l.mint).sort();
  add("LSR-2: exactly the four supported LSTs, bound by mint — each has a route in both directions",
    D.products.map((p) => p.mint).sort().join() === mints.join() && D.products.length === 4 &&
    D.products.every((p) => lstExecutionRoute(p.mint, "add") === "swap_lowest_cost" && lstExecutionRoute(p.mint, "convert_to_sol") === "swap_lowest_cost"),
    D.products.map((p) => p.symbol).join(", "));
  add("LSR-2: anything else — SOL, USDC, an unknown mint — has no route",
    lstExecutionRoute("So11111111111111111111111111111111111111112", "add") === null &&
    lstExecutionRoute("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "convert_to_sol") === null &&
    lstExecutionRoute("", "add") === null, "null");

  const rows = D.products.flatMap((p) => (D.measurement.jupiter[p.symbol] ?? []).map((r) => ({ symbol: p.symbol, ...r })));
  add("LSR-3: the evidence — at every measured size, Jupiter's Add returned at least the backing, and its Convert cost under 0.20%",
    rows.length === 12 && rows.every((r) => r.addBps < 0 && r.convertBps > 0 && r.convertBps < 20) &&
    // The market's discount to backing and Jupiter's round trip: what a user actually pays is a few hundredths of a percent.
    rows.every((r) => r.addBps + r.convertBps > 0 && r.addBps + r.convertBps < 3),
    rows.map((r) => `${r.symbol} $${r.usd}: ${r.addBps}/${r.convertBps}`).join("; "));
  add("LSR-3: size barely matters up to $10,000 — under 0.01% between $100 and $10,000",
    D.products.every((p) => {
      const r = D.measurement.jupiter[p.symbol];
      return Math.abs(r[2].addBps - r[0].addBps) < 1 && Math.abs(r[2].convertBps - r[0].convertBps) < 1;
    }), "flat");

  add("LSR-4: a review is due only when Jupiter costs more than the pool route by over 0.10%; an unknown pool cost never triggers it",
    ROUTE_REVIEW_THRESHOLD_BPS === 10 && !lstRouteReviewDue(9.3, 10) && !lstRouteReviewDue(20, 10) && lstRouteReviewDue(20.1, 10) &&
    !lstRouteReviewDue(19, null) && !lstRouteReviewDue(Number.NaN, 0) && lstRouteReviewDue(10.5, 0), "threshold");
  add("LSR-4: the record does not claim the tokens are vetted, or that Jupiter is always the cheapest",
    D.doesNotClaim.some((x) => /only JitoSOL passed/.test(x)) && D.doesNotClaim.some((x) => /always the cheapest/.test(x)), "claims");
  return checks;
}
