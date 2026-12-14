"use client";

import { useActionState } from "react";
import { adminLogin } from "@/app/actions";

export function AdminLoginForm() {
  const [state, action, pending] = useActionState(adminLogin, undefined);
  return (
    <form action={action} className="card mx-auto max-w-sm space-y-4">
      <h1 className="text-xl font-bold">Operator login</h1>
      <div>
        <label className="label" htmlFor="pin">Admin PIN</label>
        <input id="pin" name="pin" type="password" className="field" required />
      </div>
      {state?.error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{state.error}</p>}
      <button className="btn-primary w-full" disabled={pending}>Enter</button>
    </form>
  );
}
