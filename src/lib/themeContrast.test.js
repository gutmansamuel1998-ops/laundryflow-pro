// Colour contrast of the theme (WCAG 2.2), read straight from src/index.css.
//
// The app's colours are CSS variables ("H S% L%") in three places: the normal theme (:root), the High contrast
// setting (.high-contrast) and a dark theme (.dark, switched on when the device is in dark mode). This test turns each into
// real colours, computes the WCAG contrast ratio of every pairing the app actually uses, and fails if a future
// colour change drops one below the floor. It is what keeps a restyle from quietly costing accessibility.
//
// Floors: body-sized text pairs must reach 7:1 (WCAG AAA), which is what the app had before the colour refresh
// (its text was 12:1 to 20:1). Error colours and the dark theme only need 4.5:1 (AA). Controls, focus rings and
// edges that identify a control need 3:1 (WCAG 1.4.11).
//
// What this cannot check: how the colours look on a real screen, colour-blindness, or text drawn over images.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../index.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function tokens(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} block not found`);
  const body = css.slice(start, css.indexOf("}", start));
  const out = {};
  for (const m of body.matchAll(/--([a-z-]+):\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*;/g)) {
    out[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
  }
  return out;
}

function toRgb([h, s, l]) {
  const S = s / 100;
  const L = l / 100;
  const k = (n) => (n + h / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}
const lum = (rgb) => {
  const c = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c(rgb[0]) + 0.7152 * c(rgb[1]) + 0.0722 * c(rgb[2]);
};
const ratioRgb = (a, b) => {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const blend = (a, b, t) => a.map((v, i) => v * t + b[i] * (1 - t));

const THEMES = { light: tokens(":root"), "high contrast": { ...tokens(":root"), ...tokens(".high-contrast") }, dark: { ...tokens(":root"), ...tokens(".dark") } };

// [foreground token, background token, floor for light/high-contrast, floor for dark]
const TEXT_PAIRS = [
  ["foreground", "background", 7, 7],
  ["foreground", "card", 7, 7],
  ["foreground", "muted", 7, 7],
  ["card-foreground", "card", 7, 7],
  ["popover-foreground", "popover", 7, 7],
  ["muted-foreground", "background", 7, 7],
  ["muted-foreground", "card", 7, 7],
  ["muted-foreground", "muted", 7, 7],
  ["muted-foreground", "secondary", 7, 7],
  ["primary-foreground", "primary", 7, 7],
  ["secondary-foreground", "secondary", 7, 7],
  ["accent-foreground", "accent", 7, 7],
  ["primary", "background", 7, 7], // "text-primary" labels
  ["primary", "card", 7, 7],
  ["destructive-foreground", "destructive", 4.5, 4.5],
  ["destructive", "background", 4.5, 4.5], // error text on the page
  ["destructive", "card", 4.5, 4.5],
];
// Things that only need to be seen (3:1): focus ring, the edge of a field or switch, and the primary colour as a shape.
const UI_PAIRS = [
  ["ring", "background"],
  ["ring", "card"],
  ["input", "background"],
  ["input", "card"],
  ["primary", "background"],
  ["foreground", "background"],
];

for (const [name, t] of Object.entries(THEMES)) {
  const dark = name === "dark";
  test(`${name}: every colour the app uses is defined`, () => {
    for (const key of new Set([...TEXT_PAIRS.flat().filter((x) => typeof x === "string"), ...UI_PAIRS.flat()])) {
      assert.ok(t[key], `--${key} is missing in the ${name} theme`);
    }
  });

  test(`${name}: text pairs meet their contrast floor`, () => {
    const bad = [];
    for (const [fg, bg, floorLight, floorDark] of TEXT_PAIRS) {
      const floor = dark ? floorDark : floorLight;
      const r = ratioRgb(toRgb(t[fg]), toRgb(t[bg]));
      if (r < floor) bad.push(`${fg} on ${bg}: ${r.toFixed(2)} < ${floor}`);
    }
    assert.deepEqual(bad, []);
  });

  test(`${name}: focus ring, field edges and the primary colour reach 3:1 against the page and cards`, () => {
    const bad = [];
    for (const [a, b] of UI_PAIRS) {
      const r = ratioRgb(toRgb(t[a]), toRgb(t[b]));
      if (r < 3) bad.push(`${a} on ${b}: ${r.toFixed(2)}`);
    }
    assert.deepEqual(bad, []);
  });

  test(`${name}: a primary button keeps its label readable while hovered (the app fades it to 90%)`, () => {
    for (const under of ["background", "card"]) {
      const faded = blend(toRgb(t.primary), toRgb(t[under]), 0.9);
      const r = ratioRgb(toRgb(t["primary-foreground"]), faded);
      assert.ok(r >= 7, `hovered primary over ${under}: ${r.toFixed(2)}`);
    }
  });
}

test("the page is a soft tint and cards are clean white, so cards stand out without heavy borders", () => {
  const t = THEMES.light;
  assert.ok(t.background[1] > 0 && t.background[2] < 100, "background is tinted, not pure white");
  assert.deepEqual(t.card, [0, 0, 100]);
  const edge = ratioRgb(toRgb(t.border), toRgb(t.card));
  assert.ok(edge > 1.3, "card edges are slightly visible against the page");
});

test("the primary colour is the same family in every theme setting (one brand hue)", () => {
  const hues = [THEMES.light.primary[0], THEMES["high contrast"].primary[0]];
  assert.ok(Math.abs(hues[0] - hues[1]) <= 5, `light ${hues[0]} vs high contrast ${hues[1]}`);
});

test("the High contrast setting is still a strict black on white with black edges", () => {
  const t = THEMES["high contrast"];
  assert.deepEqual(t.foreground, [0, 0, 0]);
  assert.deepEqual(t.background, [0, 0, 100]);
  assert.deepEqual(t.border, [0, 0, 0]);
  assert.deepEqual(t.input, [0, 0, 0]);
});

test("the app's own components still take every colour from the theme (no hard-coded palette in V1 screens)", () => {
  const files = ["../pages/Home.jsx", "../components/home/AttentionCard.jsx", "../components/session/ui.jsx", "../Layout.jsx"];
  for (const f of files) {
    const src = readFileSync(new URL(f, import.meta.url), "utf8");
    assert.doesNotMatch(src, /\b(?:bg|text|border|ring|from|to|via)-(?:red|blue|green|yellow|amber|orange|purple|indigo|violet|pink|teal|emerald|sky|cyan|lime|rose|slate|gray|zinc|stone|neutral)-\d{2,3}\b/, f);
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(\d/, f);
  }
});

// ─── Status colours (Home status card): needs / running / done / notice ─────────────────────────────────────────
// Each state has a pale tint (-bg), an edge (-edge) and a strong text/icon colour (-strong). The card's words (foreground
// and muted text) sit on the tint, the small icon and label use the strong colour, and the edge is a shape.
const STATUSES = ["needs", "running", "done", "notice"];

for (const [name, t] of Object.entries(THEMES)) {
  test(`${name}: every status colour is defined`, () => {
    for (const s of STATUSES) for (const part of ["bg", "edge", "strong"]) assert.ok(t[`status-${s}-${part}`], `--status-${s}-${part}`);
  });

  test(`${name}: text, labels and icons on every status tint reach 7:1, and the edge reaches 3:1`, () => {
    const bad = [];
    for (const s of STATUSES) {
      const bg = toRgb(t[`status-${s}-bg`]);
      for (const [label, fg] of [["foreground", t.foreground], ["muted-foreground", t["muted-foreground"]], ["strong", t[`status-${s}-strong`]]]) {
        const r = ratioRgb(toRgb(fg), bg);
        if (r < 7) bad.push(`${s}: ${label} on tint ${r.toFixed(2)} < 7`);
      }
      for (const under of ["background", "card"]) {
        const r = ratioRgb(toRgb(t[`status-${s}-edge`]), toRgb(t[under]));
        if (r < 3) bad.push(`${s}: edge on ${under} ${r.toFixed(2)} < 3`);
      }
    }
    assert.deepEqual(bad, []);
  });
}

test("the four status colours are visibly different from each other (so colour helps, alongside the icon and word)", () => {
  const t = THEMES.light;
  // Different enough in hue, or in how vivid (saturation) or how dark (lightness) they are. The calm "running" blue-grey
  // is close in hue to the "needs" teal on purpose, and differs in how vivid and how light it is.
  const edges = STATUSES.map((s) => t[`status-${s}-edge`]);
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const [h1, s1, l1] = edges[i];
      const [h2, s2, l2] = edges[j];
      const hue = Math.min(Math.abs(h1 - h2), 360 - Math.abs(h1 - h2));
      assert.ok(hue >= 15 || Math.abs(s1 - s2) >= 30 || Math.abs(l1 - l2) >= 15, `${STATUSES[i]} and ${STATUSES[j]} edges are too alike`);
    }
  }
});

test("the error-like state is amber, never red, so it does not read as blame", () => {
  const [h] = THEMES.light["status-notice-edge"];
  assert.ok(h >= 20 && h <= 50, `notice hue ${h}`);
});

test("in the High contrast setting every status is white with a black edge and black text (icon and word carry the state)", () => {
  const t = THEMES["high contrast"];
  for (const s of STATUSES) {
    assert.deepEqual(t[`status-${s}-bg`], [0, 0, 100]);
    assert.deepEqual(t[`status-${s}-edge`], [0, 0, 0]);
    assert.deepEqual(t[`status-${s}-strong`], [0, 0, 0]);
  }
});

test("Tailwind knows every status colour, so the classes used by the card are built", () => {
  const cfg = readFileSync(new URL("../../tailwind.config.js", import.meta.url), "utf8");
  for (const s of STATUSES) {
    assert.match(cfg, new RegExp(`'status-${s}': \\{ DEFAULT: 'hsl\\(var\\(--status-${s}-bg\\)\\)', edge: 'hsl\\(var\\(--status-${s}-edge\\)\\)', strong: 'hsl\\(var\\(--status-${s}-strong\\)\\)' \\}`));
  }
  const eyebrow = readFileSync(new URL("../components/attention/StatusEyebrow.jsx", import.meta.url), "utf8");
  for (const s of STATUSES) {
    for (const cls of [`border-status-${s}-edge`, `bg-status-${s}`, `text-status-${s}-strong`]) assert.ok(eyebrow.includes(cls), cls);
  }
});
