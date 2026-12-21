"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { chatCopy, type ChatCopy } from "@/content/chat";
import { findItem, unitLabel } from "@/content/menu";
import { days, eventLabel, site, zones, type Lang } from "@/content/site";
import { quickReply } from "@/lib/chat/quick";
import type { Action, Card, ChatReply } from "@/lib/chat/types";
import { adminStatus, formatDate, todayKey, weekdayOf, type AdminStatus } from "@/lib/dates";
import { clock, count, rupiah } from "@/lib/format";
import { images } from "@/lib/images";
import { lineTotal, subtotalOf, type QuoteLine } from "@/lib/quote";
import { Icon } from "./Icon";
import { useLang } from "./LangProvider";
import { ItemArt } from "./Packages";
import { useQuote } from "./QuoteProvider";

type Message = { id: string; role: "user" | "assistant"; content: string; cards?: Card[]; memo?: string; fresh?: boolean };

const STORE = "dulang-chat:v1";
const SEEN = "dulang-chat-seen";
const MAX_SENT = 12;
const MAX_KEPT = 40;

let counter = 0;
const newId = () => `${Date.now().toString(36)}${(counter++).toString(36)}`;

/* ---------- small pieces ---------- */

/** The launcher's mark: a food cover on a tray, with steam that keeps rising. */
function DomeMark({ size = 30 }: { size?: number }) {
  return (
    <svg className="dome-mark" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <g className="dome-steam" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M15 11c-1.8-2.2 1.8-3.8 0-6.4" />
        <path d="M25 11c-1.8-2.2 1.8-3.8 0-6.4" />
      </g>
      <path d="M7 28a13 13 0 0 1 26 0Z" fill="currentColor" />
      <circle cx="20" cy="13.4" r="2.2" fill="currentColor" />
      <path d="M4.5 31.5h31" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M12.5 25a8 8 0 0 1 5-6" fill="none" stroke="var(--dome-shine, #d8962a)" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

const glyphs: Record<string, string> = {
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6",
  calendar: "M5 6h14v14H5V6Zm0 4.5h14M9 3.5v4M15 3.5v4",
  truck: "M3 6.5h10.5v9.5H3V6.5Zm10.5 3.5h3.7L20.5 13.5V16h-7v-6ZM7.2 18.5a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4Zm9.6 0a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4Z",
  wallet: "M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3M4 7.5V17a2 2 0 0 0 2 2h14v-4M4 7.5C4 8.5 5 8 6.5 8H20v4M20 12h-4a1.5 1.5 0 0 0 0 3h4v-3Z",
  reset: "M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5",
  send: "M12 19V5M6 11l6-6 6 6",
};

function Glyph({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={glyphs[name]} />
    </svg>
  );
}

/** Paragraphs, "- " lists and **bold**. Nothing else is interpreted. */
function inline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const match of text.matchAll(/\*\*([^*]+)\*\*/g)) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    nodes.push(<strong key={key++}>{match[1]}</strong>);
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  let paragraph: string[] = [];
  let key = 0;
  const flush = () => {
    if (paragraph.length) blocks.push(<p key={key++}>{inline(paragraph.join(" "))}</p>);
    if (list.length)
      blocks.push(
        <ul key={key++}>
          {list.map((item, index) => (
            <li key={index}>{inline(item)}</li>
          ))}
        </ul>,
      );
    paragraph = [];
    list = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const bullet = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (bullet) {
      if (paragraph.length) flush();
      list.push(bullet[1]!);
    } else if (!line) flush();
    else {
      if (list.length) flush();
      paragraph.push(line.replace(/^#{1,6}\s+/, ""));
    }
  }
  flush();
  return <>{blocks}</>;
}

/** Reveals a fresh answer a few words at a time, like someone typing. */
function Typewriter({ text, onDone }: { text: string; onDone: () => void }) {
  const [shown, setShown] = useState(0);
  const words = text.split(/(\s+)/);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onDone();
      return;
    }
    let index = 0;
    const timer = window.setInterval(() => {
      index += 2;
      setShown(index);
      if (index >= words.length) {
        window.clearInterval(timer);
        onDone();
      }
    }, 26);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per message
  }, []);
  const partial = words.slice(0, shown).join("");
  // Close an open ** so half-typed bold does not flash raw asterisks.
  const balanced = (partial.match(/\*\*/g)?.length ?? 0) % 2 ? `${partial}**` : partial;
  return <Markdown text={balanced} />;
}

function ItemTile({ id }: { id: string }) {
  const item = findItem(id)!;
  const photo = item.image ? images[item.image] : undefined;
  if (photo) return <Image src={photo} alt="" width={160} height={120} sizes="160px" className="cw-item-photo" />;
  return (
    <span className="cw-item-tile">
      <ItemArt item={item} size={30} />
    </span>
  );
}

/* ---------- cards ---------- */

function ItemsCard({ ids, t, lang }: { ids: string[]; t: ChatCopy; lang: Lang }) {
  const quote = useQuote();
  return (
    <div className="cw-items" role="list">
      {ids.map((id) => {
        const item = findItem(id);
        if (!item) return null;
        const inQuote = quote.lines.some((line) => line.id === id);
        return (
          <div className="cw-item" role="listitem" key={id}>
            <ItemTile id={id} />
            <div className="cw-item-body">
              <b>{item.name}</b>
              <span>
                {rupiah(item.price)}/{unitLabel[item.unit][lang]} · {t.min} {count(item.min)}
              </span>
            </div>
            <button type="button" className={`cw-item-add ${inQuote ? "is-done" : ""}`} disabled={inQuote} onClick={() => quote.add(id)}>
              <Icon name={inQuote ? "check" : "plus"} size={14} />
              {inQuote ? t.added : t.add}
            </button>
          </div>
        );
      })}
    </div>
  );
}

function Lines({ lines, lang }: { lines: QuoteLine[]; lang: Lang }) {
  return (
    <ul>
      {lines.map((line) => {
        const item = findItem(line.id);
        if (!item) return null;
        return (
          <li key={line.id}>
            <span>
              {item.name}
              <small>
                {count(line.qty)} {unitLabel[item.unit][lang]} × {rupiah(item.price)}
              </small>
            </span>
            <b>{rupiah(lineTotal(line))}</b>
          </li>
        );
      })}
    </ul>
  );
}

function AddedCard({ lines, t, lang, onOpen }: { lines: QuoteLine[]; t: ChatCopy; lang: Lang; onOpen: () => void }) {
  const quote = useQuote();
  return (
    <div className="cw-receipt">
      <div className="cw-receipt-head">
        <span className="cw-tick">
          <Icon name="check" size={14} />
        </span>
        {t.addedTitle}
      </div>
      <Lines lines={lines} lang={lang} />
      {quote.lines.length > 0 && (
        <button type="button" className="cw-checkout" onClick={onOpen}>
          <span>{t.openQuote}</span>
          <b>{rupiah(quote.totals.subtotal)}</b>
          <Icon name="arrow" size={16} />
        </button>
      )}
    </div>
  );
}

function PlanCard({ card, t, lang, onUse, latest }: { card: Extract<Card, { type: "plan" }>; t: ChatCopy; lang: Lang; onUse: () => void; latest: boolean }) {
  const subtotal = subtotalOf(card.lines);
  const perGuest = Math.round(subtotal / card.guests);
  const over = Boolean(card.budget && perGuest > card.budget);
  return (
    <div className="cw-receipt cw-plan">
      <div className="cw-receipt-head">
        <span className="cw-tick is-plan">
          <Icon name="clipboard" size={14} />
        </span>
        <span>
          {t.planTitle} {count(card.guests)} {t.guests}
          {card.event !== "other" && <small>{eventLabel(card.event, lang)}</small>}
        </span>
      </div>
      <Lines lines={card.lines} lang={lang} />
      <div className="cw-plan-total">
        <span>
          {t.estimate}
          <small className={over ? "is-over" : ""}>
            {rupiah(perGuest)} {t.perGuest}
            {card.budget ? ` · ${t.budget} ${rupiah(card.budget)}` : ""}
          </small>
        </span>
        <b>{rupiah(subtotal)}</b>
      </div>
      {latest && (
        <button type="button" className="cw-checkout" onClick={onUse}>
          <span>{t.usePlan}</span>
          <Icon name="arrow" size={16} />
        </button>
      )}
    </div>
  );
}

function DateCard({ card, t, lang }: { card: Extract<Card, { type: "date" }>; t: ChatCopy; lang: Lang }) {
  const quote = useQuote();
  const ok = card.verdict === "open" || card.verdict === "limited";
  const offer = ok ? card.date : card.verdict === "full" ? card.next : card.verdict === "lead" || card.verdict === "past" ? card.earliest : undefined;
  const used = Boolean(offer && quote.event.date === offer);
  return (
    <div className={`cw-date is-${card.verdict}`}>
      <div className="cw-date-main">
        <span className="cw-date-leaf" aria-hidden="true">
          <small>{formatDate(card.date, lang, { short: true }).split(" ")[1]}</small>
          <b>{Number(card.date.slice(8))}</b>
        </span>
        <span>
          <b>{formatDate(card.date, lang)}</b>
          <em>{t.verdict[card.verdict]}</em>
        </span>
      </div>
      {offer && (
        <div className="cw-date-foot">
          {!ok && (
            <span>
              {card.verdict === "full" ? t.nextOpen : t.earliest}: <b>{formatDate(offer, lang, { short: true })}</b>
            </span>
          )}
          <button type="button" disabled={used} onClick={() => quote.patchEvent({ date: offer })}>
            <Icon name={used ? "check" : "calendar"} size={14} /> {used ? t.dateUsed : t.useDate}
          </button>
        </div>
      )}
    </div>
  );
}

function ZonesCard({ highlight, t, lang }: { highlight?: string; t: ChatCopy; lang: Lang }) {
  const quote = useQuote();
  return (
    <div className="cw-list">
      <b>{t.zonesTitle}</b>
      <ul>
        {zones.map((zone) => (
          <li key={zone.id} className={zone.id === highlight ? "is-today" : ""}>
            <button type="button" onClick={() => quote.patchEvent({ zone: zone.id })} aria-pressed={quote.event.zone === zone.id}>
              <span>
                {zone.name[lang]}
                <small>{zone.freeFrom ? `${t.freeFrom} ${rupiah(zone.freeFrom)}` : t.noFree}</small>
              </span>
              <span>{rupiah(zone.fee)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PaymentCard({ t }: { t: ChatCopy }) {
  return (
    <div className="cw-list cw-checks">
      <b>{t.paymentTitle}</b>
      <ul>
        {t.payment.map((line) => (
          <li key={line}>
            <Icon name="check" size={14} />
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

function HoursCard({ t, lang }: { t: ChatCopy; lang: Lang }) {
  const today = weekdayOf(todayKey());
  const order = [1, 2, 3, 4, 5, 6, 0];
  const sep = lang === "id" ? "." : ":";
  return (
    <div className="cw-list">
      <b>{t.hoursTitle}</b>
      <ul>
        {order.map((day) => {
          const hours = site.hours[day];
          return (
            <li key={day} className={day === today ? "is-today" : ""}>
              <div>
                <span>
                  {days[lang][day]}
                  {day === today && <em>{t.today}</em>}
                </span>
                <span>{hours ? `${clock(hours.open, sep)}–${clock(hours.close, sep)}` : t.closed}</span>
              </div>
            </li>
          );
        })}
      </ul>
      <p>
        {t.delivery}, {clock(site.delivery.from, sep)}–{clock(site.delivery.until, sep)}
      </p>
    </div>
  );
}

function TastingCard({ t, onGo }: { t: ChatCopy; onGo: () => void }) {
  return (
    <a className="cw-studio cw-tasting" href="#jadwal" onClick={onGo}>
      <small>Test food</small>
      <b>{t.tastingTitle}</b>
      <span>
        {rupiah(site.tasting.price)} {t.tastingText}
      </span>
      <em>
        {t.tastingCta} <Icon name="arrow" size={13} />
      </em>
    </a>
  );
}

function StudioCard({ t }: { t: ChatCopy }) {
  return (
    <a className="cw-studio" href={`${site.agency.url}/?ref=dulang-laras-chat`} target="_blank" rel="noopener">
      <small>{t.studioKicker}</small>
      <b>{t.studioTitle}</b>
      <span>{t.studioText}</span>
      <em>
        {t.studioCta} <Icon name="arrow-up" size={13} />
      </em>
    </a>
  );
}

function statusLine(status: AdminStatus, t: ChatCopy, lang: Lang): string {
  const sep = lang === "id" ? "." : ":";
  if (status.open) return `${t.adminOn} ${clock(status.closesAt, sep)}`;
  return `${t.adminOff} ${status.today ? "" : `${days[lang][status.opensDay]} `}${clock(status.opensAt, sep)}`;
}

/* ---------- the widget ---------- */

export function ChatWidget() {
  const { lang } = useLang();
  const quote = useQuote();
  const t = chatCopy[lang];
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [chips, setChips] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [nudge, setNudge] = useState(false);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const quoteLines = useRef<QuoteLine[]>([]);
  quoteLines.current = quote.lines;

  // Restore this visitor's own conversation. It never leaves the browser except as chat history.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || "null") as { messages?: Message[]; chips?: string[] } | null;
      if (Array.isArray(saved?.messages)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring after hydration
        setMessages(saved.messages.slice(-MAX_KEPT).map((message) => ({ ...message, fresh: false })));
        if (Array.isArray(saved?.chips)) setChips(saved.chips.slice(0, 4));
      }
    } catch {
      /* a broken store just means a fresh start */
    }
    setReady(true);
    const seen = (() => {
      try {
        return localStorage.getItem(SEEN) === "1";
      } catch {
        return true;
      }
    })();
    const timer = seen ? 0 : window.setTimeout(() => setNudge(true), 4500);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORE, JSON.stringify({ messages: messages.slice(-MAX_KEPT).map(({ fresh: _fresh, ...rest }) => rest), chips }));
    } catch {
      /* storage may be unavailable */
    }
  }, [ready, messages, chips]);

  useEffect(() => {
    const tick = () => setStatus(adminStatus());
    tick();
    const timer = window.setInterval(tick, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const markSeen = useCallback(() => {
    setNudge(false);
    try {
      localStorage.setItem(SEEN, "1");
    } catch {
      /* ignore */
    }
  }, []);

  // Other parts of the page ("Tanya Laras") can open the chat.
  useEffect(() => {
    const onOpen = () => {
      markSeen();
      setOpen(true);
    };
    window.addEventListener("dulang:chat", onOpen);
    return () => window.removeEventListener("dulang:chat", onOpen);
  }, [markSeen]);

  const scrollDown = useCallback((smooth = true) => {
    const el = log.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  useEffect(() => {
    if (open) scrollDown();
  }, [messages, busy, open, scrollDown]);

  // Open: focus the input, lock the page behind on phones, close on Escape.
  useEffect(() => {
    if (!open) return;
    const phone = window.matchMedia("(max-width: 560px)").matches;
    if (phone) document.documentElement.classList.add("cw-lock");
    const focusTimer = window.setTimeout(() => {
      if (!phone) input.current?.focus();
      scrollDown(false);
    }, 60);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !quote.open) {
        setOpen(false);
        launcher.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.classList.remove("cw-lock");
      document.removeEventListener("keydown", onKey);
      window.clearTimeout(focusTimer);
    };
  }, [open, quote.open, scrollDown]);

  const toggle = () => {
    markSeen();
    setOpen((value) => !value);
  };

  const openQuote = useCallback(() => {
    setOpen(false);
    quote.setOpen(true);
  }, [quote]);

  const apply = useCallback(
    (actions: Action[]) => {
      for (const action of actions) {
        if (action.type === "add") for (const line of action.lines) quote.add(line.id, line.qty);
        if (action.type === "plan") quote.replace(action.lines, { guests: action.guests, ...(action.event !== "other" ? { type: action.event } : {}) });
        if (action.type === "open") window.setTimeout(openQuote, 1400);
      }
    },
    [quote, openQuote],
  );

  const send = async (text: string) => {
    const content = text.trim().slice(0, 500);
    if (!content || busy) return;
    const userMessage: Message = { id: newId(), role: "user", content };
    const history = [...messages, userMessage];
    setMessages(history);
    setDraft("");
    setChips([]);
    setBusy(true);
    const payload = history.slice(-MAX_SENT).map((message) => ({
      role: message.role,
      content: message.memo ? `${message.content}\n${message.memo}` : message.content,
    }));
    const lines = quoteLines.current;
    let reply: Omit<ChatReply, "mode"> & { mode?: ChatReply["mode"] };
    const started = Date.now();
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: payload, lang, quote: lines }),
        signal: AbortSignal.timeout(28_000),
      });
      if (!response.ok) throw new Error(String(response.status));
      reply = (await response.json()) as ChatReply;
      if (typeof reply?.reply !== "string") throw new Error("bad reply");
    } catch {
      // Offline, rate limited or slow: answer here from the same menu data.
      reply = quickReply(payload, lang, new Date(), lines);
    }
    // A short pause feels like someone reading the message, even when the answer is instant.
    const wait = 650 - (Date.now() - started);
    if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
    setMessages((prev) => [...prev, { id: newId(), role: "assistant" as const, content: reply.reply, cards: reply.cards ?? [], memo: reply.memo, fresh: true }].slice(-MAX_KEPT));
    setChips(reply.chips?.slice(0, 4) ?? []);
    setBusy(false);
    apply(reply.actions ?? []);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(draft);
  };

  const reset = () => {
    setMessages([]);
    setChips([]);
    setDraft("");
    input.current?.focus();
  };

  const settle = useCallback((id: string) => {
    setMessages((prev) => prev.map((message) => (message.id === id ? { ...message, fresh: false } : message)));
  }, []);

  const empty = messages.length === 0;
  const raised = quote.lines.length > 0 && !quote.open;
  const lastId = messages[messages.length - 1]?.id;

  return (
    <>
      <div className={`cw-launch-wrap ${raised ? "is-raised" : ""} ${open ? "is-open" : ""}`}>
        {nudge && !open && (
          <div className="cw-nudge" role="status">
            <button type="button" className="cw-nudge-text" onClick={toggle}>
              {t.nudge}
            </button>
            <button type="button" className="cw-nudge-x" aria-label={t.nudgeClose} onClick={markSeen}>
              <Icon name="close" size={12} />
            </button>
          </div>
        )}
        <button ref={launcher} type="button" className="cw-launcher" aria-label={open ? t.close : t.launcher} aria-expanded={open} aria-controls="dulang-chat" onClick={toggle}>
          <span className="cw-launcher-ring" aria-hidden="true" />
          <span className="cw-launcher-icon cw-launcher-cup">
            <DomeMark size={32} />
          </span>
          <span className="cw-launcher-icon cw-launcher-x">
            <Icon name="close" size={24} />
          </span>
          {!open && nudge && <span className="cw-launcher-dot" aria-hidden="true" />}
        </button>
      </div>

      <div id="dulang-chat" className={`cw-panel ${open ? "is-open" : ""}`} role="dialog" aria-modal="false" aria-label={t.launcher} inert={!open}>
        <header className="cw-head">
          <span className="cw-avatar" aria-hidden="true">
            <DomeMark size={24} />
            <i />
          </span>
          <span className="cw-head-text">
            <b>
              {t.title} <small>{t.role}</small>
            </b>
            <small>{status ? statusLine(status, t, lang) : t.online}</small>
          </span>
          {!empty && (
            <button type="button" className="cw-head-btn" onClick={reset} aria-label={t.reset} title={t.reset}>
              <Glyph name="reset" size={18} />
            </button>
          )}
          <button type="button" className="cw-head-btn cw-head-cart" onClick={openQuote} aria-label={t.quote} title={t.quote}>
            <Icon name="clipboard" size={18} />
            {quote.lines.length > 0 && <span className="cw-head-count">{quote.lines.length}</span>}
          </button>
          <button
            type="button"
            className="cw-head-btn"
            onClick={() => {
              setOpen(false);
              launcher.current?.focus();
            }}
            aria-label={t.close}
            title={t.close}
          >
            <Icon name="close" size={18} />
          </button>
        </header>

        <div className="cw-log" ref={log} aria-live="polite">
          {empty && (
            <div className="cw-welcome">
              <span className="cw-welcome-cup" aria-hidden="true">
                <DomeMark size={44} />
              </span>
              <h2>
                {t.hello} <em>{t.helloAccent}</em>
              </h2>
              <p>{t.intro}</p>
              <div className="cw-starters">
                {t.starters.map((starter) => (
                  <button key={starter.label} type="button" onClick={() => void send(starter.text)}>
                    <span className="cw-starter-icon">
                      <Glyph name={starter.icon} size={17} />
                    </span>
                    {starter.label}
                  </button>
                ))}
              </div>
              <button type="button" className="cw-try" onClick={() => void send(t.tryText)}>
                <small>{t.tryLabel}</small>
                <span>“{t.tryText}”</span>
              </button>
            </div>
          )}

          {messages.map((message) =>
            message.role === "user" ? (
              <div key={message.id} className="cw-msg cw-user">
                <p>{message.content}</p>
              </div>
            ) : (
              <div key={message.id} className="cw-msg cw-bot">
                <span className="cw-bot-avatar" aria-hidden="true">
                  <DomeMark size={16} />
                </span>
                <div className="cw-bot-body">
                  <div className="cw-bubble">{message.fresh ? <Typewriter text={message.content} onDone={() => settle(message.id)} /> : <Markdown text={message.content} />}</div>
                  {!message.fresh &&
                    message.cards?.map((card, index) => (
                      <div className="cw-card-wrap" key={index}>
                        {card.type === "items" && <ItemsCard ids={card.ids} t={t} lang={lang} />}
                        {card.type === "added" && <AddedCard lines={card.lines} t={t} lang={lang} onOpen={openQuote} />}
                        {card.type === "plan" && <PlanCard card={card} t={t} lang={lang} latest={message.id === lastId && !busy} onUse={() => void send(t.usePlanText)} />}
                        {card.type === "date" && <DateCard card={card} t={t} lang={lang} />}
                        {card.type === "zones" && <ZonesCard highlight={card.highlight} t={t} lang={lang} />}
                        {card.type === "payment" && <PaymentCard t={t} />}
                        {card.type === "hours" && <HoursCard t={t} lang={lang} />}
                        {card.type === "tasting" && <TastingCard t={t} onGo={() => setOpen(false)} />}
                        {card.type === "studio" && <StudioCard t={t} />}
                      </div>
                    ))}
                </div>
              </div>
            ),
          )}

          {busy && (
            <div className="cw-msg cw-bot" aria-label={t.typing}>
              <span className="cw-bot-avatar" aria-hidden="true">
                <DomeMark size={16} />
              </span>
              <div className="cw-typing" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
            </div>
          )}
        </div>

        <div className="cw-foot">
          {chips.length > 0 && !busy && (
            <div className="cw-chips">
              {chips.map((chip) => (
                <button key={chip} type="button" onClick={() => void send(chip)}>
                  {chip}
                </button>
              ))}
            </div>
          )}
          <form className="cw-form" onSubmit={submit}>
            <textarea
              ref={input}
              rows={1}
              value={draft}
              maxLength={500}
              placeholder={t.placeholder}
              aria-label={t.placeholder}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void send(draft);
                }
              }}
            />
            <button type="submit" className="cw-send" disabled={!draft.trim() || busy} aria-label={t.send}>
              <Glyph name="send" size={18} />
            </button>
          </form>
          <p className="cw-credit">
            {t.footer}{" "}
            <a href={`${site.agency.url}/?ref=dulang-laras-chat`} target="_blank" rel="noopener">
              {site.agency.name}
            </a>
          </p>
        </div>
      </div>
    </>
  );
}
