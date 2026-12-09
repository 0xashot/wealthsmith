/**
 * smithTextSegments — Smith AI's replies arrive as text with light Markdown from the model (Ashot, 2026-12-09:
 * "instead of bold texts it shows ** **"). Only bold is turned into formatting; everything else stays
 * the plain text it is (line breaks are kept by the panel's `white-space: pre-wrap`).
 *
 * - `**words**` → bold.
 * - A `**` with no partner is dropped, so a reply that is still being typed never flashes asterisks.
 * - Heading marks at the start of a line (`## Title`) are dropped; the title stays as text.
 */
export interface SmithTextSegment {
  text: string;
  bold: boolean;
}

export function smithTextSegments(raw: string): SmithTextSegment[] {
  const text = raw.replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, "");
  const parts = text.split("**");
  // Odd-indexed parts sit between a pair of markers. With an even number of parts the last marker
  // has no partner: its tail is plain text.
  const paired = parts.length % 2 === 1 ? parts.length : parts.length - 1;
  const segments: SmithTextSegment[] = [];
  parts.forEach((part, i) => {
    if (part === "") return;
    const bold = i % 2 === 1 && i < paired;
    const last = segments[segments.length - 1];
    if (last && last.bold === bold) last.text += part;
    else segments.push({ text: part, bold });
  });
  return segments;
}
