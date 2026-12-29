/**
 * NoTotal — a card's total that cannot be shown: "—", and on hover or keyboard focus why (Ashot, 2026-12-28, D9: "remove
 * 'Excludes positions without a sourced price.' if in total we show —, show on hover why"). The box is the donut's own.
 */
export default function NoTotal({ reason }: { reason: string }) {
  return (
    <span className="no-total" tabIndex={0} role="img" aria-label={reason}>
      —
      <span className="donut__popover no-total__reason" aria-hidden="true">{reason}</span>
    </span>
  );
}
