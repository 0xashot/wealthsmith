/**
 * withdrawUsdField — the Withdraw field in DOLLARS, PURE text helpers shared by Orca's and Meteora's Withdraw dialogs
 * (2026-12-15, the owner: Max shows the whole value, "$1,339.62", not "100%"; "align Meteora to it as well").
 */

/** The dollar field's text: digits and one point, two decimals at most (the "$" and commas are shown, not kept). */
export const sanitizeUsd = (raw: string): string => {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const [whole, ...rest] = cleaned.split(".");
  const intPart = whole.replace(/^0+(?=\d)/, "").slice(0, 9);
  return rest.length === 0 ? intPart : `${intPart || "0"}.${rest.join("").slice(0, 2)}`;
};

/** "1339.62" → "$1,339.62" (as typed: "1339." stays "$1,339."). */
export const usdDisplay = (text: string): string => {
  if (text === "") return "";
  const [whole, frac] = text.split(".");
  const grouped = (whole || "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `$${grouped}${frac != null ? `.${frac}` : ""}`;
};
