/**
 * sanctumList.fixtures — reading Sanctum's LST list (2026-12-14).
 *   SLS-1 the list is parsed for symbol, name, PROGRAM and POOL; "token_program" is never mistaken for the program;
 *         a pool that is not an address is dropped; a block without a mint or symbol is skipped
 *   SLS-2 a token is labelled "Sanctum" only on Sanctum's own programs (its two stake-pool forks and Infinity);
 *         Lido's stSOL says "Lido"; an SPL stake-pool token (BNSOL, PSOL, …) carries no protocol label
 *   SLS-3 the wallet row follows the label: protocol only when there is one; the token is still an LST
 *   SLS-4 APY: a list token's own pool is read directly and identity-checked, and a list token is NEVER scanned for;
 *         both wallet reads pass the list's pools to the APY reader
 *   SLS-5 a pool is used only if it is this token's, owned by a stake-pool program, and updated this epoch or the
 *         last; a pool that did not grow shows no APY (never "0.00%") unless it keeps 100% of the rewards
 *   SLS-6 a token with no protocol shows its own name under its symbol, and is never "your Sanctum position"
 */
import { readFileSync } from "node:fs";
import type { FixtureCheck } from "./fixtureCheck";
import { parseSanctumLstList, sanctumListPools, sanctumProtocolLabel } from "../../wallet/sanctumLsts";
import { toTokenPosition } from "../../wallet/portfolioPositionDerivation";
import { apyFromStakePool, stakePoolUsable } from "../../wallet/lstApy";

const HSOL = "he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A";
const BNSOL = "BNso1VUJnh4zcfpZa6986Ea66P6TCp59hvtNJ8b1X85";
const INF = "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm";
const STSOL = "7dHbWXmci3dT8UFYWYZweBLXgycu7Y3iL6trKn1Y7ARj";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

/** Four real entries of the list (shape as served on 2026-12-14), one malformed pool, one block with no symbol. */
const SAMPLE = `
[[sanctum_lst_list]]
mint = "${HSOL}"
token_program = "${TOKEN_PROGRAM}"
name = "Helius Staked SOL"
symbol = "hSOL"
logo_uri = "https://example.invalid/hSOL.png"
decimals = 9
[sanctum_lst_list.pool]
program = "SanctumSpl"
pool = "3wK2g8ZdzAH8FJ7PKr2RcvGh7V9VYson5hrVsJM5Lmws"
validator_list = "TCxWHorDSe3vWydw6MGwyexcqm3ZU9RT7VTqiCcN6y9"

[[sanctum_lst_list]]
mint = "${BNSOL}"
token_program = "${TOKEN_PROGRAM}"
name = "Binance Staked SOL"
symbol = "BNSOL"
decimals = 9
[sanctum_lst_list.pool]
program = "Spl"
pool = "Hr9pzexrBge3vgmBNRR8u42CNQgBXdHm4UkUN2DH4a7r"

[[sanctum_lst_list]]
mint = "${INF}"
token_program = "${TOKEN_PROGRAM}"
name = "Infinity"
symbol = "INF"
decimals = 9
[sanctum_lst_list.pool]
program = "SPool"
program_id = "5ocnV1qiCgaQR8Jb8xWnVbApfaygJ8tNoZfgPwsgx9kx"

[[sanctum_lst_list]]
mint = "${STSOL}"
token_program = "${TOKEN_PROGRAM}"
name = "Lido Staked SOL"
symbol = "stSOL"
decimals = 9
[sanctum_lst_list.pool]
program = "Lido"

[[sanctum_lst_list]]
mint = "BadPoo1111111111111111111111111111111111111"
token_program = "${TOKEN_PROGRAM}"
name = "Bad pool"
symbol = "badSOL"
decimals = 9
[sanctum_lst_list.pool]
program = "SanctumSpl"
pool = "not an address"

[[sanctum_lst_list]]
mint = "NoSymbo1111111111111111111111111111111111111"
token_program = "${TOKEN_PROGRAM}"
name = "No symbol"
`;

export function runSanctumListFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const map = parseSanctumLstList(SAMPLE);

  add("SLS-1: the list is parsed for symbol, name, program and pool; token_program is not the program; a bad pool is dropped; no symbol → skipped",
    map.size === 5
      && JSON.stringify(map.get(HSOL)) === JSON.stringify({ symbol: "hSOL", name: "Helius Staked SOL", program: "SanctumSpl", pool: "3wK2g8ZdzAH8FJ7PKr2RcvGh7V9VYson5hrVsJM5Lmws" }) // its logo_uri (example.invalid) is not on the allow-listed icon hosts, so no logo (2026-12-14)
      && map.get(BNSOL)?.program === "Spl" && map.get(BNSOL)?.pool === "Hr9pzexrBge3vgmBNRR8u42CNQgBXdHm4UkUN2DH4a7r"
      && map.get(INF)?.program === "SPool" && map.get(INF)?.pool === undefined
      && map.get(STSOL)?.program === "Lido" && map.get(STSOL)?.pool === undefined
      && map.get("BadPoo1111111111111111111111111111111111111")?.pool === undefined
      && [...map.values()].every((i) => i.program !== TOKEN_PROGRAM),
    JSON.stringify([...map.values()].map((i) => `${i.symbol}:${i.program}:${i.pool ? "pool" : "-"}`)));

  add("SLS-2: \"Sanctum\" only on Sanctum's own programs; stSOL is Lido; an SPL stake-pool token has no protocol label",
    sanctumProtocolLabel("SanctumSpl") === "Sanctum" && sanctumProtocolLabel("SanctumSplMulti") === "Sanctum" && sanctumProtocolLabel("SPool") === "Sanctum"
      && sanctumProtocolLabel("Lido") === "Lido"
      && sanctumProtocolLabel("Spl") === undefined && sanctumProtocolLabel("Marinade") === undefined && sanctumProtocolLabel("ReservePool") === undefined
      // An entry with no program at all (an older list shape) keeps the old label.
      && sanctumProtocolLabel(undefined) === "Sanctum",
    "labels");

  const account = (mint: string) => ({ account: { data: { parsed: { info: { mint, tokenAmount: { amount: "2000000000", decimals: 9, uiAmount: 2 } } } } } });
  const hsol = toTokenPosition(account(HSOL), map);
  const bnsol = toTokenPosition(account(BNSOL), map);
  const stsol = toTokenPosition(account(STSOL), map);
  add("SLS-3: the wallet row follows the label — hSOL \"Sanctum\", stSOL \"Lido\", BNSOL none; all three are still LSTs",
    hsol?.protocol === "Sanctum" && stsol?.protocol === "Lido" && bnsol != null && !("protocol" in bnsol)
      && [hsol, bnsol, stsol].every((p) => p?.type === "lst" && p.detection === "recognized_lst_mint" && p.source === "sanctum")
      && bnsol.symbol === "BNSOL" && bnsol.name === "Binance Staked SOL",
    JSON.stringify([hsol?.protocol, bnsol?.protocol, stsol?.protocol]));

  const pools = sanctumListPools(map);
  const apy = readFileSync(`${process.cwd()}/src/wallet/lstApy.ts`, "utf8");
  const hook = readFileSync(`${process.cwd()}/src/wallet/useWalletPortfolio.ts`, "utf8");
  add("SLS-4: a list token's own pool is read directly and identity-checked; a list token is never scanned for; the wallet read passes the pools",
    pools.size === 5 && pools.get(HSOL) === "3wK2g8ZdzAH8FJ7PKr2RcvGh7V9VYson5hrVsJM5Lmws" && pools.has(STSOL) && pools.get(STSOL) === undefined
      && sanctumListPools(undefined).size === 0
      && apy.includes("const known = lstIdentityByMint(mint)?.expectedPool ?? listPools?.get(mint);")
      && apy.split("if (stakePoolUsable({ owner: pool.account.owner.toBase58(), poolMint: pool.account.data.poolMint.toBase58(), lastUpdateEpoch: pool.account.data.lastUpdateEpoch }, mint, timing.epoch))").length - 1 === 1
      && apy.includes("if (!stakePoolUsable({ owner: pool.account.owner.toBase58(), poolMint: pool.account.data.poolMint.toBase58(), lastUpdateEpoch: pool.account.data.lastUpdateEpoch }, mint, timing.epoch)) break;")
      && apy.indexOf("if (listPools?.has(mint)) return;") > -1 && apy.indexOf("if (listPools?.has(mint)) return;") < apy.indexOf("connection.getProgramAccounts(")
      && hook.includes("mod.fetchLstApys(connection, mints, list.sanctumListPools(sanctumMap), healthyPools)")
      && hook.includes("fetchLstApys(connection, apyMints, sanctumMap, healthyPools)"),
    `pools=${pools.size}`);
  const SPL = "SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy";
  const usable = (over: Partial<{ owner: string; poolMint: string; lastUpdateEpoch: unknown }>) => stakePoolUsable({ owner: SPL, poolMint: HSOL, lastUpdateEpoch: 1114, ...over }, HSOL, 1114);
  const figures = (now: number, last: number, fee?: [number, number]) => ({ totalLamports: now, poolTokenSupply: 1_000_000, lastEpochTotalLamports: last, lastEpochPoolTokenSupply: 1_000_000, ...(fee ? { epochFee: { numerator: fee[0], denominator: fee[1] } } : {}) });
  const grew = apyFromStakePool(figures(1_000_150, 1_000_000, [25, 1000]), 338.7);
  add("SLS-5: a pool must be this token's, on a stake-pool program and fresh; no growth → no APY, unless the pool keeps 100%",
    usable({}) && usable({ lastUpdateEpoch: 1113 }) && !usable({ lastUpdateEpoch: 1112 }) && !usable({ lastUpdateEpoch: 984 })
      && !usable({ poolMint: BNSOL }) && !usable({ owner: "11111111111111111111111111111111" })
      && usable({ owner: "SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY" }) && usable({ owner: "SPMBzsVUuoHA4Jm6KunbsotaahvVikZs1JyTW6iJvbn" })
      && grew != null && grew > 5 && grew < 5.3
      && apyFromStakePool(figures(1_000_000, 1_000_000, [25, 1000]), 338.7) === undefined
      && apyFromStakePool(figures(1_000_000, 1_000_000), 338.7) === undefined
      && apyFromStakePool(figures(1_000_000, 1_000_000, [100, 100]), 338.7) === 0
      && apyFromStakePool(figures(999_000, 1_000_000, [100, 100]), 338.7) === undefined
      && apyFromStakePool(figures(0, 1_000_000), 338.7) === undefined,
    `grew=${grew}`);

  const staked = readFileSync(`${process.cwd()}/src/components/PortfolioStakedAssets.tsx`, "utf8");
  const po = readFileSync(`${process.cwd()}/src/suggestions/positionOptimizationAssessment.ts`, "utf8");
  add("SLS-6: a token with no protocol shows its own name under its symbol, and is never \"your Sanctum position\"",
    staked.includes('subLabel={(p) => p.protocol ?? (p.source === "sanctum" ? p.name : undefined)}')
      && po.includes('protocolId: p.protocol ?? (p.source !== "wallet" && p.source !== "sanctum" ? p.source : null)'),
    "wiring");
  return checks;
}
