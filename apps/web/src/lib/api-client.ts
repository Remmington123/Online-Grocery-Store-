"use client";

export type ApiError = { message: string; fieldErrors?: Record<string, string>; status: number };

/** Call the API from the browser (same-origin /api proxy, cookie sent automatically). */
export async function api<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err: ApiError = {
      status: res.status,
      message: (Array.isArray(data?.message) ? data.message[0] : data?.message) ?? `Request failed (${res.status})`,
      fieldErrors: data?.fieldErrors,
    };
    throw err;
  }
  return data as T;
}

export function errorMessage(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return String((e as { message: string }).message);
  return "Something went wrong. Please try again.";
}
