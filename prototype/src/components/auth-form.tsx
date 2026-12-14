"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, register } from "@/app/actions";

export function AuthForm({ mode, next }: { mode: "login" | "register"; next: string }) {
  const [state, action, pending] = useActionState(mode === "login" ? login : register, undefined);
  const isLogin = mode === "login";
  const q = next !== "/" ? `?next=${encodeURIComponent(next)}` : "";

  return (
    <div className="card mx-auto max-w-md">
      <h1 className="text-2xl font-bold">{isLogin ? "Welcome back" : "Create your account"}</h1>
      <p className="mt-1 text-sm text-stone-600">
        {isLogin ? "Log in with your mobile number." : "It takes 30 seconds. We use your number to call about your order."}
      </p>
      <form action={action} className="mt-5 space-y-4">
        <input type="hidden" name="next" value={next} />
        {!isLogin && (
          <div>
            <label className="label" htmlFor="name">Full name</label>
            <input id="name" name="name" className="field" autoComplete="name" required />
          </div>
        )}
        <div>
          <label className="label" htmlFor="phone">Mobile number</label>
          <input
            id="phone"
            name="phone"
            type="tel"
            className="field"
            placeholder="077 123 4567"
            autoComplete="tel"
            required
          />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            className="field"
            autoComplete={isLogin ? "current-password" : "new-password"}
            minLength={6}
            required
          />
        </div>
        {state?.error && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
            {state.error}
          </p>
        )}
        <button className="btn-primary w-full" disabled={pending}>
          {pending ? "Please wait…" : isLogin ? "Log in" : "Create account"}
        </button>
      </form>
      <p className="mt-4 text-center text-sm text-stone-600">
        {isLogin ? (
          <>New here? <Link href={`/register${q}`} className="font-semibold text-emerald-800">Create an account</Link></>
        ) : (
          <>Already have an account? <Link href={`/login${q}`} className="font-semibold text-emerald-800">Log in</Link></>
        )}
      </p>
    </div>
  );
}
