/** Every gold case of /testing/gold, in the order to go through them. */
import type { GoldCaseGroup } from "./goldCase";
import { GOAL_CASES } from "./goalCases";
import { DASHBOARD_CASES } from "./dashboardCases";
import { SUGGESTION_CASES } from "./suggestionCases";
import { PORTFOLIO_CASES } from "./portfolioCases";
import { PLAN_CASES } from "./planCases";
import { BUYING_CASES } from "./buyingCases";
import { SELLING_CASES } from "./sellingCases";

export const GOLD_CASE_GROUPS: GoldCaseGroup[] = [
  { letter: "A", title: "Goal page: Investments", cases: GOAL_CASES },
  { letter: "B", title: "Dashboard: allocation card", cases: DASHBOARD_CASES },
  { letter: "C", title: "Other suggestions beside RWA", cases: SUGGESTION_CASES },
  { letter: "D", title: "Portfolio and other gold tokens", cases: PORTFOLIO_CASES },
  { letter: "E", title: "Monthly plan", cases: PLAN_CASES },
  { letter: "F", title: "Buying PAXG", cases: BUYING_CASES },
  { letter: "G", title: "Selling PAXG", cases: SELLING_CASES },
];
