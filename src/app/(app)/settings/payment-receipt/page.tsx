import { Suspense } from "react";
import { PaymentReceiptForm } from "@/components/settings/payment-receipt-form";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { getSettings } from "@/server/settings";

export default function PaymentReceiptSettingsPage() {
  return <Suspense fallback={<p>Loading payment and receipt settings…</p>}><PaymentReceiptSettings /></Suspense>;
}

async function PaymentReceiptSettings() {
  const session = await requireSession();
  const settings = await getSettings(prisma, session.user.id);
  return <section>
    <h2 className="text-2xl font-semibold">Payment &amp; Receipt</h2>
    <p className="mt-2 text-sm text-muted-foreground">Default payment method, receipt numbering, and printable receipt details. Preview uses sample data.</p>
    <PaymentReceiptForm settings={settings} />
  </section>;
}
