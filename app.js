"use strict";
const $ = id => document.getElementById(id), items = [];
const longDate = d => d.toLocaleDateString("en-CA", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
const fromInput = v => { const [y, m, d] = v.split("-").map(Number); return new Date(y, m - 1, d); };
const mb = n => (n / 1e6 < 0.1 ? "under 0.1" : (n / 1e6).toFixed(1)) + " MB";
let old = null;
// Upload sites that take files up to 10 MB each.
const UPLOAD = { bc: "BC's dispute access site", ab: "Alberta's eFiling site" };
const PLACES = {
  ltb: { number: "LTB file number", date: "Hearing date", side: [[7, "my own evidence"], [5, "a response to theirs"]] },
  small: { number: "Claim number", date: "Court date", side: [[30, "for my trial"], [14, "for my settlement conference"]] },
  // BC leaves out both the day it's received and the hearing day, so "at least 14 days" is 15 back on a calendar.
  bc: { number: "RTB file number", date: "Hearing date", side: [[15, "for a hearing I applied for"], [8, "a response to theirs"], [3, "a response, expedited hearing"]] },
  ab: { number: "RTDRS file number", date: "Hearing date", side: [[1, "extra evidence, or a response"]] },
  other: { number: "File number", date: "Hearing date", side: [] },
};

function tell(box, text, bad) {
  box.replaceChildren();
  if (text) { const p = document.createElement("p"); p.textContent = text; p.className = bad ? "bad" : ""; box.append(p); }
}

// iPhone photos are often HEIC, which most browsers can't open. The converter is big, so it loads only when it's needed.
let heic = null;
const loadHeic = () => heic ||= new Promise((yes, no) => {
  const s = document.createElement("script");
  s.src = "libheif.js"; s.onload = () => { try { Promise.resolve(libheif()).then(yes, no); } catch (e) { no(e); } }; s.onerror = no;
  document.head.append(s);
}).catch(e => { heic = null; throw e; });
async function openHeic(f) {
  const lib = await loadHeic(), pics = new lib.HeifDecoder().decode(new Uint8Array(await f.arrayBuffer()));
  if (!pics.length) throw new Error("not a photo");
  const pic = pics.find(p => p.is_primary?.()) || pics[0], c = document.createElement("canvas");
  c.width = pic.get_width(); c.height = pic.get_height();
  const g = c.getContext("2d"), data = g.createImageData(c.width, c.height);
  await new Promise((yes, no) => pic.display(data, d => d ? yes() : no(new Error("couldn't convert"))));
  g.putImageData(data, 0, 0);
  pics.forEach(p => p.free?.());
  return c;
}
async function openPhoto(f) {
  try { return await createImageBitmap(f, { imageOrientation: "from-image" }); }
  catch (e) {
    const start = new TextDecoder("latin1").decode(await f.slice(4, 8).arrayBuffer());
    if (start !== "ftyp") throw e;
    return openHeic(f);
  }
}

// How busy each row of pixels is. Anything that isn't the background colour counts most, so the gaps between messages
// score lowest even on a patterned background. Sharp edges count too, which keeps cuts away from letters.
function busyRows(g, w, h) {
  const rows = new Float64Array(h), step = 256, side = Math.max(4, Math.round(w * 0.03));
  for (let top = 0; top < h; top += step) {
    const n = Math.min(step, h - top), d = g.getImageData(0, top, w, n).data, seen = new Map();
    // The background is the commonest colour along the left and right edges of this stretch.
    for (let y = 0; y < n; y += 2) for (let x = 0; x < side * 2; x += 2) {
      const i = (y * w + (x < side ? x : w - 1 - (x - side))) * 4, key = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4;
      const s = seen.get(key) || [0, 0, 0, 0];
      s[0]++; s[1] += d[i]; s[2] += d[i + 1]; s[3] += d[i + 2]; seen.set(key, s);
    }
    const [c, r, gr, b] = [...seen.values()].reduce((a, x) => x[0] > a[0] ? x : a), R = r / c, G = gr / c, B = b / c;
    for (let y = 0; y < n; y++) {
      let edges = 0, other = 0;
      for (let i = y * w * 4 + 4, end = (y + 1) * w * 4; i < end; i += 4) {
        const v = Math.abs(d[i] - d[i - 4]) + Math.abs(d[i + 1] - d[i - 3]) + Math.abs(d[i + 2] - d[i - 2]);
        if (v > 12) edges += v;
        if (Math.abs(d[i] - R) + Math.abs(d[i + 1] - G) + Math.abs(d[i + 2] - B) > 30) other++;
      }
      rows[top + y] = other * 100 + edges;
    }
  }
  return rows;
}

// Redrawing the photo turns it the right way up, shrinks huge ones and drops the location phones save in photos.
// Gives back one JPG, or several for a very tall picture. Phones can't draw more than about 16 million dots at once.
async function readPhoto(f, most = 2200, quality = 0.88) {
  const bmp = await openPhoto(f), tall = bmp.height > bmp.width * 2.6;
  const k = tall ? Math.min(1, 1200 / bmp.width, 16000 / bmp.height, Math.sqrt(16e6 / (bmp.width * bmp.height))) : Math.min(1, most / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  const save = async x => new Uint8Array(await (await new Promise(r => x.toBlob(r, "image/jpeg", quality))).arrayBuffer());
  if (!tall) return [await save(c)];
  const edges = [0, ...Pack.cuts(busyRows(g, c.width, c.height), c.width), c.height], parts = [];
  for (let i = 1; i < edges.length; i++) {
    const p = document.createElement("canvas"), n = edges[i] - edges[i - 1];
    p.width = c.width; p.height = n;
    p.getContext("2d").drawImage(c, 0, edges[i - 1], c.width, n, 0, 0, c.width, n);
    parts.push(await save(p));
  }
  return parts;
}

async function add(files) {
  const failed = [];
  for (const f of files) {
    tell($("say"), `Reading ${f.name}`);
    try {
      const pdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
      items.push({ title: f.name.replace(/\.[^.]+$/, "").replace(/_+/g, " ").trim() || "Item", date: "", type: pdf ? "pdf" : "jpg",
        ...(pdf ? { bytes: new Uint8Array(await f.arrayBuffer()) } : { parts: await readPhoto(f) }) });
    } catch { failed.push(f.name); }
  }
  draw();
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

function clear() { $("done").replaceChildren(); if (old) { URL.revokeObjectURL(old); old = null; } }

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
  $("go").disabled = true; $("go").textContent = "Working";
  await new Promise(r => setTimeout(r, 30));
  try {
    const hearing = $("hearing").value ? longDate(fromInput($("hearing").value)) : "";
    const out = await Pack.build({ party: $("party").value.trim(), file: $("file").value.trim(), hearing, items });
    old = URL.createObjectURL(new Blob([out.bytes], { type: "application/pdf" }));
    const size = out.bytes.length;
    tell($("done"), `Ready: ${out.pages} pages, ${mb(size)}`);
    const a = document.createElement("a");
    a.href = old; a.download = "Evidence" + ($("file").value.trim() ? " " + $("file").value.trim().replace(/[^\w-]+/g, "-") : "") + ".pdf";
    a.className = "get"; a.textContent = "Save the PDF";
    const p = document.createElement("p");
    const place = $("place").value, photos = items.some(it => it.type === "jpg" && !it.small);
    const big = UPLOAD[place] ? size > 1e7 : place === "ltb" && size > 3.5e7;
    p.textContent = UPLOAD[place] ? (!big ? `Small enough for ${UPLOAD[place]}, which takes files up to 10 MB.`
      : `This is over the 10 MB limit for one file on ${UPLOAD[place]}. ` + (photos ? "Making the photos smaller may fix it." : "Make it as two or more files, and call them Part 1, Part 2 and so on."))
      : place !== "ltb" ? "" : size > 5e8 ? "This is over the 500 MB limit for the Board's portal. Remove or shrink some files."
      : size > 3.5e7 ? "This is over the Board's 35 MB limit for email. Upload it on the portal instead, which takes up to 500 MB."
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
  $("go").disabled = false; $("go").textContent = "Make my evidence file";
}

async function shrink(e) {
  e.target.disabled = true; e.target.textContent = "Working";
  for (const it of items) if (it.type === "jpg" && !it.small) {
    for (const [i, part] of it.parts.entries()) {
      const [b] = await readPhoto(new Blob([part], { type: "image/jpeg" }), 1700, 0.6);
      if (b.length < part.length) it.parts[i] = b;
    }
    it.small = true;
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
