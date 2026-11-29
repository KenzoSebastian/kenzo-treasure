# UI & Theme Refactor Brief — Kenzo Treasury (Light & Dark Mode)

> **Status:** `BRAINSTORMING — STEP 1 (CLARIFICATION)`  
> **Design Read:** Calm, precision personal treasury cockpit using calibrated dual-mode surface hierarchy (distinct canvas vs. card elevation), a single disciplined emerald financial accent, crisp 1px hairlines, and zero decorative blur blobs.

---

## 1. Diagnosis: Why the Current Light Mode Looks Flat / Unrefined

Inspection of [`src/app/globals.css`](file:///Users/macbook/project/kenzo-treasure/src/app/globals.css) and the current `/dashboard` Light Mode render reveals four concrete root causes:

1. **Zero Surface Separation (`#FFFFFF` on `#FFFFFF`):**
   Both `--background` and `--card` in `:root` are set to `oklch(1 0 0)` (`#FFFFFF`). Cards sit on a pure white background with no tonal contrast, making the layout feel flat and clinical.
2. **Muddy Ambient Blur Blobs:**
   `WealthHeroCard` and `CashflowCockpitCard` render decorative `blur-3xl opacity-20` corner circles (`bg-emerald-500`). On dark mode these look subtle; on light mode they read as washed-out green smudges.
3. **Generic Grayscale Tokens vs. Undelivered Design System:**
   `docs/DESIGN-SYSTEM.md` defined surface separation, but `globals.css` kept default shadcn neutral grays (`0.97`, `0.922`, `0.205`).
4. **Heavy Visual Weight on Secondary Elements:**
   Navbar borders, card borders, and inset chips compete at similar contrast levels instead of establishing clear visual hierarchy (Canvas → Card → Inset Surface).

---

## 2. Three Calibrated Palette & Theme Directions

All options maintain **strict 4.5:1+ WCAG AA contrast**, a **single primary financial accent**, and **zero monospace on numbers**.

### Option A — Cold Swiss Mineral (Linear / Mercury / Apple Finance style)
*Best for crisp, high-precision financial clarity.*
- **Light Mode:**
  - Canvas (`--background`): `#F4F5F7` (Cool Mineral Gray)
  - Card Surface (`--card`): `#FFFFFF` (Crisp White — clear lift off canvas)
  - Inset / Muted Surface (`--muted`): `#EBEEF2`
  - Hairline Border (`--border`): `#E2E5EA`
  - Primary Text (`--foreground`): `#111827` (Deep Slate Ink)
  - Primary Action (`--primary`): `#111827` (Sharp Charcoal button)
  - Financial Accent: `#059669` (Calibrated Emerald, < 80% saturation)
- **Dark Mode:**
  - Canvas (`--background`): `#0B0D10` (Deep Obsidian Slate)
  - Card Surface (`--card`): `#13161B`
  - Inset / Muted Surface (`--muted`): `#1C2027`
  - Hairline Border (`--border`): `rgba(255, 255, 255, 0.08)`

### Option B — Warm Editorial Stone (Notion / Wise / Swiss Print style)
*Best for a calm, paper-like personal ledger that reduces eye strain.*
- **Light Mode:**
  - Canvas (`--background`): `#F6F6F3` (Soft Off-White Paper)
  - Card Surface (`--card`): `#FFFFFF`
  - Inset / Muted Surface (`--muted`): `#ECECE7`
  - Hairline Border (`--border`): `#E0E0DA`
  - Primary Text (`--foreground`): `#1C1E1B` (Warm Charcoal)
  - Primary Action (`--primary`): `#1C1E1B`
  - Financial Accent: `#15803D` (Forest Emerald)
- **Dark Mode:**
  - Canvas (`--background`): `#121412` (Deep Forest Charcoal)
  - Card Surface (`--card`): `#1A1D1A`
  - Inset / Muted Surface (`--muted`): `#232723`
  - Hairline Border (`--border`): `rgba(255, 255, 255, 0.09)`

### Option C — Crisp Monochrome + Deep Cobalt Accent (Modern Fintech / Stripe style)
*Best if you want emerald strictly for "money positive/surplus" and a distinct cobalt blue for interactive controls/primary focus.*
- **Light Mode:**
  - Canvas (`--background`): `#F8FAFC` (Ice Slate)
  - Card Surface (`--card`): `#FFFFFF`
  - Inset / Muted Surface (`--muted`): `#F1F5F9`
  - Hairline Border (`--border`): `#E2E8F0`
  - Primary Action (`--primary`): `#0F172A`
  - Interactive Accent: `#2563EB` (Cobalt) | Positive/Wealth: `#059669` (Emerald)

---

## 3. Structural UI Cleanups (Independent of Palette)
1. Remove decorative corner `blur-3xl` blobs in `WealthHeroCard` & `CashflowCockpitCard` — replace with crisp `1px` borders and clean surface contrast.
2. Add subtle card elevation in Light Mode (`shadow-[0_1px_2px_rgba(0,0,0,0.04)]`) so white cards pop naturally off the tinted canvas.
3. Calibrate navbar (`AppHeader`) so it feels anchored and clean on Light Mode without heavy gray clutter.
