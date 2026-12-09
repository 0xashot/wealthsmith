/**
 * lendVenueContext — which destination the open deposit / withdraw review is for. The review modal provides it
 * (from its review model); the flow and the confirm sheet under it read it. Absent = Kamino, so every existing
 * Kamino surface — the suggestion cards, the walkthrough, /testing — behaves exactly as before.
 */
import { createContext } from "react";
import type { LendVenueId } from "../../suggestions/lendExecution/lendExecutionContracts";

export const LendVenueContext = createContext<LendVenueId>("kamino");
