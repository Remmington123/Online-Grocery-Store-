"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/api-client";

type Row = { id: string; name: string; phone: string; email: string | null; status: string; createdAt: string };

export function CustomerLookup() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function search(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") ?? "");
    try {
      setError(null);
      setRows(await api<Row[]>("GET", `/support/customers?q=${encodeURIComponent(q)}`));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <section className="card">
      <h2 className="text-lg font-bold">Find a customer</h2>
      <form onSubmit={search} className="mt-3 flex gap-2">
        <input name="q" className="field" placeholder="Name or phone (at least 3 characters)" />
        <button className="btn-primary">Search</button>
      </form>
      {error && <p className="error-box mt-3">{error}</p>}
      {rows && (
        <table className="table mt-4">
          <thead><tr><th>Name</th><th>Phone</th><th>Status</th><th>Joined</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}><td>{r.name}</td><td>{r.phone}</td><td>{r.status}</td><td>{new Date(r.createdAt).toLocaleDateString("en-GB")}</td></tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={4} className="text-stone-500">No matches.</td></tr>}
          </tbody>
        </table>
      )}
    </section>
  );
}
