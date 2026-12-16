"use client";

import { useState } from "react";
import { FEE_CALCS, FEE_TYPES, FEE_TYPE_LABELS, SERVICES, formatMoney, parseMajor, type Currency, type FeeCalc, type FeeType, type Service } from "@groceryy/shared";
import { api, errorMessage } from "@/lib/api-client";

export type AdminFeeRule = {
  id: string;
  feeType: FeeType;
  service: Service;
  zoneId: string | null;
  calc: FeeCalc;
  value: number;
  minMinor: number | null;
  maxMinor: number | null;
  currency: Currency;
  active: boolean;
  zone?: { name: string; city?: string } | null;
  setBy?: { name: string } | null;
  updatedAt?: string;
};

const SERVICE_LABELS: Record<Service, string> = { ALL: "All services", ONLINE: "Shop Online", ANYWHERE: "Shop Anywhere", DELIVER: "Deliver for Me" };
const CALC_LABELS: Record<FeeCalc, string> = { FLAT: "Flat amount", PERCENT: "Percentage", PERCENT_MIN: "Percentage with minimum" };

/** Basis points <-> "8.5" style percent text; minor units <-> "3.00" style money text. */
const bpToText = (bp: number) => (bp / 100).toString();
const minorToText = (m: number | null) => (m === null ? "" : (m / 100).toFixed(2));

export function describe(r: AdminFeeRule): string {
  const cur = r.currency;
  const main = r.calc === "FLAT" ? formatMoney(r.value, cur) : `${bpToText(r.value)}%`;
  const min = r.calc === "PERCENT_MIN" && r.minMinor !== null ? `, min ${formatMoney(r.minMinor, cur)}` : "";
  const max = r.maxMinor !== null ? `, max ${formatMoney(r.maxMinor, cur)}` : "";
  return main + min + max;
}

export function FeeEditor({ initial, zones }: { initial: AdminFeeRule[]; zones: { id: string; name: string; city: string }[] }) {
  const [rules, setRules] = useState(initial);
  const [editing, setEditing] = useState<AdminFeeRule | "new" | null>(null);

  async function reload() {
    setRules(await api<AdminFeeRule[]>("GET", "/admin/pricing/fee-rules"));
  }

  return (
    <section className="card overflow-x-auto p-0">
      <div className="flex items-center justify-between p-4">
        <h2 className="text-lg font-bold">Fee rules</h2>
        <button className="btn-primary py-2 text-sm" onClick={() => setEditing("new")}>Add rule</button>
      </div>
      {editing && (
        <RuleForm
          rule={editing === "new" ? null : editing}
          zones={zones}
          onDone={async () => {
            setEditing(null);
            await reload();
          }}
          onCancel={() => setEditing(null)}
        />
      )}
      <table className="table">
        <thead>
          <tr><th>Fee</th><th>Applies to</th><th>Amount</th><th>Status</th><th /></tr>
        </thead>
        <tbody>
          {rules.map((r) => (
            <tr key={r.id} className={r.active ? "" : "text-stone-400"}>
              <td className="font-medium">{FEE_TYPE_LABELS[r.feeType]}</td>
              <td>{SERVICE_LABELS[r.service]}{r.zone ? ` · ${r.zone.city ? `${r.zone.city} ` : ""}${r.zone.name}` : ""} · {r.currency}</td>
              <td className="tabular-nums">{describe(r)}</td>
              <td>{r.active ? <span className="pill bg-emerald-100 text-emerald-900">Active</span> : <span className="pill bg-stone-100">Off</span>}</td>
              <td className="whitespace-nowrap text-right">
                <button className="text-emerald-800 hover:underline" onClick={() => setEditing(r)}>Edit</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function RuleForm({ rule, zones, onDone, onCancel }: { rule: AdminFeeRule | null; zones: { id: string; name: string; city: string }[]; onDone: () => void; onCancel: () => void }) {
  const [calc, setCalc] = useState<FeeCalc>(rule?.calc ?? "FLAT");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const get = (k: string) => String(fd.get(k) ?? "").trim();
    const value = parseMajor(get("value"));
    const minMinor = get("min") ? parseMajor(get("min")) : null;
    const maxMinor = get("max") ? parseMajor(get("max")) : null;
    if (value === null || value < 0) return setError(calc === "FLAT" ? "Enter an amount like 3.00" : "Enter a percentage like 8 or 8.5");
    if ((get("min") && minMinor === null) || (get("max") && maxMinor === null)) return setError("Minimum and maximum must be amounts like 1.00");
    const body = {
      feeType: get("feeType"),
      service: get("service"),
      zoneId: get("zoneId") || null,
      calc,
      value, // FLAT: cents; percent: "8.5" -> 850 basis points (same scale as cents)
      minMinor: calc === "PERCENT_MIN" ? minMinor : null,
      maxMinor,
      currency: get("currency"),
      active: fd.get("active") === "on",
    };
    setPending(true);
    setError(null);
    try {
      if (rule) await api("PUT", `/admin/pricing/fee-rules/${rule.id}`, body);
      else await api("POST", "/admin/pricing/fee-rules", body);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  }

  async function remove() {
    if (!rule || !confirm("Delete this fee rule? Turning it off keeps its history visible instead.")) return;
    try {
      await api("DELETE", `/admin/pricing/fee-rules/${rule.id}`);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const isPercent = calc !== "FLAT";
  return (
    <form onSubmit={submit} className="mx-4 mb-4 grid gap-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">{rule ? "Edit fee rule" : "New fee rule"}</p>
      <div>
        <label className="label" htmlFor="feeType">Fee</label>
        <select id="feeType" name="feeType" className="field" defaultValue={rule?.feeType ?? "SERVICE"}>
          {FEE_TYPES.map((t) => <option key={t} value={t}>{FEE_TYPE_LABELS[t]}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="service">Service</label>
        <select id="service" name="service" className="field" defaultValue={rule?.service ?? "ALL"}>
          {SERVICES.map((s) => <option key={s} value={s}>{SERVICE_LABELS[s]}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="zoneId">Zone</label>
        <select id="zoneId" name="zoneId" className="field" defaultValue={rule?.zoneId ?? ""}>
          <option value="">Every zone</option>
          {zones.map((z) => <option key={z.id} value={z.id}>{z.city} · {z.name}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="calc">Calculation</label>
        <select id="calc" className="field" value={calc} onChange={(e) => setCalc(e.target.value as FeeCalc)}>
          {FEE_CALCS.map((c) => <option key={c} value={c}>{CALC_LABELS[c]}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="value">{isPercent ? "Percentage (%)" : "Amount"}</label>
        <input id="value" name="value" className="field" inputMode="decimal" defaultValue={rule ? (rule.calc === "FLAT" ? minorToText(rule.value) : bpToText(rule.value)) : ""} required />
      </div>
      <div>
        <label className="label" htmlFor="currency">Currency</label>
        <select id="currency" name="currency" className="field" defaultValue={rule?.currency ?? "USD"}>
          <option value="USD">USD</option>
          <option value="ZWG">ZWG</option>
        </select>
      </div>
      {calc === "PERCENT_MIN" && (
        <div>
          <label className="label" htmlFor="min">Minimum amount</label>
          <input id="min" name="min" className="field" inputMode="decimal" defaultValue={minorToText(rule?.minMinor ?? null)} required />
        </div>
      )}
      <div>
        <label className="label" htmlFor="max">Maximum amount <span className="text-stone-400">(optional)</span></label>
        <input id="max" name="max" className="field" inputMode="decimal" defaultValue={minorToText(rule?.maxMinor ?? null)} />
      </div>
      <label className="flex items-center gap-2 self-end pb-3 text-sm">
        <input type="checkbox" name="active" defaultChecked={rule?.active ?? true} className="h-4 w-4 accent-emerald-700" /> Active
      </label>
      {error && <p className="error-box sm:col-span-3">{error}</p>}
      <div className="flex flex-wrap gap-2 sm:col-span-3">
        <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save rule"}</button>
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
        {rule && <button type="button" className="btn-danger ml-auto" onClick={remove}>Delete</button>}
      </div>
    </form>
  );
}
