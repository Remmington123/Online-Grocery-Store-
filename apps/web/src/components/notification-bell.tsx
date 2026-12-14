"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

type Note = { id: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string };

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-ZW", { day: "numeric", month: "short" });
}

/** Bell with unread count; checks for new notifications every 20 seconds. */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ unread: number; items: Note[] }>({ unread: 0, items: [] });
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/me/notifications", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setData(await res.json());
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 20_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  async function post(path: string) {
    await fetch(`/api/me/notifications/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    void load();
  }

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        aria-label={`Notifications${data.unread ? `, ${data.unread} unread` : ""}`}
        className="relative rounded-full p-2 text-stone-700 hover:bg-stone-100"
        onClick={() => setOpen((v) => !v)}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {data.unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-[11px] font-bold leading-5 text-white">
            {data.unread > 9 ? "9+" : data.unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-2 w-80 max-w-[90vw] overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-stone-100 px-4 py-2.5">
            <span className="font-semibold">Notifications</span>
            {data.unread > 0 && (
              <button type="button" className="text-xs font-semibold text-emerald-700 hover:underline" onClick={() => post("read-all")}>
                Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {data.items.length === 0 && <li className="px-4 py-6 text-center text-sm text-stone-500">Nothing yet.</li>}
            {data.items.map((n) => {
              const inner = (
                <>
                  <p className={`text-sm ${n.readAt ? "text-stone-600" : "font-semibold"}`}>{n.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-sm text-stone-500">{n.body}</p>
                  <p className="mt-1 text-xs text-stone-400">{ago(n.createdAt)}</p>
                </>
              );
              const cls = `block px-4 py-3 hover:bg-stone-50 ${n.readAt ? "" : "bg-emerald-50/50"}`;
              return (
                <li key={n.id} className="border-b border-stone-100 last:border-0">
                  {n.link ? (
                    <Link href={n.link} className={cls} onClick={() => { setOpen(false); if (!n.readAt) void post(`${n.id}/read`); }}>
                      {inner}
                    </Link>
                  ) : (
                    <div className={cls}>{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
