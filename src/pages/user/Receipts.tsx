import { useNavigate } from "react-router-dom";
import { FeaturePage } from "@/components/layout/FeaturePage";
import { ReceiptHistory } from "@/components/receipts/ReceiptHistory";
import { Button } from "@/components/ui/button";
import { SEO } from "@/components/SEO";

export default function Receipts() {
  const navigate = useNavigate();
  return (
    <FeaturePage title="Transaction Receipts" description="Your deposit and withdrawal records" backTo="/wallet">
      <SEO title="Transaction Receipts | FlexiEarn" description="View, download and share your FlexiEarn deposit and withdrawal receipts." />
      <div className="grid grid-cols-2 rounded-xl bg-muted p-1">
        <Button variant="ghost" className="rounded-lg" onClick={() => navigate("/statement")}>Statement</Button>
        <Button variant="secondary" className="rounded-lg">Receipts</Button>
      </div>
      <ReceiptHistory />
    </FeaturePage>
  );
}
