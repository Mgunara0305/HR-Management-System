# Chart colour guide

The seven chart hues, what each one means, and the three rules that keep them
meaning it.

Guarded by `tests/unit/chart-palette.test.ts`.

---

## 1. The hues

Defined in `src/app/globals.css`, consumed through `src/lib/charts/palette.ts`.
Never write a hex value or a Tailwind palette class into a chart.

| Key | Light | Dark | Used for |
|---|---|---|---|
| `blue` | `oklch(0.546 0.223 262.9)` | same | Time and attendance |
| `teal` | `oklch(0.582 0.109 187.2)` | same | Workforce — headcount, hires |
| `purple` | `oklch(0.554 0.244 292.6)` | same | Leave, transfers, promotions |
| `green` | `oklch(0.527 0.142 150.1)` | same | Completed, approved |
| `amber` | `oklch(0.646 0.163 66.6)` | same | Pending, late, overdue |
| `rose` | `oklch(0.586 0.235 12.4)` | same | Exits, absence, critical |
| `slate` | `oklch(0.554 0.041 257.4)` | `0.646 …` | **Reserved** — neutral and inactive only |

`slate` is the only hue that shifts between themes; it is the only one used as
a background-adjacent neutral, where a fixed lightness would disappear.

---

## 2. Rule one — colour follows the entity, not its position

`SERIES` maps a concept to a hue:

```ts
exits: "rose",
headcount: "teal",
pending: "amber",
```

A reader who learns "rose is people leaving" on the dashboard should not have
to relearn it on the reports page. Charts therefore reference `SERIES.exits`,
never "the second series".

If a chart plots something with no `SERIES` entry, add one. Passing a raw hue
is how the mapping erodes.

---

## 3. Rule two — six is the ceiling

`CATEGORICAL` is a fixed, ordered list of six hues for breakdowns with no
inherent meaning — by department, say.

```ts
categorical(n)   // throws past six
```

**It does not cycle.** A seventh category reusing the first hue is a chart that
lies: two visibly identical slices that are not the same thing. The options are
to group the tail into "Other" or to split the chart. `MAX_CATEGORIES` exists
so a caller can check before rendering.

`decorativeHue(i)` *does* cycle, and is the deliberate exception — it exists
for the dashboard stat tiles, where the colour carries no meaning at all and
the label beneath the number does all the work. Never use it in a chart.

---

## 4. Rule three — some pairs need a second channel

`NEEDS_SECOND_CHANNEL` lists hue pairs that cannot rely on colour alone:

```ts
[["amber", "green"]]
```

Amber and green are the classic red-green confusion pair; under deuteranopia
and protanopia they converge. A chart using both must add a second channel —
a dash pattern, a direct label, a marker shape — and `needsSecondChannel(hues)`
tells you when.

The other pairs cleared the ΔE threshold under simulated deuteranopia,
protanopia and tritanopia, which is why this list has one entry rather than
being a general warning about colour.

---

## 5. Status hues are not chart hues

The five `--status-*` pairs are a separate reserved set. A colour that means
"critical" in a status pill cannot also be "series 4" in a chart on the same
screen.

This is why `--chart-*` and `--status-*` are distinct token families even
where the underlying hue is close: `--chart-green` and `--status-good` share a
hue angle but are not the same variable, and changing one must not silently
change the other.

---

## 6. What was wrong before

`--chart-2` through `--chart-5` were greyscale — four series rendering as four
indistinguishable greys. That is what this palette replaced, and it is why the
tokens are now named by hue rather than numbered: `--chart-2` gave no signal
that it had stopped being a colour.
