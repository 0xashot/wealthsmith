/**
 * smithText.fixtures — Smith AI replies show bold, not asterisks (Ashot, 2026-12-09).
 *   STX-1 `**words**` becomes bold; the words around it stay plain
 *   STX-2 a `**` with no partner (a reply still being typed) is dropped, never shown
 *   STX-3 heading marks at a line start are dropped; line breaks and other text are untouched
 *   STX-4 the panel renders replies through SmithText
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { smithTextSegments } from "../../components/smithTextSegments";

const flat = (raw: string) => smithTextSegments(raw).map((s) => (s.bold ? `[${s.text}]` : s.text)).join("");

export function runSmithTextFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  const reply = "2. **Add USDC for Your Plan:** You need an additional $493.84 of USDC.";
  add("STX-1 bold pair becomes bold", flat(reply) === "2. [Add USDC for Your Plan:] You need an additional $493.84 of USDC.", flat(reply));
  add("STX-1 two pairs in one line", flat("**SOL** and **BTC**") === "[SOL] and [BTC]", flat("**SOL** and **BTC**"));
  add("STX-1 plain text unchanged", flat("No formatting here.") === "No formatting here.", flat("No formatting here."));

  add("STX-2 typing: open marker hidden", flat("3. **Your Decem") === "3. Your Decem", flat("3. **Your Decem"));
  add("STX-2 typing: a lone marker at the end", flat("Split this **") === "Split this ", flat("Split this **"));
  add("STX-2 typing: closed pair then an open one", flat("**A** then **B") === "[A] then B", flat("**A** then **B"));
  add("STX-2 no asterisks survive", !smithTextSegments("**x** y ** z").some((s) => s.text.includes("**")), JSON.stringify(smithTextSegments("**x** y ** z")));

  add("STX-3 heading marks dropped", flat("## Your Plan\nText") === "Your Plan\nText", JSON.stringify(flat("## Your Plan\nText")));
  add("STX-3 line breaks kept", flat("one\n\ntwo") === "one\n\ntwo", JSON.stringify(flat("one\n\ntwo")));
  add("STX-3 a single asterisk and a # mid-line are left alone", flat("5 * 3 = 15, item #2") === "5 * 3 = 15, item #2", flat("5 * 3 = 15, item #2"));

  const panel = readFileSync(join(process.cwd(), "src/components/AskSmithAiPanel.tsx"), "utf8");
  add("STX-4 panel renders replies through SmithText", /<SmithText text=\{isLast \? typedResponse : entry\.response\} \/>/.test(panel), "AskSmithAiPanel.tsx");
  return checks;
}
