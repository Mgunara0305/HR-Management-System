/**
 * Contrast audit (Phase 9).
 *
 * The structural accessibility audit deliberately does not claim anything about
 * colour, and the Phase 9 restyle introduced a brand blue and reworked both
 * palettes on the strength of how they looked. "It looks fine" is exactly the
 * judgement people with normal colour vision get wrong, so this computes the
 * ratios instead.
 *
 * Colours are read from `globals.css` and converted oklch -> oklab -> linear
 * sRGB -> sRGB, rather than from the hex fallbacks the build emits: the
 * fallbacks are what old browsers get, and asserting against them would leave
 * the values modern browsers actually render unchecked.
 *
 * Thresholds are WCAG 2.1 AA: 4.5:1 for body text, 3:1 for large text
 * (>=24px, or >=18.66px bold) and for the boundary of a UI component.
 */
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");

// ---------------------------------------------------------------------------
// oklch -> sRGB
// ---------------------------------------------------------------------------
const oklchToSrgb = (L, C, hDeg) => {
  const h = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(h);
  const bb = C * Math.sin(h);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * bb;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * bb;
  const s_ = L - 0.0894841775 * a - 1.291485548 * bb;

  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;

  const lr = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  const enc = (c) => {
    const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return Math.min(1, Math.max(0, v));
  };
  return [enc(lr), enc(lg), enc(lb)];
};

const relativeLuminance = ([r, g, b]) => {
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

const contrast = (c1, c2) => {
  const l1 = relativeLuminance(c1), l2 = relativeLuminance(c2);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
};

const hex = ([r, g, b]) =>
  "#" + [r, g, b].map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");

// ---------------------------------------------------------------------------
// Read the tokens out of each theme block
// ---------------------------------------------------------------------------
function tokensFrom(blockRe) {
  const block = css.match(blockRe);
  if (!block) throw new Error(`Could not find theme block ${blockRe}`);
  const out = {};
  for (const m of block[0].matchAll(
    /--([a-z-]+):\s*oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+)%)?\)/g,
  )) {
    // Tokens carrying an alpha are composited elsewhere; contrast against a
    // translucent border is not a claim this audit can make honestly.
    if (m[5] !== undefined) continue;
    out[m[1]] = oklchToSrgb(Number(m[2]), Number(m[3]), Number(m[4]));
  }
  return out;
}

const light = tokensFrom(/:root\s*\{[\s\S]*?\n\}/);
const dark = tokensFrom(/\.dark\s*\{[\s\S]*?\n\}/);

// ---------------------------------------------------------------------------
// The pairs a user actually reads
// ---------------------------------------------------------------------------
const PAIRS = [
  // [label, foreground token, background token, minimum, note]
  ["Body text on page", "foreground", "background", 4.5],
  ["Muted text on page", "muted-foreground", "background", 4.5],
  ["Card text on card", "card-foreground", "card", 4.5],
  ["Primary button label", "primary-foreground", "primary", 4.5],
  ["Nav label on sidebar", "sidebar-foreground", "sidebar", 4.5],
  ["Inactive nav on sidebar", "muted-foreground", "sidebar", 4.5],
  ["Active nav row", "sidebar-accent-foreground", "sidebar-accent", 4.5],
  // The brand blue as text on white is the one most likely to fail, and it is
  // used for links and the active row label.
  ["Brand blue as text", "primary", "background", 4.5],
  // Non-text: the logo badge and the active-row edge bar are UI components
  // carrying meaning, so 3:1 is the bar they have to clear.
  ["Logo badge vs page", "primary", "background", 3, "component"],
  ["Active edge bar vs sidebar", "primary", "sidebar", 3, "component"],
];

// Adjacent background surfaces are NOT covered by WCAG 1.4.11. That rule is
// about the boundary of a UI component and about graphics needed to understand
// content — not about whether a card is a slightly different grey from the page
// behind it. Requiring 3:1 between surfaces would fail every design system that
// uses subtle elevation, and the separation people actually perceive here comes
// from the border. So these are reported, not asserted.
const SURFACES = [
  ["Sidebar vs page ground", "sidebar", "background"],
  ["Card vs page ground", "card", "background"],
  ["Active nav row vs sidebar", "sidebar-accent", "sidebar"],
];

let failures = 0;
const report = (themeName, tokens) => {
  console.log(`\n# ${themeName}\n`);
  console.log(
    "  Pair                          Foreground  Background   Ratio   Needs   ",
  );
  console.log(
    "  ---------------------------------------------------------------------",
  );
  for (const [label, fg, bg, min, kind] of PAIRS) {
    const f = tokens[fg], b = tokens[bg];
    if (!f || !b) {
      console.log(`  ${label.padEnd(28)} (token missing: ${!f ? fg : bg})`);
      failures++;
      continue;
    }
    const ratio = contrast(f, b);
    const pass = ratio >= min;
    if (!pass) failures++;
    // A pair that clears AA by two hundredths is one token tweak from
    // failing, and nobody will re-run this when they tweak it.
    const margin = ratio - min;
    const flag = !pass ? "FAIL" : margin < 0.25 ? "ok (tight)" : "ok";
    console.log(
      `  ${label.padEnd(28)} ${hex(f).padEnd(11)} ${hex(b).padEnd(11)} ` +
        `${ratio.toFixed(2).padStart(6)}  ${String(min).padStart(4)}   ` +
        `${flag}${kind === "component" ? "  (component)" : ""}`,
    );
  }

  console.log("\n  Surface separation (reported, not a WCAG requirement)");
  for (const [label, a, b] of SURFACES) {
    const x = tokens[a], y = tokens[b];
    if (!x || !y) continue;
    console.log(
      `  ${label.padEnd(28)} ${hex(x).padEnd(11)} ${hex(y).padEnd(11)} ` +
        `${contrast(x, y).toFixed(2).padStart(6)}`,
    );
  }
};

report("Light theme", light);
report("Dark theme", dark);

console.log(
  `\n# ${failures === 0 ? "All pairs meet WCAG 2.1 AA" : `${failures} pair(s) below AA`}`,
);
console.log(
  "# Computed from the oklch source values, not the build's hex fallbacks.\n" +
    "# Not covered: text over images, focus-ring visibility, and any colour\n" +
    "# introduced inline in a component rather than through a token.",
);

process.exit(failures === 0 ? 0 : 1);
