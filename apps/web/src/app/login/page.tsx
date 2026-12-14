import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { homeFor } from "@groceryy/shared";
import { AuthForm } from "@/components/auth-form";
import { getMe } from "@/lib/api-server";

export const metadata: Metadata = { title: "Log in" };

function safeNext(v: string | string[] | undefined): string | null {
  return typeof v === "string" && v.startsWith("/") && !v.startsWith("//") ? v : null;
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = safeNext((await searchParams).next);
  const me = await getMe();
  if (me) redirect(next ?? homeFor(me.roles));
  return <AuthForm mode="login" next={next} />;
}
