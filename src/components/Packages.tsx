"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { categories, menu, tagLabel, unitLabel, type CategoryId, type Item } from "@/content/menu";
import { normalize } from "@/lib/chat/parse";
import { count, rupiah } from "@/lib/format";
import { images } from "@/lib/images";
import { Icon } from "./Icon";
import { useLang } from "./LangProvider";
import { useQuote } from "./QuoteProvider";
import { Reveal } from "./Reveal";

/** A drawn tile for items without a photo, one motif per category. */
const art: Record<CategoryId, string> = {
  "nasi-box": "M5 9h14l-1.2 9.5a1 1 0 0 1-1 .9H7.2a1 1 0 0 1-1-.9L5 9Zm-1-3h16v3H4V6Zm5 7.5h6",
  prasmanan: "M4 15a8 8 0 0 1 16 0M2.5 15h19M5 18.5h14M12 7V5",
  tumpeng: "M12 4 6.5 15h11L12 4ZM3.5 15h17c0 2.8-2.2 4.5-5 4.5h-7c-2.8 0-5-1.7-5-4.5Z",
  snack: "M4 15c2-6 14-6 16 0-2 3-14 3-16 0Zm5-4.5 1.5 5M15 10.5 13.5 15.5M12 9.5v6",
  pondokan: "M3 9l2-4h14l2 4M3 9c0 1.5 1.2 2.5 2.6 2.5S8.2 10.5 8.2 9c0 1.5 1.2 2.5 2.6 2.5s2.6-1 2.6-2.5c0 1.5 1.2 2.5 2.6 2.5S18.6 10.5 18.6 9M5 11.5V20h14v-8.5M9.5 20v-4.5h5V20",
  pelengkap: "M7 4h10l-1.4 16H8.4L7 4Zm.4 5h9.2M14 4l2-2",
};

export function ItemArt({ item, size = 44 }: { item: Item; size?: number }) {
  return (
    <span className={`item-art cat-${item.category}`} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round">
        <path d={art[item.category]} />
      </svg>
    </span>
  );
}

/** Plus, minus and a number field that keeps to the item's minimum order. */
export function Stepper({ item, qty, compact = false }: { item: Item; qty: number; compact?: boolean }) {
  const { t, lang } = useLang();
  const { setQty, remove } = useQuote();
  const [draft, setDraft] = useState<string | null>(null);
  const atMin = qty - item.step < item.min;
  return (
    <div className={`stepper ${compact ? "is-compact" : ""}`}>
      <button type="button" onClick={() => (atMin ? remove(item.id) : setQty(item.id, qty - item.step))} aria-label={`${atMin ? t.packages.remove : t.packages.less} ${item.name}`}>
        <Icon name={atMin ? "trash" : "minus"} size={16} />
      </button>
      <label>
        <span className="sr-only">
          {t.packages.qty} {item.name}
        </span>
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={draft ?? String(qty)}
          onChange={(event) => setDraft(event.target.value.replace(/\D/g, "").slice(0, 4))}
          onBlur={() => {
            if (draft !== null && draft !== "") setQty(item.id, Number(draft));
            setDraft(null);
          }}
          onKeyDown={(event) => event.key === "Enter" && (event.target as HTMLInputElement).blur()}
        />
        <small>{unitLabel[item.unit][lang]}</small>
      </label>
      <button type="button" onClick={() => setQty(item.id, qty + item.step)} aria-label={`${t.packages.more} ${item.name}`}>
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}

function ItemCard({ item }: { item: Item }) {
  const { t, lang } = useLang();
  const { lines, add } = useQuote();
  const line = lines.find((entry) => entry.id === item.id);
  const photo = item.image ? images[item.image] : undefined;
  const unit = unitLabel[item.unit][lang];
  const shownTags = (item.tags ?? []).filter((tag) => tag !== "service");
  const tags = shownTags.length ? (
    <ul className="item-tags">
      {shownTags.map((tag) => (
        <li key={tag} className={`tag tag-${tag}`}>
          {tag === "spicy" && <Icon name="flame" size={12} />}
          {tag === "veg" && <Icon name="leaf" size={12} />}
          {tag === "best" && <Icon name="star" size={12} />}
          {tagLabel[tag][lang]}
        </li>
      ))}
    </ul>
  ) : null;
  return (
    <article className={`item ${photo ? "has-photo" : "no-photo"} ${line ? "is-in" : ""}`}>
      {photo ? (
        <div className="item-media">
          <Image src={photo} alt="" sizes="(max-width: 640px) 92vw, (max-width: 1080px) 45vw, 400px" placeholder="blur" />
          {tags}
        </div>
      ) : (
        <div className="item-top">
          <ItemArt item={item} size={24} />
          {tags}
        </div>
      )}
      <div className="item-body">
        <h3>{item.name}</h3>
        <p className="item-desc">{item.desc[lang]}</p>
        <ul className="item-meta">
          <li>
            <Icon name="tag" size={14} />
            {t.packages.min} {count(item.min)} {unit}
          </li>
          <li>
            <Icon name="calendar" size={14} />
            {t.packages.lead2} {lang === "id" ? `H-${item.leadDays}` : `${item.leadDays} days ahead`}
          </li>
          {item.serves > 1 && (
            <li>
              <Icon name="users" size={14} />
              {t.packages.serves} {item.serves} {t.packages.people}
            </li>
          )}
        </ul>
        <details className="item-contents">
          <summary>
            {t.packages.contents} <Icon name="chevron" size={14} />
          </summary>
          <ul>
            {item.contents.map((entry) => (
              <li key={entry.id}>{entry[lang]}</li>
            ))}
          </ul>
        </details>
        <div className="item-foot">
          <p className="item-price">
            <b>{rupiah(item.price)}</b>
            <span>/{unit}</span>
          </p>
          {line ? (
            <Stepper item={item} qty={line.qty} />
          ) : (
            <button type="button" className="btn btn-add" onClick={() => add(item.id)}>
              <Icon name="plus" size={16} />
              {t.packages.add}
              <span className="btn-add-qty">
                {count(item.min)} {unit}
              </span>
            </button>
          )}
        </div>
        {line && (
          <p className="item-line-total" aria-live="polite">
            <Icon name="check" size={14} /> {t.packages.inQuote} · <b>{rupiah(item.price * line.qty)}</b>
          </p>
        )}
      </div>
    </article>
  );
}

export function Packages() {
  const { t, lang } = useLang();
  const [category, setCategory] = useState<CategoryId>("nasi-box");
  const [query, setQuery] = useState("");
  const tabs = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onCategory = (event: Event) => {
      const next = (event as CustomEvent<CategoryId>).detail;
      if (categories.some((entry) => entry.id === next)) {
        setCategory(next);
        setQuery("");
      }
    };
    window.addEventListener("dulang:category", onCategory);
    return () => window.removeEventListener("dulang:category", onCategory);
  }, []);

  // Keeps the chosen tab in view on narrow screens, where the tabs scroll sideways.
  useEffect(() => {
    const bar = tabs.current;
    const tab = bar?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (bar && tab) bar.scrollTo({ left: tab.offsetLeft - 16, behavior: "smooth" });
  }, [category]);

  const needle = normalize(query).trim();
  const found = useMemo(() => {
    if (!needle) return null;
    const words = needle.split(" ");
    return menu.filter((item) => {
      const hay = normalize([item.name, item.desc.id, item.desc.en, ...item.contents.flatMap((entry) => [entry.id, entry.en]), ...(item.alias ?? [])].join(" "));
      return words.every((word) => hay.includes(word));
    });
  }, [needle]);

  const shown = found ?? menu.filter((item) => item.category === category);
  const current = categories.find((entry) => entry.id === category)!;

  return (
    <section className="packages" id="paket" aria-labelledby="packages-title">
      <div className="wrap">
        <Reveal className="section-head section-head-split">
          <div>
            <p className="kicker">{t.packages.kicker}</p>
            <h2 id="packages-title">
              {t.packages.title[0]} <em>{t.packages.title[1]}</em>
            </h2>
          </div>
          <p className="section-lead">{t.packages.lead}</p>
        </Reveal>

        <div className="packages-bar">
          <div className="tabs" role="tablist" aria-label={t.packages.kicker} ref={tabs}>
            {categories.map((entry) => (
              <button key={entry.id} type="button" role="tab" aria-selected={!found && category === entry.id} onClick={() => { setCategory(entry.id); setQuery(""); }}>
                {entry.label[lang]}
                <span>{menu.filter((item) => item.category === entry.id).length}</span>
              </button>
            ))}
          </div>
          <div className="search">
            <Icon name="search" size={18} />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.packages.search} aria-label={t.packages.searchLabel} maxLength={40} />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label={t.packages.clear}>
                <Icon name="close" size={16} />
              </button>
            )}
          </div>
        </div>

        <p className="packages-blurb" aria-live="polite">
          {found ? (
            <>
              <b>{found.length}</b> {t.packages.results} “{query.trim()}”
            </>
          ) : (
            current.blurb[lang]
          )}
        </p>

        {shown.length ? (
          <div className="item-grid">
            {shown.map((item) => (
              <ItemCard key={item.id} item={item} />
            ))}
          </div>
        ) : (
          <p className="packages-none">{t.packages.none}</p>
        )}
      </div>
    </section>
  );
}
