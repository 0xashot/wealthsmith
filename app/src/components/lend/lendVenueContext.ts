/**
 * lendVenueContext — which destination the open deposit / withdraw review is for. The review modal provides it
 * (from its review model); the flow and the confirm sheet under it read it. Absent = Kamino, so every existing
 * Kamino surface — the suggestion cards, the walkthrough, /testing — behaves exactly as before.
 */
import { createContext } from "react";
import type { LendVenueId } from "../../suggestions/lendExecution/lendExecutionContracts";

export const LendVenueContext = createContext<LendVenueId>("kamino");

/**
 * KAMINO VAULT ONLY: which vault the open review is for, and its name. The modal provides it; the flow sends the
 * address with every plan request and checks the plan against it; the confirm sheet names the vault. null elsewhere.
 */
export const LendVaultContext = createContext<{ address: string; name: string | null } | null>(null);
