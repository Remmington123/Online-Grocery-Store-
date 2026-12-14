import type { Metadata } from "next";
import Link from "next/link";
import { formatMoney } from "@groceryy/shared";
import { PortalShell, ComingSoon } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { ADMIN_NAV } from "./nav";

export const metadata: Metadata = { title: "Admin" };

type Money = {
  businessCashMinor: number;
  depositsHeldMinor: number;
  feeRevenueMinor: number;
  floatsOutstandingMinor: number;
  customerCreditMinor: number;
  pendingPayments: { count: number; amountMinor: number };
  goodwillMinor: number;
  commissionMinor: number;
  storePayablesMinor: number;
  cashoutsPendingMinor: number;
  approvals: { credits: number; cashouts: number };
  ledgerBalanced: boolean;
};

type Overview = Record<"customers" | "merchants" | "shoppers" | "drivers" | "support" | "admins" | "zones" | "feeRules" | "suspended", number>;

export default async function AdminHome() {
  const me = await requireRole(["admin"], "/admin");
  const [r, money] = await Promise.all([apiGet<Overview>("/admin/overview"), apiGet<Money>("/admin/money")]);
  const o = r.ok ? r.data : null;
  const mo = money.ok ? money.data : null;
  const usd = (n: number) => formatMoney(n, "USD");

  const people: [string, number | undefined, string][] = [
    ["Customers", o?.customers, "/admin/users?role=customer"],
    ["Personal shoppers", o?.shoppers, "/admin/users?role=shopper"],
    ["Delivery partners", o?.drivers, "/admin/users?role=driver"],
    ["Merchants", o?.merchants, "/admin/users?role=merchant"],
    ["Support agents", o?.support, "/admin/users?role=support"],
    ["Suspended accounts", o?.suspended, "/admin/users"],
    ["Active delivery zones", o?.zones, "/admin/zones"],
    ["Active fee rules", o?.feeRules, "/admin/fees"],
  ];

  const moneyTiles: [string, string, string | null][] = mo
    ? [
        ["Payments to check", `${mo.pendingPayments.count} · ${usd(mo.pendingPayments.amountMinor)}`, "/admin/orders?status=AWAITING_PAYMENT"],
        ["Approvals waiting", `${mo.approvals.credits + mo.approvals.cashouts}`, "/admin/approvals"],
        ["Business cash", usd(mo.businessCashMinor), null],
        ["Customer deposits held", usd(mo.depositsHeldMinor), null],
        ["Floats with shoppers", usd(mo.floatsOutstandingMinor), null],
        ["Customer credit owed", usd(mo.customerCreditMinor), null],
        ["Cash-outs to pay", usd(mo.cashoutsPendingMinor), "/admin/approvals"],
        ["Fees earned", usd(mo.feeRevenueMinor), null],
        ["Goodwill credit given", usd(mo.goodwillMinor), null],
        ["Store commission earned", usd(mo.commissionMinor), null],
        ["Owed to stores", usd(mo.storePayablesMinor), "/admin/stores"],
      ]
    : [];

  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <h1 className="text-2xl font-bold">Platform overview</h1>
      {!o && <p className="error-box mt-4">Couldn&apos;t load figures. Is the API running?</p>}

      {mo && (
        <section className="mt-5">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold">Money (USD)</h2>
            <span className={`pill ${mo.ledgerBalanced ? "bg-emerald-100 text-emerald-900" : "bg-red-100 text-red-900"}`}>
              {mo.ledgerBalanced ? "Ledger balanced" : "Ledger out of balance!"}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-3">
            {moneyTiles.map(([label, value, href]) => {
              const inner = (
                <>
                  <p className="text-sm text-stone-500">{label}</p>
                  <p className="mt-1 text-xl font-extrabold tabular-nums">{value}</p>
                </>
              );
              return href ? (
                <Link key={label} href={href} className="card hover:border-emerald-600">{inner}</Link>
              ) : (
                <div key={label} className="card">{inner}</div>
              );
            })}
          </div>
        </section>
      )}

      <h2 className="mt-6 text-lg font-bold">People & settings</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {people.map(([label, n, href]) => (
          <Link key={label} href={href} className="card hover:border-emerald-600">
            <p className="text-sm text-stone-500">{label}</p>
            <p className="mt-1 text-3xl font-extrabold tabular-nums">{n ?? "–"}</p>
          </Link>
        ))}
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <ComingSoon
          phase="Waiting on you"
          title="Needs a decision before it can be built"
          items={["Online payments: choose Pesepay or another provider, then we verify what it supports", "SMS: choose an SMS / WhatsApp provider (messages are already queued under Messages)"]}
        />
      </div>
    </PortalShell>
  );
}
