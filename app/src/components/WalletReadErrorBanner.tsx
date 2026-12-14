/**
 * WalletReadErrorBanner — the wallet could not be read and there is no earlier read to show (walletReadFailure,
 * 2026-12-14). The modal banner (InfoBanner, components/alert.md) in its warning tone, in one row: warning icon,
 * the message, then Refresh — which reads the wallet again.
 *
 * `role="alert"`: it says the figures below are missing, so it is announced at once.
 */
import ButtonIcon from "./ButtonIcon";
import triangleAlertUrl from "../../../assets/icons/ui/triangle-alert.svg";
import { LIVE_WALLET_REFRESH } from "../state/approvedCopy";

export default function WalletReadErrorBanner({ message, onRefresh }: { message: string; onRefresh: () => void }) {
  return (
    <div className="alert alert--info alert--warning alert--inline" role="alert">
      <span className="alert__icon"><ButtonIcon src={triangleAlertUrl} size={16} /></span>
      <div className="alert__content">
        <p className="alert__description">{message}</p>
      </div>
      <button type="button" className="alert__action" onClick={onRefresh}>
        {LIVE_WALLET_REFRESH}
      </button>
    </div>
  );
}
