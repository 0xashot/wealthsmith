/** Smith AI reply text: bold from `**…**`, nothing else interpreted (see smithTextSegments.ts). */
import { smithTextSegments } from "./smithTextSegments";

export default function SmithText({ text }: { text: string }) {
  return (
    <>
      {smithTextSegments(text).map((segment, i) =>
        segment.bold ? <strong key={i}>{segment.text}</strong> : <span key={i}>{segment.text}</span>,
      )}
    </>
  );
}
