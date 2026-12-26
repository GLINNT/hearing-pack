"use strict";
const $ = id => document.getElementById(id), items = [];
const longDate = d => d.toLocaleDateString("en-CA", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
const fromInput = v => { const [y, m, d] = v.split("-").map(Number); return new Date(y, m - 1, d); };
const mb = n => (n / 1e6 < 0.1 ? "under 0.1" : (n / 1e6).toFixed(1)) + " MB";
let old = null;
const PLACES = {
  ltb: { number: "LTB file number", date: "Hearing date", side: [[7, "my own evidence"], [5, "a response to theirs"]] },
  small: { number: "Claim number", date: "Court date", side: [[30, "for my trial"], [14, "for my settlement conference"]] },
  other: { number: "File number", date: "Hearing date", side: [] },
};

function tell(box, text, bad) {
  box.replaceChildren();
  if (text) { const p = document.createElement("p"); p.textContent = text; p.className = bad ? "bad" : ""; box.append(p); }
}

// Redrawing the photo turns it the right way up, shrinks huge ones and drops the location phones save in photos.
async function readPhoto(f) {
  const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
  const k = Math.min(1, 2200 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.88));
  return new Uint8Array(await blob.arrayBuffer());
}

async function add(files) {
  const failed = [];
  for (const f of files) {
    tell($("say"), `Reading ${f.name}`);
    try {
      const pdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
      items.push({ title: f.name.replace(/\.[^.]+$/, "").replace(/_+/g, " ").trim() || "Item", date: "", type: pdf ? "pdf" : "jpg",
        bytes: pdf ? new Uint8Array(await f.arrayBuffer()) : await readPhoto(f) });
    } catch { failed.push(f.name); }
  }
  draw();
  tell($("say"), failed.length ? `Couldn't open ${failed.join(", ")}. Use PDF, JPG or PNG. iPhone HEIC photos may need saving as JPG first.` : "", true);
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
  const v = $("hearing").value, n = Number($("side").value), small = $("place").value === "small";
  if (!v || !n) return tell($("due"), "");
  const d = fromInput(v);
  d.setDate(d.getDate() - n);
  const late = d < new Date(new Date().toDateString());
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
    p.textContent = $("place").value !== "ltb" ? "" : size > 5e8 ? "This is over the 500 MB limit for the Board's portal. Remove or shrink some files."
      : size > 3.5e7 ? "This is over the Board's 35 MB limit for email. Upload it on the portal instead, which takes up to 500 MB."
      : "Small enough for both the Board's portal and email.";
    $("done").append(p, a);
  } catch (e) {
    tell($("done"), e instanceof Pack.PackError ? e.message : "Something went wrong making the file. Try removing the last item you added.", true);
    if (!(e instanceof Pack.PackError)) console.error(e);
  }
  $("go").disabled = false; $("go").textContent = "Make my evidence file";
}

$("pick").onchange = async e => { await add([...e.target.files]); e.target.value = ""; };
$("hearing").oninput = $("side").oninput = () => { clear(); due(); };
$("place").onchange = setPlace;
if (new URLSearchParams(location.search).get("for") === "small") $("place").value = "small";
setPlace();
$("party").oninput = $("file").oninput = clear;
$("go").onclick = make;
for (const t of ["dragover", "dragleave", "drop"]) $("drop").addEventListener(t, e => { e.preventDefault(); $("drop").classList.toggle("over", t === "dragover"); });
$("drop").addEventListener("drop", e => add([...e.dataTransfer.files]));
