"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Same-origin by default (next.config.ts proxies /api -> FastAPI). Override only to call the API directly.
export const API = process.env.NEXT_PUBLIC_API_URL ?? "";
const ROLE_KEY = "vf.user";

export type DemoUser = { id: string; org_id: string; role: string; name: string };

let urlSeatAppliedFor = "";

export function getUserId(): string {
  if (typeof window === "undefined") return "supplier";
  // Bookmarkable seats (/app/bank?as=bank_b) are applied ONCE per URL. Re-reading the param on every call made a later
  // seat switch (⌘K) snap back to the bookmarked seat; found by the Playwright workspace suite.
  const href = window.location.pathname + window.location.search;
  const fromUrl = new URLSearchParams(window.location.search).get("as");
  if (fromUrl && urlSeatAppliedFor !== href) {
    urlSeatAppliedFor = href;
    localStorage.setItem(ROLE_KEY, fromUrl);
  }
  return localStorage.getItem(ROLE_KEY) ?? "supplier";
}

export function setUserId(id: string) {
  localStorage.setItem(ROLE_KEY, id);
  window.dispatchEvent(new Event("vf-user"));
}

export function useUserId(): string {
  const [id, setId] = useState("supplier");
  useEffect(() => {
    const sync = () => setId(getUserId());
    sync();
    window.addEventListener("vf-user", sync);
    return () => window.removeEventListener("vf-user", sync);
  }, []);
  return id;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T = any>(path: string, init: RequestInit & { json?: unknown; as?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { "X-Demo-User": init.as ?? getUserId() };
  let body = init.body;
  if (init.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.json);
  }
  const res = await fetch(`${API}${path}`, { ...init, body, headers: { ...headers, ...(init.headers as object) } });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, data?.detail ? String(data.detail) : res.statusText);
  return data as T;
}

/** Poll an endpoint; re-fetches when the demo user changes. */
export function usePoll<T>(path: string | null, intervalMs = 2000) {
  const user = useUserId();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const seq = useRef(0); // only the newest request may write state (a slow answer for a previous seat must not win)
  const load = useCallback(async () => {
    if (!path) return;
    const mine = ++seq.current;
    try {
      const d = await api<T>(path, { as: user });
      if (alive.current && mine === seq.current) {
        setData(d);
        setError(null);
      }
    } catch (e: any) {
      if (alive.current && mine === seq.current) setError(e.message);
    }
  }, [path, user]);
  useEffect(() => {
    alive.current = true;
    load();
    if (!intervalMs) return;
    const t = setInterval(load, intervalMs);
    return () => {
      alive.current = false;
      clearInterval(t);
    };
  }, [load, intervalMs]);
  return { data, error, reload: load };
}

export { pkr, short } from "./format";

export const BANK_COLORS: Record<string, string> = {
  bank_a: "#1f9e8f",
  bank_b: "#3b5ba5",
  bank_c: "#e08e0b",
};
