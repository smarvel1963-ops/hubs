// plans.js - C:\MarvelApps\photohub\www\js\lib\plans.js
// PHOTO HUB PLANS + WHAT THEY COST US (11/27, Scott: "button for storage use and prices monthly when it goes up if you go over your budgeted
// amounts make us make money on charge of what they pay vs what it cost us"; prices confirmed 11/27: "Yes, use them").
// The same numbers live in the cloud (cloud/src/index.js PLANS / EXTRA) and come back from /v1/me; these are the copy the app shows when
// it has not heard from the cloud. GB = 1,000,000,000 bytes, the way Google One and Backblaze count.
// Our cost: Backblaze B2 $6.95 per TB a month (downloads free up to 3x what is stored); Google Play keeps 15% of a subscription.

export const GB = 1e9;
export const PLANS = { base: { name: 'Base', gb: 50, price: 2.99 }, plus: { name: 'Plus', gb: 500, price: 5.99 }, max: { name: 'Max', gb: 1000, price: 9.99 } };
export const EXTRA = { gb: 500, price: 4.99 };   // each extra 500 GB past Max
export const COST_PER_TB = 6.95;                 // Backblaze B2, a month
export const PLAY_CUT = 0.15;                    // Google Play's share of a subscription
export const WARN_AT = [0.8, 0.95, 1];           // the notes on the way up

const money = (n) => Math.round(n * 100) / 100;

/** The smallest plan that holds this much: { id, name, gb, extra, price }. */
export function planFor(bytes, plans = PLANS, extra = EXTRA) {
  const gb = (Number(bytes) || 0) / GB;
  for (const id of ['base', 'plus', 'max']) if (gb <= plans[id].gb) return { id, name: plans[id].name, gb: plans[id].gb, extra: 0, price: plans[id].price };
  const blocks = Math.ceil((gb - plans.max.gb) / extra.gb);
  return { id: 'max', name: plans.max.name, gb: plans.max.gb + blocks * extra.gb, extra: blocks, price: money(plans.max.price + blocks * extra.price) };
}

/** The next step up from a plan (the price when you go over): { name, gb, price } or the next extra block on Max. */
export function nextStep(plan, plans = PLANS, extra = EXTRA) {
  if (!plan || !plans[plan.id]) return { id: 'base', name: plans.base.name, gb: plans.base.gb, extra: 0, price: plans.base.price };
  if (plan.id === 'base') return { id: 'plus', name: plans.plus.name, gb: plans.plus.gb, extra: 0, price: plans.plus.price };
  if (plan.id === 'plus') return { id: 'max', name: plans.max.name, gb: plans.max.gb, extra: 0, price: plans.max.price };
  const e = (plan.extra || 0) + 1;
  return { id: 'max', name: `${plans.max.name} + ${e * extra.gb >= 1000 ? (e * extra.gb) / 1000 + ' TB' : e * extra.gb + ' GB'}`, gb: plans.max.gb + e * extra.gb, extra: e, price: money(plans.max.price + e * extra.price) };
}

/** What storing this many bytes costs us a month at Backblaze. */
export function storageCost(bytes) { return money(((Number(bytes) || 0) / 1e12) * COST_PER_TB); }

/** A plan's money when the customer fills it: { price, play, cost, keep }. */
export function planMoney(price, gb) {
  const play = money(price * PLAY_CUT), cost = money((gb / 1000) * COST_PER_TB);
  return { price, play, cost, keep: money(price - play - cost) };
}

/** 0.8 / 0.95 / 1 - the highest note reached for used vs limit (0 = none). */
export function warnLevel(used, limit) {
  if (!limit) return 0;
  const f = used / limit;
  let lvl = 0;
  for (const w of WARN_AT) if (f >= w) lvl = w;
  return lvl;
}

/** Bytes in plan units (1 GB = 1,000,000,000 bytes) - the same units the plans and their prices use. */
export function bytesText(n) {
  n = Number(n) || 0;
  if (n >= 1e12) return `${(n / 1e12).toFixed(n >= 1e13 ? 1 : 2).replace(/\.?0+$/, '')} TB`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e11 ? 0 : 1).replace(/\.0$/, '')} GB`;
  if (n >= 1e6) return `${Math.round(n / 1e6)} MB`;
  return n ? `${Math.max(1, Math.round(n / 1e3))} KB` : '0 GB';
}
export function sizeText(gb) { return gb >= 1000 ? `${gb / 1000} TB` : `${gb} GB`; }
export function priceText(n) { return `$${Number(n).toFixed(2)}`; }
