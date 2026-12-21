import assert from "node:assert/strict";
import { test } from "node:test";
import { findItem } from "../src/content/menu.ts";
import { clampGuests, defaultExtras, plan } from "../src/lib/planner.ts";

test("guest counts are kept within sensible bounds", () => {
  assert.equal(clampGuests(3), 10);
  assert.equal(clampGuests(99999), 3000);
  assert.equal(clampGuests(Number.NaN), 10);
  assert.equal(clampGuests(120.6), 121);
});

test("an office lunch gets rice boxes", () => {
  const result = plan({ event: "office", guests: 100 });
  assert.equal(result.style, "box");
  assert.equal(result.main, "nb-ayam-bakar");
  assert.deepEqual(result.lines, [{ id: "nb-ayam-bakar", qty: 100 }]);
  assert.equal(result.subtotal, 3_800_000);
  assert.equal(result.perGuest, 38_000);
  assert.equal(result.leadDays, 2);
  assert.equal(result.servers, 0);
});

test("a big wedding gets the wedding package, a small one a premium buffet or boxes", () => {
  assert.equal(plan({ event: "wedding", guests: 300 }).main, "pr-pernikahan");
  assert.equal(plan({ event: "wedding", guests: 120 }).main, "pr-kenduri");
  const tiny = plan({ event: "wedding", guests: 30 });
  assert.equal(tiny.style, "box");
  assert.ok(tiny.notes.includes("buffetMin"));
  assert.equal(tiny.main, "nb-bento-premium");
});

test("the budget picks the best main dish that fits", () => {
  assert.equal(plan({ event: "office", guests: 80, budget: 50_000 }).main, "nb-rendang");
  assert.equal(plan({ event: "office", guests: 80, budget: 40_000 }).main, "nb-ayam-bakar");
  assert.equal(plan({ event: "gathering", guests: 100, budget: 100_000 }).main, "pr-priangan");
  const tight = plan({ event: "office", guests: 80, budget: 20_000 });
  assert.equal(tight.main, "nb-ayam-kremes");
  assert.equal(tight.overBudget, true);
  assert.ok(tight.notes.includes("overBudget"));
});

test("the wedding package is never offered for other events or small weddings", () => {
  assert.notEqual(plan({ event: "gathering", guests: 400, budget: 500_000 }).main, "pr-pernikahan");
  assert.notEqual(plan({ event: "wedding", guests: 150, budget: 500_000 }).main, "pr-pernikahan");
  assert.equal(plan({ event: "wedding", guests: 250, budget: 500_000 }).main, "pr-pernikahan");
});

test("a buffet is refused below its minimum and quantities never go below the minimum order", () => {
  const small = plan({ event: "birthday", guests: 30, style: "buffet" });
  assert.equal(small.style, "box");
  assert.ok(small.notes.includes("buffetMin"));
  const few = plan({ event: "office", guests: 12 });
  assert.deepEqual(few.lines, [{ id: "nb-ayam-bakar", qty: 20 }]);
  assert.ok(few.notes.includes("minQty"));
  assert.equal(few.perGuest, Math.round((20 * 38_000) / 12));
});

test("extras follow the event and their own minimums", () => {
  const seminar = plan({ event: "seminar", guests: 60, extras: defaultExtras("seminar") });
  assert.deepEqual(seminar.lines.map((line) => line.id), ["nb-ayam-bakar", "cb-satu-sesi"]);
  const wedding = plan({ event: "wedding", guests: 150, extras: defaultExtras("wedding") });
  assert.deepEqual(wedding.lines.map((line) => line.id), ["pr-kenduri", "pl-es-buah", "pd-sate"]);
  const large = plan({ event: "gathering", guests: 400, style: "buffet", extras: { stall: true } });
  assert.deepEqual(large.lines.map((line) => line.id), ["pr-nusantara", "pd-sate", "pd-bakso"]);
  const packaged = plan({ event: "wedding", guests: 300, extras: { stall: true } });
  assert.ok(packaged.notes.includes("stallIncluded"));
  assert.equal(packaged.lines.length, 1);
  const tiny = plan({ event: "birthday", guests: 20, extras: { drinks: true, snack: true, stall: true } });
  assert.ok(tiny.notes.includes("extrasSkipped"));
  assert.deepEqual(tiny.lines.map((line) => line.id), ["nb-ayam-bakar", "sn-tampah"]);
});

test("every planned line respects the item's minimum order", () => {
  for (const event of ["wedding", "office", "gathering", "birthday", "seminar", "other"] as const) {
    for (const guests of [10, 25, 49, 50, 80, 199, 200, 650, 3000]) {
      for (const style of ["auto", "box", "buffet"] as const) {
        const result = plan({ event, guests, style, extras: { snack: true, drinks: true, stall: true } });
        for (const line of result.lines) assert.ok(line.qty >= findItem(line.id)!.min, `${event} ${guests} ${style} ${line.id}`);
        assert.ok(result.subtotal > 0);
      }
    }
  }
});

test("buffets come with servers", () => {
  assert.equal(plan({ event: "gathering", guests: 100 }).servers, 3);
  assert.equal(plan({ event: "wedding", guests: 500 }).servers, 11);
});
