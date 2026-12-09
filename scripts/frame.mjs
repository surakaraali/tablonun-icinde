// Draws the gilded frame used around the home page's closing as a nine-slice image: assets/frame.webp.
// Run from the project folder: node scripts/frame.mjs   (needs `cwebp`: brew install webp)
//
// A soft carved profile (an outer round, a cove with a running scroll of spirals, a ridge, an ogee, a
// half-round, the sight edge) is built as a height map, with a pair of volutes on each mitre. It is then
// lit from the top left as dull, worn gold, close to the site's accent. No fine repeats: on screen the
// band is only 14–30 px wide, where small carving reads as noise.
// The image is 576 px square: each corner cell is 144 px, the band itself 80 px of it, 28 px of
// overhang outside and 36 px inside, so CSS draws it with
//   border-image: url(/frame.webp) 144 / calc(var(--fw) * 1.8) / calc(var(--fw) * .35) round;
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const S = 2;                                   // drawn at twice the size, then averaged down
const F = 80 * S, M = 28 * S, N = 36 * S;      // band, overhang outside, overhang inside
const C = M + F + N;                           // corner cell
const P = 72 * S;                              // one repeat of the scroll along the band
const W = 2 * C + 4 * P;                       // four repeats between the corners
const Z = 0.5 * F;                             // height scale: a height of 1 is half the band's width

const z = new Float32Array(W * W);   // height
const a = new Float32Array(W * W);   // coverage (1 = frame)
const tone = new Float32Array(W * W); // 0 gold, 1 the dark sight edge
const plain = new Float32Array(W * W); // the profile without carving, for the ornament to sit on
const ornAt = new Float32Array(W * W);

// ── small helpers ──
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mod = (v, m) => ((v % m) + m) % m;
const dome = (q) => (q >= 1 ? 0 : Math.sqrt(1 - q * q));
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function noise(x, y) { // smooth value noise
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a0 = hash(xi, yi), a1 = hash(xi + 1, yi), b0 = hash(xi, yi + 1), b1 = hash(xi + 1, yi + 1);
  return (a0 + (a1 - a0) * u) + ((b0 + (b1 - b0) * u) - (a0 + (a1 - a0) * u)) * v;
}

// A relief canvas: `stamp` raises a rounded bump, `tube` runs one along a curve, `groove` cuts a line.
function relief(w, h, wrap) {
  const t = new Float32Array(w * h);
  const at = (x, y) => (wrap ? mod(x, w) : x) + y * w;
  const ok = (x, y) => y >= 0 && y < h && (wrap || (x >= 0 && x < w));
  function stamp(cx, cy, r, amp) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if (!ok(x, y)) continue;
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
        if (d < 1) { const i = at(x, y), v = amp * dome(d); if (v > t[i]) t[i] = v; }
      }
    }
  }
  // f(s) for s in 0..1 gives [x, y, radius]; the tube's height follows its radius
  function tube(f, amp, step = 0.4) {
    let len = 0, [px, py] = f(0);
    for (let s = 0.01; s <= 1.0001; s += 0.01) { const [x, y] = f(s); len += Math.hypot(x - px, y - py); px = x; py = y; }
    const n = Math.max(2, Math.ceil(len / step));
    for (let k = 0; k <= n; k++) { const [x, y, r] = f(k / n); stamp(x, y, r, amp * r); }
  }
  function groove(f, r, depth) {
    for (let k = 0; k <= 200; k++) {
      const [cx, cy] = f(k / 200);
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
          if (!ok(x, y)) continue;
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r, i = at(x, y);
          if (d < 1 && t[i] > 0) t[i] = Math.max(0, t[i] - depth * (1 - d * d));
        }
      }
    }
  }
  const sample = (x, y) => { // bilinear
    const x0 = Math.floor(x - 0.5), y0 = Math.floor(y - 0.5), fx = x - 0.5 - x0, fy = y - 0.5 - y0;
    const g = (xx, yy) => (ok(xx, yy) ? t[at(xx, yy)] : 0);
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
  };
  return { t, stamp, tube, groove, sample };
}
const bez = (p0, p1, p2, s) => [
  (1 - s) ** 2 * p0[0] + 2 * (1 - s) * s * p1[0] + s * s * p2[0],
  (1 - s) ** 2 * p0[1] + 2 * (1 - s) * s * p1[1] + s * s * p2[1],
];
// a volute: from angle th0, `turns` turns (negative = the other way), radius r0 → r1
const spiral = (cx, cy, th0, turns, r0, r1) => (s) => {
  const th = th0 + turns * 2 * Math.PI * s, r = r0 + (r1 - r0) * s ** 0.85;
  return [cx + r * Math.cos(th), cy + r * Math.sin(th)];
};
// an acanthus leaf along a curve: broad near the base, lobed on both sides, a pointed tip
function leaf(R, p0, p1, p2, width, amp, lobes = 3) {
  const f = (s) => {
    const [x, y] = bez(p0, p1, p2, s);
    const lobe = 1 + 0.28 * Math.cos(s * lobes * 2 * Math.PI) * (1 - s);
    return [x, y, Math.max(0.6, width * Math.sin(Math.PI * Math.min(1, s * 1.15 + 0.08)) * lobe * (1 - 0.55 * s))];
  };
  R.tube(f, amp / width);
  R.groove((s) => bez(p0, p1, p2, 0.05 + 0.85 * s), Math.max(1.2, width * 0.18), amp * 0.35); // the midrib
}

// ── the profile, outer edge (u = 0) to the sight edge (u = 1) ──
const B = { round: [0.03, 0.17], fillet: [0.17, 0.21], cove: [0.21, 0.6], ridge: [0.6, 0.7], ogee: [0.7, 0.87], half: [0.87, 0.94] };
const Wc = (B.cove[1] - B.cove[0]) * F;

// the running scroll in the cove: one repeat, P long and Wc wide (0 = outer side); the numbers below are drawn pixels (S = 2)
const cove = relief(P, Math.ceil(Wc), true);
{
  const stemB = (x) => Wc * (0.5 + 0.25 * Math.sin((2 * Math.PI * x) / P));
  cove.tube((s) => { const x = s * P * 1.02 - 1; return [x, stemB(x), 4.4]; }, 0.15 / 4.4);
  for (const flip of [false, true]) {
    // each half: a tendril leaves the stem and curls into the free space beside it; a leaf sheathes the fork
    const X = (x) => (flip ? x - P / 2 : x), Y = (y) => (flip ? Wc - y : y), T = (th) => (flip ? -th : th);
    const sp = spiral(X(108), Y(42), T(Math.PI), flip ? 1.4 : -1.4, 15, 3);
    cove.tube((s) => [...bez([X(80), Y(stemB(80))], [X(92), Y(31)], [X(93), Y(42)], s), 3.6], 0.13 / 3.6);
    cove.tube((s) => [...sp(s), 3.6 - 1.4 * s], 0.13 / 3.6);
    cove.stamp(...sp(1), 3.2, 0.12); // the eye of the volute
    leaf(cove, [X(68), Y(30)], [X(86), Y(24)], [X(94), Y(9)], 6.5, 0.13);
    leaf(cove, [X(60), Y(36)], [X(48), Y(50)], [X(36), Y(56)], 5, 0.11, 2);
  }
}

// the corner ornament, drawn for the top-left corner and turned for the others
const orn = relief(C, C, false);
{
  // symmetric about the mitre: from a boss on the mitre an arm runs out along each side of the band
  // and rolls up into a volute; all of it stays on the band, so the frame can sit flush with the screen
  const both = (fn) => { fn((x, y) => [x, y]); fn((x, y) => [y, x]); };
  const hub = [M + 0.4 * F, M + 0.4 * F];
  both((m) => {
    const t = 0.08 * F; // the arm's thickness
    const volute = spiral(M + 1.12 * F, M + 0.3 * F, Math.PI * 0.75, 1.3, 0.2 * F, 0.045 * F);
    orn.tube((s) => [...m(...bez(hub, [M + 0.78 * F, M + 0.52 * F], volute(0), s)), t * (1 - 0.15 * s)], 0.24 / t);
    orn.tube((s) => [...m(...volute(s)), t * 0.85 * (1 - 0.45 * s)], 0.24 / t);
    orn.stamp(...m(...volute(1)), 0.06 * F, 0.28); // the eye
  });
  orn.stamp(...hub, 0.18 * F, 0.36); // the boss on the mitre
  // keep clear of the cell's far edges so the repeating edges stay seamless
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) if (x > C - 14 || y > C - 14) orn.t[x + y * C] = 0;
}

function blur(src, r) { // three box passes ≈ gaussian
  let cur = src;
  for (let pass = 0; pass < 3; pass++) {
    const tmp = new Float32Array(W * W), out = new Float32Array(W * W);
    for (let y = 0; y < W; y++) { let s = 0; for (let x = -r; x <= r; x++) s += cur[clamp(x, 0, W - 1) + y * W];
      for (let x = 0; x < W; x++) { tmp[x + y * W] = s / (2 * r + 1); s += cur[clamp(x + r + 1, 0, W - 1) + y * W] - cur[clamp(x - r, 0, W - 1) + y * W]; } }
    for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[x + clamp(y, 0, W - 1) * W];
      for (let y = 0; y < W; y++) { out[x + y * W] = s / (2 * r + 1); s += tmp[x + clamp(y + r + 1, 0, W - 1) * W] - tmp[x + clamp(y - r, 0, W - 1) * W]; } }
    cur = out;
  }
  return cur;
}
// ── assemble: each pixel belongs to the nearest edge; the corners are mitred ──
for (let y = 0; y < W; y++) {
  for (let x = 0; x < W; x++) {
    const px = x + 0.5, py = y + 0.5;
    const d = [py, W - px, W - py, px];                  // top, right, bottom, left
    const side = d.indexOf(Math.min(...d));
    const t = [px, py, W - px, W - py][side];            // along the edge, clockwise
    const v = d[side] - M;                               // into the band from its outer edge
    const i = x + y * W, u = v / F;
    let h = -1, hp = u < 0 ? 0.22 : 0.1; // hp: the plain profile under any carving (beside the band: its edge height)
    if (u >= 0 && u <= 1) {
      const along = mod(t - C, P);
      const w = (b) => (u - B[b][0]) / (B[b][1] - B[b][0]);
      if (u < B.round[0]) h = hp = 0.1 + 0.12 * Math.sin((u / B.round[0]) * Math.PI / 2);
      else if (u < B.round[1]) h = hp = 0.22 + 0.16 * dome(2 * w('round') - 1); // the outer round
      else if (u < B.fillet[1]) h = hp = 0.27 + 0.02 * dome(2 * w('fillet') - 1);
      else if (u < B.cove[1]) { // the hollow, with the scroll standing out of it
        const q = w('cove');
        hp = 0.15 + 0.13 * (2 * q - 1) ** 2;
        const fade = clamp(Math.min(t - (C - 24), W - C + 24 - t) / 24); // the scroll gives way to the corner ornament, full again where the corner cell ends
        h = hp + fade * cove.sample(along, v - B.cove[0] * F);
      } else if (u < B.ridge[1]) h = hp = 0.36 + 0.16 * dome(2 * w('ridge') - 1);
      else if (u < B.ogee[1]) { const q = w('ogee'); h = hp = 0.4 - 0.18 * q + 0.05 * Math.sin(q * Math.PI); } // an S-curve down to the painting
      else if (u < B.half[1]) h = hp = 0.22 + 0.07 * dome(2 * w('half') - 1);  // a plain half-round
      else { h = hp = 0.22 * (1 - (u - B.half[1]) / (1 - B.half[1])) ** 1.5; tone[i] = 1; }
      h += 0.004 * (noise(px / 5, py / 5) - 0.5); // the gesso is not perfectly smooth
      a[i] = 1;
    }
    // the corner ornament sits on top
    // which corner: the top-left cell maps straight, the others are turned clockwise
    let cxx = -1, cyy = -1;
    if (px < C && py < C) { cxx = px; cyy = py; }
    else if (px > W - C && py < C) { cxx = py; cyy = W - px; }
    else if (px > W - C && py > W - C) { cxx = W - px; cyy = W - py; }
    else if (px < C && py > W - C) { cxx = W - py; cyy = px; }
    if (cxx >= 0) {
      const o = orn.t[Math.floor(cxx) + Math.floor(cyy) * C];
      ornAt[i] = o;
    }
    plain[i] = hp;
    z[i] = h < 0 ? 0 : h * Z;
  }
}
// the applied ornament rides on the softened profile
{
  const soft = blur(plain, 6);
  for (let i = 0; i < W * W; i++) {
    if (ornAt[i] > 0) { z[i] = Math.max(z[i], (0.85 * soft[i] + ornAt[i]) * Z); a[i] = 1; tone[i] = 0; }
  }
}

// ── light it ──
const zb = blur(z, 5);
// the ornaments' shadow on the wall and the canvas, thrown down and to the right
const shifted = new Float32Array(W * W);
for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const sx = x - 5, sy = y - 8; if (sx >= 0 && sy >= 0) shifted[x + y * W] = a[sx + sy * W]; }
const shade = blur(shifted, 6);

const zs = blur(z, 2); // normals from a slightly softened surface: rounded edges, no crisp ridges
const norm = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };
const L = norm([-0.55, -0.75, 0.9]), H = norm([L[0], L[1], L[2] + 1]);
const ramp = [[0, [32, 22, 12]], [0.3, [84, 60, 30]], [0.55, [138, 104, 56]], [0.75, [172, 136, 78]], [0.9, [196, 162, 102]], [1, [214, 184, 128]]]; // dull old gold, near the accent #c8a25a
function gold(k) {
  for (let j = 1; j < ramp.length; j++) {
    if (k <= ramp[j][0]) { const [k0, c0] = ramp[j - 1], [k1, c1] = ramp[j], f = (k - k0) / (k1 - k0); return c0.map((c, n) => c + (c1[n] - c) * f); }
  }
  return ramp[ramp.length - 1][1];
}
const rgba = new Float32Array(W * W * 4); // premultiplied
for (let y = 1; y < W - 1; y++) {
  for (let x = 1; x < W - 1; x++) {
    const i = x + y * W;
    const sh = 0.55 * shade[i] * (1 - a[i]);
    if (!a[i]) { rgba[i * 4 + 3] = sh; continue; }
    const n = norm([-(zs[i + 1] - zs[i - 1]) / 2, -(zs[i + W] - zs[i - W]) / 2, 1]);
    const ndl = clamp(n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
    const ndh = clamp(n[0] * H[0] + n[1] * H[1] + n[2] * H[2]);
    let col = gold(clamp(ndl * 1.12 - 0.05));
    const spec = 0.22 * ndh ** 30 + 0.08 * ndh ** 8; // a soft sheen, not a glint
    col = col.map((c, k) => c + 255 * spec * [1, 0.92, 0.7][k]);
    const cav = clamp((zb[i] - z[i]) / (0.035 * Z * 2)), conv = clamp((z[i] - zb[i]) / (0.03 * Z * 2));
    const grain = 0.93 + 0.14 * noise(x / 7, y / 7) * 0.6 + 0.14 * noise(x / 1.6, y / 1.6) * 0.4;
    col = col.map((c, k) => {
      let v = c * grain * (1 - 0.6 * cav);
      v += ([44, 30, 13][k] - v) * 0.35 * cav;                                  // grime in the hollows
      v += ([150, 66, 38][k] - v) * 0.16 * conv * clamp(noise(x / 9, y / 9) * 1.6 - 0.4); // red bole where the gold wore through
      if (tone[i]) v *= 0.38;                                                    // the dark sight edge
      return v;
    });
    const al = a[i];
    for (let k = 0; k < 3; k++) rgba[i * 4 + k] = clamp(col[k], 0, 255) * al;
    rgba[i * 4 + 3] = al + sh * (1 - al);
  }
}

// ── average down to the real size and write it ──
const w = W / S;
const png = Buffer.alloc((w * 4 + 1) * w);
for (let y = 0; y < w; y++) {
  png[y * (w * 4 + 1)] = 0;
  for (let x = 0; x < w; x++) {
    const sum = [0, 0, 0, 0];
    for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) { const j = ((x * S + dx) + (y * S + dy) * W) * 4; for (let k = 0; k < 4; k++) sum[k] += rgba[j + k]; }
    const al = sum[3] / (S * S), o = y * (w * 4 + 1) + 1 + x * 4;
    for (let k = 0; k < 3; k++) png[o + k] = al > 0 ? Math.round(clamp(sum[k] / (S * S) / al, 0, 255)) : 0;
    png[o + 3] = Math.round(al * 255);
  }
}
function chunk(type, data) {
  const crc = (buf) => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(w, 4); ihdr[8] = 8; ihdr[9] = 6;
const out = join(mkdtempSync(join(tmpdir(), 'frame-')), 'frame.png');
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(png, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
execFileSync('cwebp', ['-quiet', '-q', '90', '-alpha_q', '100', '-m', '6', '-sharp_yuv', out, '-o', 'assets/frame.webp']);
if (process.argv.includes('--png')) execFileSync('cp', [out, process.argv[process.argv.indexOf('--png') + 1]]);
console.log(`assets/frame.webp: ${w} px, corner cell ${C / S} px, band ${F / S} px`);
