import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { upcomingDeliveryDates } from "@/lib/pricing";
import { CheckoutForm } from "./checkout-form";

export default async function CheckoutPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/checkout");
  const phoneLocal = "0" + user.phone.slice(4);
  return <CheckoutForm userName={user.name} userPhone={phoneLocal} dates={upcomingDeliveryDates()} />;
}
