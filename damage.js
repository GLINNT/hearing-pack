"use strict";
// Years come from each province's own table. Sources are linked on the page.
const TABLES = {
  on: { source: "the Schedule to Ontario Regulation 516/06", items: {
    "Carpet": 10, "Paint, inside": 10, "Paint, outside": 5, "Hardwood floor": 20, "Floor sanding": 5, "Parquet floor": 20, "Vinyl tile floor": 10, "Linoleum floor": 10, "Ceramic tile floor": 10,
    "Drywall repairs": 5, "Drywall replacement": 20, "Vinyl wallcovering": 10, "Mirror panels": 10, "Wood door": 20, "Patio door": 20, "Venetian blinds": 10, "Drapes": 10,
    "Cabinets and counters": 25, "Fridge": 15, "Stove": 15, "Dishwasher": 10, "Microwave": 10, "Washing machine": 15, "Clothes dryer": 15, "Window air conditioner": 10,
    "Faucet": 10, "Tub, toilet or sink": 15, "Light fixture, inside": 10, "Couch": 10 } },
  bc: { source: "BC Residential Tenancy Policy Guideline 40", items: {
    "Carpet": 12, "Paint, inside": 6, "Paint, outside": 10, "Hardwood floor, replaced": 30, "Hardwood floor, refinished": 10, "Engineered wood floor": 20, "Laminate floor": 15, "Vinyl floor": 25, "Linoleum floor": 20, "Parquet floor": 20, "Ceramic tile floor": 20,
    "Drywall": 35, "Wallpaper": 15, "Mirror": 20, "Inside door, hollow-core": 20, "Inside door, solid-core": 30, "Closet door": 20, "Bifold door": 15, "Outside door": 30, "Window screen or screen door": 5, "Blinds or other window coverings": 15,
    "Countertop, wood or laminate": 15, "Countertop, granite": 20, "Kitchen cabinets, laminate, particle board or plywood": 15, "Kitchen cabinets, solid wood": 30,
    "Fridge or freezer": 15, "Oven or range": 15, "Dishwasher": 10, "Microwave": 10, "Washer or dryer": 12, "Faucet": 15, "Toilet": 20, "Tub, shower or sink, enamel or fibreglass": 30, "Tub, shower or sink, porcelain": 20, "Light fixture": 15 } },
  ab: { source: "the RTDRS Depreciation Table", items: {
    "Carpet": 16, "Paint, inside": 6, "Paint, outside": 8, "Hardwood floor": 20, "Floor re-staining": 5, "Engineered wood floor": 20, "Laminate floor": 15, "Vinyl tile floor": 25, "Linoleum floor": 20, "Parquet floor": 20, "Ceramic tile floor": 17,
    "Closet door": 30, "Wood door": 30, "Bifold door, sliding": 20, "Screen door": 30, "Countertop, laminate": 15, "Countertop, granite": 20, "Kitchen cabinets, laminate or particle board": 15, "Kitchen cabinets, plywood or solid wood": 30,
    "Fridge": 15, "Freezer": 20, "Stove or range": 15, "Dishwasher": 10, "Microwave": 10, "Washer or dryer": 12, "Faucet": 15, "Tub, toilet or sink": 20, "Light fixture": 10 } },
};
const number = s => { s = String(s).replace(/[$,\s]/g, ""); return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN; };
const money = n => n.toLocaleString("en-CA", { style: "currency", currency: "CAD" });
const years = n => `${n} ${n === 1 ? "year" : "years"}`;
function fair(cost, life, age) {
  const left = Math.max(0, life - age);
  return { left: Math.round(left * 100) / 100, amount: Math.round(cost * left / life * 100) / 100 };
}

if (typeof module !== "undefined") module.exports = { TABLES, number, fair };
else {
  const $ = id => document.getElementById(id);
  const line = (tag, text) => { const e = document.createElement(tag); e.textContent = text; return e; };
  const work = () => {
    const t = TABLES[$("prov").value], life = t.items[$("item").value], cost = number($("cost").value), age = number($("age").value), out = $("out");
    out.replaceChildren(); $("copybox").hidden = true; $("copied").textContent = "";
    if (!$("cost").value.trim() || !$("age").value.trim()) return;
    if (!(cost > 0)) return out.append(line("p", "Type the cost as a number, like 900."));
    if (Number.isNaN(age)) return out.append(line("p", "Type the age in years, like 5 or 2.5."));
    const r = fair(cost, life, age);
    out.append(line("p", r.left ? `About ${money(Math.round(r.amount)).replace(/\.00$/, "")}` : "Little or nothing"));
    out.append(line("p", r.left
      ? `The table says this lasts ${years(life)}. At ${years(age)} old it had ${years(r.left)} left, so that share of ${money(cost)} is ${money(r.amount)}.`
      : `The table says this lasts ${years(life)}, and it was already ${years(age)} old. By the table alone its value is used up, but a hearing can still award something if it was in good shape.`));
    $("words").textContent = `${$("item").value}. Cost to repair or replace: ${money(cost)}. Age when damaged: ${years(age)}. Useful life in ${t.source}: ${years(life)}. Useful life left: ${years(r.left)}. ${money(cost)} × ${r.left} ÷ ${life} = ${money(r.amount)}.`;
    $("copybox").hidden = false;
  };
  const place = () => {
    const p = $("prov").value, had = $("item").value;
    $("item").replaceChildren(...Object.keys(TABLES[p].items).map(n => new Option(n)));
    if (had in TABLES[p].items) $("item").value = had;
    for (const e of document.querySelectorAll("[data-place]")) e.hidden = e.dataset.place !== p;
    work();
  };
  const want = new URLSearchParams(location.search).get("for");
  if (Object.hasOwn(TABLES, want || "")) $("prov").value = want;
  $("prov").onchange = place;
  for (const id of ["item", "cost", "age"]) $(id).oninput = work;
  $("copy").onclick = async () => {
    try { await navigator.clipboard.writeText($("words").textContent); $("copied").textContent = "Copied."; }
    catch { getSelection().selectAllChildren($("words")); $("copied").textContent = "Selected. Now copy it."; }
  };
  place();
}
