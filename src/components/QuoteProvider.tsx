"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { findItem } from "@/content/menu";
import { cleanLines, decodeQuote, emptyEvent, normalizeQty, quoteCode, totalsOf, MAX_LINES, type EventDetails, type QuoteLine, type Totals } from "@/lib/quote";

type QuoteState = {
  /** False until the saved quote has been read from the browser. */
  ready: boolean;
  lines: QuoteLine[];
  event: EventDetails;
  totals: Totals;
  code: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Adds an item at its minimum order, or raises the quantity when it is already there. */
  add: (id: string, qty?: number) => void;
  setQty: (id: string, qty: number) => void;
  remove: (id: string) => void;
  /** Swaps the whole quote for new lines, e.g. a plan from the calculator. */
  replace: (lines: QuoteLine[], patch?: Partial<EventDetails>) => void;
  patchEvent: (patch: Partial<EventDetails>) => void;
  clear: () => void;
  /** Changes every time something is added, so the header can react. */
  lastAdded: number;
  /** True right after a quote was loaded from a share link. */
  shared: boolean;
  dismissShared: () => void;
};

const QuoteContext = createContext<QuoteState | null>(null);

const STORE = "dulang-quote:v1";

function readEvent(raw: unknown): EventDetails {
  if (!raw || typeof raw !== "object") return emptyEvent;
  const value = raw as Record<string, unknown>;
  const text = (key: string, max: number) => (typeof value[key] === "string" ? (value[key] as string).slice(0, max) : "");
  const guests = Math.round(Number(value.guests));
  const time = Number(value.time);
  return {
    name: text("name", 80),
    type: text("type", 20) as EventDetails["type"],
    guests: guests >= 1 && guests <= 10_000 ? guests : null,
    date: /^\d{4}-\d{2}-\d{2}$/.test(text("date", 10)) ? text("date", 10) : "",
    time: value.time !== null && Number.isFinite(time) && time >= 0 && time < 1440 ? time : null,
    zone: text("zone", 20),
    address: text("address", 200),
    payment: value.payment === "qris" ? "qris" : "transfer",
    note: text("note", 400),
  };
}

export function QuoteProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [lines, setLines] = useState<QuoteLine[]>([]);
  const [event, setEvent] = useState<EventDetails>(emptyEvent);
  const [open, setOpen] = useState(false);
  const [lastAdded, setLastAdded] = useState(0);
  const [shared, setShared] = useState(false);
  const [code, setCode] = useState("");

  // The quote lives in this browser only. A share link (?q=) takes priority over the saved one.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- restoring saved state after hydration */
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || "null") as { lines?: unknown; event?: unknown } | null;
      if (saved) {
        setLines(cleanLines(saved.lines));
        setEvent(readEvent(saved.event));
      }
    } catch {
      /* a broken store just means a fresh start */
    }
    try {
      const url = new URL(window.location.href);
      const fromLink = decodeQuote(url.searchParams.get("q"));
      if (fromLink) {
        setLines(fromLink.lines);
        setEvent((current) => ({ ...current, zone: fromLink.zone || current.zone, date: fromLink.date || current.date, guests: fromLink.guests ?? current.guests, type: fromLink.type || current.type }));
        setShared(true);
        setOpen(true);
      }
      if (url.searchParams.has("q")) {
        url.searchParams.delete("q");
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      }
    } catch {
      /* ignore a malformed link */
    }
    setCode(quoteCode());
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORE, JSON.stringify({ lines, event }));
    } catch {
      /* storage may be unavailable */
    }
  }, [ready, lines, event]);

  const add = useCallback((id: string, qty?: number) => {
    const item = findItem(id);
    if (!item) return;
    setLines((current) => {
      const existing = current.find((line) => line.id === id);
      if (existing) return current.map((line) => (line.id === id ? { ...line, qty: normalizeQty(item, line.qty + (qty ?? item.step)) } : line));
      if (current.length >= MAX_LINES) return current;
      return [...current, { id, qty: normalizeQty(item, qty ?? item.min) }];
    });
    setLastAdded(Date.now());
  }, []);

  const setQty = useCallback((id: string, qty: number) => {
    const item = findItem(id);
    if (!item) return;
    setLines((current) => current.map((line) => (line.id === id ? { ...line, qty: normalizeQty(item, qty) } : line)));
  }, []);

  const remove = useCallback((id: string) => setLines((current) => current.filter((line) => line.id !== id)), []);

  const replace = useCallback((next: QuoteLine[], patch?: Partial<EventDetails>) => {
    setLines(cleanLines(next));
    if (patch) setEvent((current) => ({ ...current, ...patch }));
    setLastAdded(Date.now());
  }, []);

  const patchEvent = useCallback((patch: Partial<EventDetails>) => setEvent((current) => ({ ...current, ...patch })), []);

  const clear = useCallback(() => {
    setLines([]);
    setEvent(emptyEvent);
    setShared(false);
    setCode(quoteCode());
  }, []);

  const dismissShared = useCallback(() => setShared(false), []);
  const totals = useMemo(() => totalsOf(lines, event.zone), [lines, event.zone]);

  const value: QuoteState = { ready, lines, event, totals, code, open, setOpen, add, setQty, remove, replace, patchEvent, clear, lastAdded, shared, dismissShared };
  return <QuoteContext.Provider value={value}>{children}</QuoteContext.Provider>;
}

export function useQuote(): QuoteState {
  const value = useContext(QuoteContext);
  if (!value) throw new Error("useQuote must be used inside QuoteProvider");
  return value;
}
