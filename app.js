"use strict";
const $ = id => document.getElementById(id), items = [];
const longDate = d => d.toLocaleDateString("en-CA", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
const fromInput = v => { const [y, m, d] = v.split("-").map(Number); return new Date(y, m - 1, d); };
const mb = n => (n / 1e6 < 0.1 ? "under 0.1" : (n / 1e6).toFixed(1)) + " MB";
let old = null, saved = false;
// The button waits while files load or a PDF is being made, so nobody saves a file with something missing.
let edits = 0, loading = 0, working = false;
function ready() { $("go").disabled = working || loading > 0; $("go").textContent = working ? "Working" : loading ? "Loading your files" : "Make my evidence file"; }
const CHANGED = "Something changed while the file was being made, so press the button again.";
// Upload sites that take files up to 10 MB each.
const UPLOAD = { bc: "BC's dispute access site", ab: "Alberta's eFiling site" };
const PLACES = {
  ltb: { number: "LTB file number", date: "Hearing date", side: [[7, "my main evidence"], [5, "my reply to evidence they sent me"]] },
  small: { number: "Claim number", date: "Court date", side: [[30, "for my trial"], [14, "for my settlement conference"]] },
  // BC leaves out both the day it's received and the hearing day, so "at least 14 days" is 15 back on a calendar.
  bc: { number: "RTB file number", date: "Hearing date", side: [[15, "for a hearing I applied for"], [8, "for a hearing they applied for"], [3, "for an expedited hearing they applied for"]] },
  ab: { number: "RTDRS file number", date: "Hearing date", side: [[1, "extra evidence, or a response"]] },
  other: { number: "File number", date: "Hearing date", side: [] },
};

function tell(box, text, bad) {
  box.replaceChildren();
  if (text) { const p = document.createElement("p"); p.textContent = text; p.className = bad ? "bad" : ""; box.append(p); }
}

async function add(files) {
  const failed = [];
  loading++; clear(); ready();
  for (const f of files) {
    tell($("say"), `Reading ${f.name}`);
    try {
      const pdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
      items.push({ title: f.name.replace(/\.[^.]+$/, "").replace(/_+/g, " ").trim() || "Item", date: "", type: pdf ? "pdf" : "jpg",
        ...(pdf ? { bytes: new Uint8Array(await f.arrayBuffer()) } : { parts: await readPhoto(f) }) });
    } catch { failed.push(f.name); }
  }
  loading--;
  draw(); ready();
  tell($("say"), failed.length ? `Couldn't open ${failed.join(", ")}. Use PDF, JPG, PNG or iPhone photos (HEIC).` : "", true);
}

function draw(focus) {
  clear();
  $("list").replaceChildren(...items.map((it, i) => {
    const li = document.createElement("li");
    const field = (name, key, hint) => {
      const l = document.createElement("label"), inp = document.createElement("input");
      l.textContent = name; inp.value = it[key]; inp.placeholder = hint || "";
      inp.oninput = () => { it[key] = inp.value; clear(); };
      l.append(inp);
      return l;
    };
    const tool = (sign, name, off, run) => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = sign; b.disabled = off; b.dataset.k = i + sign;
      b.setAttribute("aria-label", `${name} item ${i + 1}, ${it.title}`);
      b.onclick = run;
      return b;
    };
    const move = d => () => { items.splice(i + d, 0, items.splice(i, 1)[0]); draw(i + d + (d < 0 ? "↑" : "↓")); };
    const tools = document.createElement("div");
    tools.className = "tools";
    tools.append(tool("↑", "Move up", !i, move(-1)), tool("↓", "Move down", i === items.length - 1, move(1)),
      tool("✕", "Remove", false, () => { items.splice(i, 1); draw(); $("pick").focus(); }));
    li.append(field("What is it?", "title"), field("Date (optional)", "date", "May 3, 2026"), tools);
    return li;
  }));
  if (focus) {
    const b = document.querySelector(`[data-k="${focus}"]`);
    (b && !b.disabled ? b : document.querySelector(`[data-k="${focus.slice(0, -1)}${focus.endsWith("↑") ? "↓" : "↑"}"]`) || $("pick")).focus();
  }
}

function clear() { edits++; saved = false; $("done").replaceChildren(); if (old) { URL.revokeObjectURL(old); old = null; } }

function due() {
  const v = $("hearing").value, n = Number($("side").value), small = $("place").value === "small", bc = $("place").value === "bc", ab = $("place").value === "ab";
  if (!v || !n) return tell($("due"), "");
  const d = fromInput(v);
  d.setDate(d.getDate() - n);
  const late = d < new Date(new Date().toDateString());
  if (ab) {
    const aim = new Date(d); // the business day before the last full business day
    for (let full = 0; ; aim.setDate(aim.getDate() - 1)) if (aim.getDay() % 6 && ++full === 2) break;
    return tell($("due"), late ? "Evidence is due at least 24 hours before the hearing, so this may be too late. Send it right away and be ready to explain why."
      : `The RTDRS and the other side must have it at least 24 hours before, so by the same time on ${longDate(d)}. It can take a full business day to reach your file, so aim for ${longDate(aim)}, or sooner if there's a holiday.`, late);
  }
  if (bc) return tell($("due"), late ? `The usual last day to have it in their hands was ${longDate(d)}. Send it as soon as you can, and be ready to explain why it's late.`
    : `The Branch and the other side must have it by ${longDate(d)}. That's "at least ${n - 1} days before" the way BC counts it. If that's a weekend or holiday, get it there sooner.`, late);
  if (small) return tell($("due"), late ? `The usual deadline, ${n} days before, was ${longDate(d)}. Contact the court office or get legal help about being late.`
    : n === 30 ? `Everyone else in the case needs a copy at least 30 days before the trial, so by ${longDate(d)}. Earlier is safer.`
    : `The court and everyone else in the case need it at least 14 days before, so by ${longDate(d)}. Earlier is safer.`, late);
  tell($("due"), late ? `The usual deadline, ${n} days before the hearing, was ${longDate(d)}. You may need to ask the Board to accept it late.`
    : `The Board and the other side need it at least ${n} days before, so by ${longDate(d)}. Earlier is safer.`, late);
}

function setPlace() {
  const p = PLACES[$("place").value];
  $("numname").textContent = p.number; $("datename").textContent = p.date;
  $("side").replaceChildren(...p.side.map(([n, t]) => new Option(t, n)));
  $("sidebox").hidden = !p.side.length;
  for (const d of document.querySelectorAll("[data-place]")) d.hidden = d.dataset.place !== $("place").value;
  clear(); due();
}

async function make() {
  clear();
  const mine = edits;
  working = true; ready();
  await new Promise(r => setTimeout(r, 30));
  try {
    const hearing = $("hearing").value ? longDate(fromInput($("hearing").value)) : "";
    const out = await Pack.build({ party: $("party").value.trim(), file: $("file").value.trim(), hearing, items });
    if (mine !== edits) throw new Pack.PackError(CHANGED);
    old = URL.createObjectURL(new Blob([out.bytes], { type: "application/pdf" }));
    const size = out.bytes.length;
    tell($("done"), `Ready: ${out.pages} pages, ${mb(size)}`);
    const a = document.createElement("a");
    a.href = old; a.download = "Evidence" + ($("file").value.trim() ? " " + $("file").value.trim().replace(/[^\w-]+/g, "-") : "") + ".pdf";
    a.className = "get"; a.textContent = "Save the PDF"; a.onclick = () => { saved = true; };
    const p = document.createElement("p");
    const place = $("place").value, photos = items.some(it => it.type === "jpg" && !it.small);
    const big = UPLOAD[place] ? size > 1e7 : place === "ltb" && size > 3.5e7;
    p.textContent = UPLOAD[place] ? (!big ? `Small enough for ${UPLOAD[place]}, which takes files up to 10 MB.`
      : `This is over the 10 MB limit for one file on ${UPLOAD[place]}. ` + (photos ? "Making the photos smaller may fix it." : "Make it as two or more files, and call them Part 1, Part 2 and so on."))
      : place !== "ltb" ? "" : size > 5e8 ? "This is over the 500 MB limit for the Board's portal. Remove or shrink some files."
      : size > 3.5e7 ? "This is over the Board's 35 MB limit for email. Upload it on the portal instead, which takes up to 500 MB."
      : size > 1.8e7 ? "Small enough for the Board's portal and email. But Gmail may swap a file this big for a Google Drive link, which the Board won't open, so use the portal if you can."
      : "Small enough for both the Board's portal and email.";
    $("done").append(p, a);
    if (big && photos) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = "Make the photos smaller"; b.onclick = shrink;
      $("done").append(b);
    } else if (items.some(it => it.small)) {
      const q = document.createElement("p");
      q.textContent = "The photos were made smaller. Check that any small writing is still easy to read.";
      a.before(q);
    }
  } catch (e) {
    tell($("done"), e instanceof Pack.PackError ? e.message : "Something went wrong making the file. Try removing the last item you added.", true);
    if (!(e instanceof Pack.PackError)) console.error(e);
  }
  working = false; ready();
}

async function shrink(e) {
  e.target.disabled = true; e.target.textContent = "Working";
  working = true; ready();
  try {
    for (const it of items) if (it.type === "jpg" && !it.small) {
      for (const [i, part] of it.parts.entries()) {
        const [b] = await readPhoto(new Blob([part], { type: "image/jpeg" }), 1700, 0.6);
        if (b.length < part.length) it.parts[i] = b;
      }
      it.small = true;
    }
  } catch {
    working = false; clear(); ready();
    return tell($("done"), "Couldn't make the photos smaller. Close other tabs or apps, then make the file again.", true);
  }
  await make();
  document.querySelector("#done .get")?.focus();
}

$("pick").onchange = async e => { await add([...e.target.files]); e.target.value = ""; };
$("hearing").oninput = $("side").oninput = () => { clear(); due(); };
$("place").onchange = setPlace;
const from = new URLSearchParams(location.search).get("for");
if (Object.hasOwn(PLACES, from ?? "")) $("place").value = from;
setPlace();
$("party").oninput = $("file").oninput = clear;
$("go").onclick = make;
for (const t of ["dragover", "dragleave", "drop"]) $("drop").addEventListener(t, e => { e.preventDefault(); $("drop").classList.toggle("over", t === "dragover"); });
$("drop").addEventListener("drop", e => add([...e.dataTransfer.files]));
// Nothing is kept on the device, so ask before the page closes with work that isn't saved.
addEventListener("beforeunload", e => { if (items.length && !saved) e.preventDefault(); });
