"use strict";
// Opens photos and screenshots on the device and gets them ready for a page. Used by app.js and texts.js.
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
async function readPhoto(f, most = 2200, quality = 0.88, longest = 1.9) {
  const bmp = await openPhoto(f), tall = bmp.height > bmp.width * 2.6;
  const k = tall ? Math.min(1, 1200 / bmp.width, 16000 / bmp.height, Math.sqrt(16e6 / (bmp.width * bmp.height))) : Math.min(1, most / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  const save = async x => new Uint8Array(await (await new Promise(r => x.toBlob(r, "image/jpeg", quality))).arrayBuffer());
  if (!tall) return [await save(c)];
  const edges = [0, ...Pack.cuts(busyRows(g, c.width, c.height), c.width, longest), c.height], parts = [];
  for (let i = 1; i < edges.length; i++) {
    const p = document.createElement("canvas"), n = edges[i] - edges[i - 1];
    p.width = c.width; p.height = n;
    p.getContext("2d").drawImage(c, 0, edges[i - 1], c.width, n, 0, 0, c.width, n);
    parts.push(await save(p));
  }
  return parts;
}
