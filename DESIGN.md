# DESIGN.md — EduCRM Liquid Glassmorphism Visual & Physics Contract

## 1. Experience Principles ("Invisible Security, Zero-Tab Flow, Physical Clarity")
1. **Speed Beats Shadow IT** — calling, brochure sharing, video launch, and 2-click disposition must be faster inside EduCRM than picking up a personal phone.
2. **One Student, One Pane** — zero tab hopping across telephony, WhatsApp, email, SMS, or video.
3. **Calm Prioritization** — default to a ranked Focus Queue (`Single Next Best Action`) instead of noisy unranked tables.
4. **Transparent, Constructive Guardrails** — explain every block (office network, 24h WA window, TRAI calling hours, export lock) in plain language with an immediate compliant action path.
5. **Cohesive Liquid Glassmorphism** — every route, shell rail, bar, card, timeline item, modal, drawer, popover, softphone bar, toast, walk-in kiosk, and error screen sits inside the same physically modeled optical glass world over one shared harmonic caustic light stage.

---

## 2. Real Optics Mathematics & Harmonic Spring Physics
All optical refraction and motion are implemented with **zero external JS dependencies** (`0 KB` added packages) in pure, unit-tested TypeScript modules:

- **Optics Engine (`frontend/src/lib/liquidOptics.ts`)**:
  - **Snell's Law** ($n_1 \sin\theta_i = n_2 \sin\theta_t$) with physical IOR constants (`AIR = 1.0`, `ACRYLIC = 1.49`, `BOROSILICATE_GLASS = 1.52`) and lateral ray slab displacement $\Delta x = t \cdot \frac{\sin(\theta_i - \theta_t)}{\cos\theta_t}$.
  - **Schlick's Fresnel Reflectance** ($R(\theta) = F_0 + (1 - F_0)(1 - \cos\theta)^5$) driving grazing bezel brightness and pointer-tracked specular sheen.
  - **Cauchy Chromatic Dispersion** (BK7 crown glass $n(\lambda) = A + B/\lambda^2$ at `650 nm`, `532 nm`, `450 nm`) driving subtle R/G/B edge dispersion scales inside the shared SVG `<filter id="liquid-refract-lens">` displacement pipeline.
  - **Superellipse Meniscus SDF Bezel** ($|x|^p + |y|^p = 1$, $p = 4$) generating procedural `<feDisplacementMap>` textures once at startup (`< 3 ms`) with neutral interior plateau and curved refracting perimeter.
- **Spring Physics Engine (`frontend/src/lib/springPhysics.ts`)**:
  - **Analytical Damped Harmonic Oscillator** ($m\ddot{x} + c\dot{x} + k(x - x_{\text{target}}) = 0$) solving underdamped ($\zeta < 1$), critically damped ($\zeta = 1$), and overdamped ($\zeta > 1$) regimes in closed form without Euler drift.
  - Synthesizes GPU-composited CSS `linear(...)` timing curves at mount (`--ease-spring-tactile`, `--ease-spring-liquid`, `--ease-spring-sheet`) for zero-JS-per-frame transitions.
  - **Incompressible Droplet Conservation**: Press compression enforces $s_x \cdot s_y \approx 1$ (`scale(1.018, 0.962)`) releasing through the tactile spring curve.
- **Interactive Specular Hook (`frontend/src/hooks/useLiquidSurface.ts`)**:
  - Pointer-tracked Fresnel sheen + spring micro-tilt gated behind `@media (hover: hover) and (pointer: fine)` and disabled under `prefers-reduced-motion: reduce`. Zero React re-renders per frame; rAF loop halts at equilibrium.

---

## 3. 4-Tier Optical Thickness Hierarchy (`frontend/src/styles/glass.css`)
- **Zero Color Gradients**: Every backdrop layer, pane, card, button, badge, input, and skeleton uses flat translucent OKLCH alpha fills (no `linear-gradient` or colored orbs). Only the pointer-tracked Fresnel sheen uses pure white optical highlight reflection.
- **Floating Rounded Silhouettes (Zero Edge-to-Edge Sharp Rectangles)**: All major workspace panes (left rail, global bar, queue sheet, timeline sheet, composer dock, inspector sheet, pipeline table/kanban columns, analytics cards, calendar panels, security header/tables, walk-in card) float independently with `10–12 px` gutters and generous continuous radii (`26 px` panels, `20 px` cards, `9999 px` capsule buttons/badges/inputs/top bar/softphone/toasts).
- **Achromatic Snell Refraction**: Shared SVG `<filter id="liquid-refract-lens">` and `#liquid-refract-pill` use Snell's law + superellipse meniscus SDF displacement without chromatic rainbow color fringes.
- **Consistent Side-Window Controls & Glass Dropdowns**:
  - Every dropdown menu uses `frontend/src/components/ui/GlassSelect.tsx` (portal-rendered `.glass-lens .glass-lens-refract` listbox with `var(--radius-xl)` `26 px` outer corners, `p-2` padding, concentric `rounded-full` single-line / `18 px` multi-line option pills, keyboard navigation, viewport collision flip, and zero native OS `<select>` popups). All other pop-down overlays (`SecurityPosturePill`) share the same `26 px` outer radius.
  - Every collapsible side window uses the symmetric `PanelLeftClose`/`PanelLeftOpen` (navigation rail & queue pane) and `PanelRightClose`/`PanelRightOpen` (inspector pane) icon family, with close controls placed inside each panel's own top-right header and reopen pills on the adjacent center edge only when collapsed.

| Tier | Utility Class | Blur / Saturation | Optical Role | Used On |
|---|---|---|---|---|
| **Stage** | `.liquid-stage` | Monochromatic studio | Cool slate-mist base (`oklch(0.87 0.015 228)` light / `oklch(0.16 0.012 232)` dark) + translucent monochrome depth discs & fine grain | Fixed backdrop behind every route & error boundary |
| **Recessed** | `.glass-recessed` | `blur(18px) saturate(125%)` | Thin neutral frost (`alpha 0.28` / `0.38`) + bright white inset edge | Kanban columns, audio player well, Walk-In notice box, segmented toggle well |
| **Primary Pane / Card** | `.glass-pane` / `.glass-card` | `blur(26px) saturate(125%)` | Medium pure frost (`alpha 0.42–0.52`) + crisp Fresnel white rim | Global bar, slim rail, queue/inbox sheets, timeline pane, composer dock, inspector, tables, cards |
| **Floating Lens** | `.glass-lens` + `.glass-lens-refract` | `blur(34px) saturate(135%)` + achromatic Snell rim | Thick optical lens (progressive `@supports` guard) | Modals, Command Palette (`⌘K`), Disposition Drawer, Security Popover, Walk-In Card, Error Boundary |
| **Inverse Crystal** | `.glass-inverse` | `blur(34px) saturate(135%)` | Deep obsidian-slate capsule (light) / frosted alabaster capsule (dark) | Softphone bar, Toast capsules, Server-waking pill, primary action pills |
| **Warm Sand Glass** | `.glass-note` | `blur(26px) saturate(125%)` | Flat warm translucent sand isolating internal-only memos | Internal Note timeline cards & private composer tab |

---

## 4. Accessibility & Hardware Floor
- **Standard**: IS 17802 / WCAG 2.1 Level AA minimum (target WCAG 2.2 AA).
- **Contrast**: ≥4.5:1 body text (calibrated ≥7:1 on frosted daylight & obsidian-sapphire glass), ≥3:1 UI controls and visible `:focus-visible` outlines.
- **Reduced Motion & Transparency**: Full `@media (prefers-reduced-motion: reduce)` freezes caustic orbits and collapses spatial entrances to crisp opacity fades; `@media (prefers-reduced-transparency: reduce)` and `@supports not (backdrop-filter: blur(1px))` degrade cleanly to solid high-contrast surfaces.
- **Touch / Hit Targets**: ≥24×24 px floor, 44–48 px goal on primary controls and Walk-In QR mobile screens.
- **Hardware**: Compositor-only `transform`/`opacity` animations + `contain: strict` on the backdrop stage for smooth rendering on 4–8 GB office laptops and 320–390 px mobile devices.

---

## 5. Dual-Theme Optical Color Roles (`tokens.css`)
- **Light Mode (Monochromatic Slate-Mist Glass)**: Deeper slate-mist canvas (`oklch(0.81 0.020 228)`) with crisper frosted white glass rims, shadows, and saturation (`140%–150%`), deep slate ink (`oklch(0.13 0.020 232)` primary, `0.25` secondary, `0.32` muted), and deep obsidian-slate primary pill (`oklch(0.20 0.032 232 / 0.94)`).
- **Dark Mode (Smoked Slate Glass)**: Deep slate-charcoal canvas (`oklch(0.14 0.012 232)`) with translucent dark glass (`oklch(0.19–0.24 0.012 232 / 0.52–0.82)`), crisp alabaster ink (`oklch(0.985 0.003 228)` primary, `0.90` secondary, `0.81` muted; WCAG `>= 7.4:1`, APCA `Lc 63–103`), and inverted frosted-white primary pill (`oklch(0.96 0.005 228 / 0.94)`).
- **Internal Note Isolation**: Flat warm translucent sand glass with `"Internal Only — Not Sent to Student"` pill in both themes.
- **Dynamic Session Watermark**: Subtle diagonal overlay (`opacity: 0.038` light / `0.052` dark) displaying `counsellor ID · workstation ID · timestamp` on sensitive cards and sandboxed document previews.
