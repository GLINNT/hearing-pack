// node test.js [folder to keep the output in]
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process");
const L = require("./pdf-lib.min.js"), { build, sheets, cuts, PackError } = require("./pack.js");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGP4z8DAwMAAAAYEAQHHlJ9pAAAAAElFTkSuQmCC", "base64");
async function pdf(n, turn = 0) {
  const d = await L.PDFDocument.create(), f = await d.embedFont("Helvetica");
  for (let i = 1; i <= n; i++) { const p = d.addPage([600, 800]); p.setRotation(L.degrees(turn)); p.drawText(`original ${i} bottom edge`, { x: 20, y: 2, size: 10, font: f }); }
  return d.save();
}
const D = require("./damage.js");
assert.deepEqual(D.fair(900, D.TABLES.bc.items.Dishwasher, 5), { left: 5, amount: 450 }); // BC's own example
assert.deepEqual(D.fair(2000, 10, 7), { left: 3, amount: 600 });
assert.equal(D.fair(500, 10, 14).amount, 0); assert.equal(D.fair(100, 6, 0).amount, 100);
assert.equal(D.number("$1,200.50"), 1200.5); for (const s of ["", "-3", "abc", "1.2.3", "."]) assert.ok(Number.isNaN(D.number(s)));
const cells = [...fs.readFileSync(path.join(__dirname, "damage.html"), "utf8").matchAll(/data-row="(\w+)\|([^"]+)">(\d+)</g)];
assert.ok(cells.length > 30); for (const [, p, item, n] of cells) assert.equal(D.TABLES[p].items[item], Number(n), item);
// Tall screenshots: messages of 130 busy rows with 20 plain rows between them. No cut may touch a message.
const chat = Array.from({ length: 9000 }, (_, y) => y % 150 < 130 ? 50 : 0), at = cuts(chat, 1080);
assert.ok(at.length >= 4); for (const y of at) assert.ok(y % 150 >= 130, `cut through a message at ${y}`);
[0, ...at, 9000].reduce((a, b) => { assert.ok(b - a <= 1080 * 2.1 && b - a > 0); return b; });
const wide = cuts(chat, 1080, 2.5);
assert.ok(wide.length < at.length && wide.every(y => y % 150 >= 130) && [...wide, 9000].every((y, i) => y - (wide[i - 1] || 0) <= 1080 * 2.7));
assert.deepEqual(cuts(Array(2340).fill(9), 1080), []); assert.ok(cuts(Array(9000).fill(9), 1080).length >= 4);
(async () => {
  const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "pack-"));
  const text = (b, name) => { const p = path.join(out, name); fs.writeFileSync(p, b); return execFileSync("pdftotext", ["-layout", p, "-"]).toString().split("\f").slice(0, -1); };
  const items = [{ title: "Lease agreement", date: "May 3, 2026", type: "pdf", bytes: await pdf(3) }, { title: "Rent receipts, façade", type: "pdf", bytes: await pdf(1) }];
  for (const t of [90, 180, 270]) items.push({ title: `Turned ${t}`, type: "pdf", bytes: await pdf(1, t) });
  let r = await build({ party: "Sam Lee", file: "LTB-L-000000-26", hearing: "Monday, February 1, 2027", items });
  let pages = text(r.bytes, "small.pdf");
  assert.equal(pages.length, 8); assert.equal(r.pages, 8);
  assert.match(pages[0], /1\s+Lease agreement\s+May 3, 2026\s+2 to 4/); assert.match(pages[0], /2\s+Rent receipts, façade\s+5\n/);
  pages.slice(1).forEach((p, i) => { assert.match(p, new RegExp(`page ${i + 2} of 8`)); assert.match(p, /original \d bottom edge/); });

  r = await build({ items: [{ title: "Texts", type: "png", parts: [png, png, png] }, items[1]] });
  assert.deepEqual([r.pages, r.starts, r.ends], [5, [2, 5], [4, 5]]);

  const jpg = new Uint8Array(fs.readFileSync(path.join(__dirname, "test.jpg")));
  for (const [across, paper, n] of [[1, "letter", 5], [2, "letter", 3], [2, "a4", 3]]) {
    r = await sheets({ pics: [[jpg, jpg, jpg], [jpg, jpg]], across, paper, label: "Texts with Sam" });
    assert.equal(r.pages, n); assert.match(text(r.bytes, "texts.pdf")[n - 1], new RegExp(`Texts with Sam, page ${n} of ${n}`));
  }
  await assert.rejects(sheets({ pics: [] }), /at least one/);

  const many = [];
  for (let i = 0; i < 90; i++) many.push({ title: `Receipt ${i} ` + "long words here ".repeat(i % 9), type: "pdf", bytes: await pdf(1 + i % 3) });
  r = await build({ items: many });
  pages = text(r.bytes, "many.pdf");
  assert.equal(pages.length, r.pages);
  const toc = r.starts[0] - 1;
  assert.ok(toc > 2);
  many.forEach((m, i) => assert.match(pages[r.starts[i] - 1], new RegExp(`Item ${i + 1}, page ${r.starts[i]} of ${r.pages}`)));
  assert.equal((pages.slice(0, toc).join("").match(/Receipt \d+/g) || []).length, 90);

  const back = await L.PDFDocument.load(r.bytes);
  assert.ok(back.catalog.get(L.PDFName.of("Outlines")));
  for (const [bad, why] of [[{ items: [] }, /at least one/], [{ items: [{ title: "قرارداد", type: "pdf", bytes: await pdf(1) }] }, /retype/],
    [{ items: [{ title: "x", type: "pdf", bytes: Buffer.from("junk") }] }, /won't open/], [{ items: [{ title: " ", type: "pdf", bytes: await pdf(1) }] }, /needs a name/]])
    await assert.rejects(build(bad), e => e instanceof PackError && why.test(e.message));
  console.log("all good", out);
})().catch(e => { console.error(e); process.exit(1); });
