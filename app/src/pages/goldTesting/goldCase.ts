/**
 * goldCase — one entry of the internal page /testing/gold (Ashot, 2026-12-24: "put all possible Gold cases there. I want to
 * go through them one by one"). Texts here are for the reviewer, never product copy.
 */
import type { ReactNode } from "react";

export interface GoldCase {
  /** Stable, used in the address: /testing/gold?case=<key>. */
  key: string;
  title: string;
  /** What this wallet / month / answer is, in one or two plain sentences. */
  setup: string;
  /** What to look at, one thing per line. */
  look: string[];
  /** What to press, in order, when the case is not already standing at the state it shows. */
  steps?: string[];
  /** Something that looks wrong in the product today, or that he has not decided. Shown as a warning. */
  problem?: string;
  /** The real screen. Called once, inside the case's own frame. */
  render: () => ReactNode;
}

export interface GoldCaseGroup {
  /** One letter; the cases are numbered from it: A1, A2… */
  letter: string;
  title: string;
  cases: GoldCase[];
}
