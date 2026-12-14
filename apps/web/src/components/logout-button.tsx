"use client";

import { useRouter } from "next/navigation";
import { api } from "@/lib/api-client";

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      className="rounded-full border border-stone-300 px-3 py-1.5 font-medium text-stone-700 hover:border-stone-500"
      onClick={async () => {
        await api("POST", "/auth/logout").catch(() => null);
        router.replace("/");
        router.refresh();
      }}
    >
      Log out
    </button>
  );
}
