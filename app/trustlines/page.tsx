import { TrustlineManager } from "../../components/TrustlineManager";
import { PriceHistory } from "../../components/PriceHistory";

/** Trustlines page: view, add, and remove trustlines for custom assets. */
export default function TrustlinesPage() {
  return (
    <>
      <TrustlineManager />
      <PriceHistory />
    </>
  );
}
