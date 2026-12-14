"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

export type PhotoRef = { id: string; kind: string; itemId: string | null; createdAt: string };

const KIND_LABEL: Record<string, string> = {
  RECEIPT: "Receipt",
  SUBSTITUTION: "Swap",
  ITEM: "Item",
  PICKUP: "Collected",
  DELIVERY: "Delivered",
};

/** Thumbnails; each opens the full photo in a new tab. Photos are private: the API checks access. */
export function PhotoStrip({ photos, title = "Photos" }: { photos: PhotoRef[]; title?: string }) {
  if (photos.length === 0) return null;
  return (
    <div>
      <p className="mb-2 text-sm font-semibold">{title}</p>
      <div className="flex flex-wrap gap-2">
        {photos.map((p) => (
          <a key={p.id} href={`/api/photos/${p.id}`} target="_blank" rel="noreferrer" className="group relative block">
            {/* eslint-disable-next-line @next/next/no-img-element -- private, auth-checked images can't go through next/image */}
            <img src={`/api/photos/${p.id}`} alt={KIND_LABEL[p.kind] ?? "Photo"} className="h-24 w-24 rounded-xl border border-stone-200 object-cover group-hover:opacity-90" />
            <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 text-[10px] font-semibold text-white">{KIND_LABEL[p.kind] ?? p.kind}</span>
          </a>
        ))}
      </div>
    </div>
  );
}

/** Camera / gallery button. On phones `capture` opens the back camera directly. */
export function PhotoUpload({ orderId, kind, itemId, label }: { orderId: string; kind: string; itemId?: string; label: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(file: File) {
    if (file.size > 6 * 1024 * 1024) return setError("That photo is over 6 MB. Try a smaller one.");
    setPending(true);
    setError(null);
    const fd = new FormData();
    fd.append("photo", file);
    const qs = new URLSearchParams({ kind, ...(itemId ? { itemId } : {}) });
    try {
      const res = await fetch(`/api/orders/${orderId}/photos?${qs}`, { method: "POST", body: fd });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? "Upload failed");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && send(e.target.files[0])} />
      <button type="button" className="btn-ghost py-1.5 text-sm" disabled={pending} onClick={() => input.current?.click()}>
        {pending ? "Uploading…" : `📷 ${label}`}
      </button>
      {error && <span className="text-sm text-red-700">{error}</span>}
    </span>
  );
}
