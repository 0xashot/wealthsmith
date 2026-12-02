/**
 * demoTokenCheckPositions — the extra tokens Demo Mode shows so the token check has something to find: $CAT and
 * $AURA (pools of a few hundred dollars or less), Chubby (a day-old market) and one token CoinGecko does not know.
 * ANT was used first and swapped out (Ashot, 2026-12-02): it is named as a company's tokenized shares. Among 400 new,
 * trending and popular tokens no unverified MEME token still had a mint or freeze authority (launchpads revoke both),
 * so that case is covered by the fixture checks, not the demo. They are shown as tokens NOT included in totals — exactly where unverified tokens land in a real wallet —
 * so the approved demo holdings, their totals and every suggestion built on them stay as they are.
 * BONK and WIF, already in the demo holdings, show the other side: no red flags.
 */
import type { WalletPosition } from "../../wallet/walletPosition";
import { DEMO_TOKEN_CHECKS } from "./demoTokenChecks";

const row = (id: string, mint: string, uiAmount: number, decimals: number): WalletPosition => {
  const f = DEMO_TOKEN_CHECKS.find((t) => t.mint === mint);
  return {
    id: `demo-tc-${id}`,
    source: "wallet",
    type: "token",
    // How the app names a token it cannot verify; the drawer names it from CoinGecko where CoinGecko knows it.
    symbol: f?.symbol?.replace(/^\$/, "") ?? `${mint.slice(0, 4)}…${mint.slice(-4)}`,
    name: "Unknown token",
    mint,
    amount: String(Math.round(uiAmount * 10 ** decimals)),
    uiAmount,
    decimals,
  } as WalletPosition;
};

export const DEMO_TOKEN_CHECK_LEFT_OUT: readonly WalletPosition[] = [
  row("cat", "BqscMS3Kvdhp8oUSwSRBWwqstfCruyMoYVWowqB3pump", 2_400_000, 6),
  row("aura", "35Kv7XK83172amaa75erRbxuihA1eiAhGjiery2Wpump", 48_000, 6),
  row("chubby", "8GgEJE1ujS52C6TeStRSauqLYa5HFxFUUx2s7Lzkpump", 310_000, 6),
  row("unknown", "WSdemoUnknownToken1111111111111111111111111", 5_000, 6),
];
