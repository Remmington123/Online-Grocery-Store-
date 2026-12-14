"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, type ApiError } from "@/lib/api-client";
import { Logo } from "./logo";

export function AuthForm({ mode, next }: { mode: "login" | "register"; next: string | null }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const isLogin = mode === "login";
  const q = next ? `?next=${encodeURIComponent(next)}` : "";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setFieldErrors({});
    const fd = new FormData(e.currentTarget);
    const body = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]));
    try {
      const r = await api<{ home: string }>("POST", `/auth/${mode}`, body);
      router.replace(next ?? r.home);
      router.refresh();
    } catch (err) {
      const e2 = err as ApiError;
      setError(e2.message);
      setFieldErrors(e2.fieldErrors ?? {});
      setPending(false);
    }
  }

  const fe = (k: string) => fieldErrors[k] && <p className="mt-1 text-sm text-red-700">{fieldErrors[k]}</p>;

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <div className="card w-full max-w-md">
        <Logo />
        <h1 className="mt-4 text-2xl font-bold">{isLogin ? "Welcome back" : "Create your account"}</h1>
        <p className="mt-1 text-sm text-stone-600">{isLogin ? "Log in with your mobile number." : "We use your number to contact you about orders."}</p>
        <form onSubmit={onSubmit} className="mt-5 space-y-4" noValidate>
          {!isLogin && (
            <div>
              <label className="label" htmlFor="name">Full name</label>
              <input id="name" name="name" className="field" autoComplete="name" required />
              {fe("name")}
            </div>
          )}
          <div>
            <label className="label" htmlFor="phone">Mobile number</label>
            <input id="phone" name="phone" type="tel" className="field" placeholder="077 123 4567" autoComplete="tel" required />
            {fe("phone")}
          </div>
          {!isLogin && (
            <div>
              <label className="label" htmlFor="email">Email <span className="text-stone-400">(optional)</span></label>
              <input id="email" name="email" type="email" className="field" autoComplete="email" />
              {fe("email")}
            </div>
          )}
          <div>
            <label className="label" htmlFor="password">Password</label>
            <input id="password" name="password" type="password" className="field" autoComplete={isLogin ? "current-password" : "new-password"} required minLength={isLogin ? undefined : 8} />
            {fe("password")}
          </div>
          {error && Object.keys(fieldErrors).length === 0 && <p role="alert" className="error-box">{error}</p>}
          <button className="btn-primary w-full" disabled={pending}>
            {pending ? "Please wait…" : isLogin ? "Log in" : "Create account"}
          </button>
        </form>
        <p className="mt-4 text-center text-sm text-stone-600">
          {isLogin ? (
            <>New here? <Link className="font-semibold text-emerald-800" href={`/register${q}`}>Create an account</Link></>
          ) : (
            <>Already have an account? <Link className="font-semibold text-emerald-800" href={`/login${q}`}>Log in</Link></>
          )}
        </p>
      </div>
    </main>
  );
}

export function safeNext(v: string | string[] | undefined): string | null {
  return typeof v === "string" && v.startsWith("/") && !v.startsWith("//") ? v : null;
}
