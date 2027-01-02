# 06 Design system

Measured from iamkenyanbyblood.org on 22 December 2026, on seven pages, at 1440 and 390 pixels wide. The system should feel like the next room of the same house.

## Identity
- **Black header, 1 px green line beneath.** Emblem and the wordmark iam**K**enyan**B**y**B**lood, with K and B in red and the second B in green, as on the site.
- **The attached logo** (hand and heart, "KENYAN BY BLOOD FOUNDATION") goes on white: sign-in, donor card, certificates, PDFs, emails. Its colours (green `#1AA882`, red `#C22328`, brown `#7A5E5B`) stay inside the logo. The interface uses the website's palette.
- Ask KBBF for the logo as SVG. The supplied PNG is 245 × 206 and will blur in print.

## Colour
| Token | Value | Use |
|---|---|---|
| `red` | `#DC241F` | Main action, donor identity. White on it: 4.87:1 |
| `red-dark` | `#B01C19` | Hover; red text on tinted backgrounds (5.94:1) |
| `red-deep` | `#8A1C1A` | Gradient end |
| `green` | `#006600` | Second action, success, header button. White on it: 7.24:1 |
| `green-dark` | `#004D00` | Hover |
| `green-bright` | `#16A34A` | Gradients and icons only; white text on it fails (3.3:1) |
| `black` | `#000000` | Header, footer, third accent |
| `ink` / `body` / `muted` | `#111827` / `#4B5563` / `#6B7280` | Text |
| `line` / `mist` / `white` | `#E5E7EB` / `#F9FAFB` / `#FFFFFF` | Borders, section background, cards |
| `tint-red` / `tint-green` | `#FCE9E9` / `#E6F0E6` | Icon circles, pills |
| `on-dark-red` / `on-dark-green` | `#F87171` / `#4ADE80` | Highlight words on black |
| `amber` on `#FFFBEB` | `#92400E` | Warnings |

**Signature gradients.** Flag wash: `#006600` 70% → white 30% → `#DC241F` 70%. Red call to action: `#DC241F` → `#8A1C1A`, bottom right. Contact band: `#16A34A` → black → `#DC2626`. Photo veil: black 80% → red 70%.

Red is the brand's action colour *and* the usual danger colour. In clinical screens, danger is therefore never colour alone: it always has an icon, a word and a filled banner. Destructive buttons are outlined in red with an icon and need confirmation.

## Type
Red Hat Display, self-hosted, weights 400, 500, 600, 700, 800; tabular figures for readings, IDs and counts. Bag and donor IDs use Red Hat Mono.

| | Desktop | Phone | Weight |
|---|---|---|---|
| Hero | 60 | 36 | 800 |
| Page title | 36 | 28 | 700 |
| Section | 24 | 20 | 700 |
| Card title | 20 | 18 | 600 |
| Body | 16 | 16 | 400, line height 1.6 |
| Label | 14 | 14 | 500 |
| Big number | 48 to 72 | 40 | 700 |

One or two words of a headline are coloured, as the site does: "**Save Lives**" in green with the hand-drawn red underline.

## Buttons
| Variant | Look | Used for |
|---|---|---|
| Primary | Red, white 600 | The one main action |
| Positive | Green, white 600 | Header action, "Clear to donate" |
| Light | White, black or red text | On red or photos |
| Glass | Black 60%, 1 px white edge | Second action on photos |
| Outline | White, 1 px grey edge, red, green or black text | "View all" |
| Form end | Red, full width | Final submit in public forms |
| Quiet | Text only | Cancel, back |

All buttons share one shape. Heights and padding are in the size system below.

Every button has: default, hover, focus ring (2 px, offset 2), loading (spinner, same width, cannot be pressed twice), disabled **with a visible reason**, success. Touch size is at least 44, 48 for main buttons, and 56 for the main nurse actions.

## Sections and cards from the site
| Pattern | Reused for |
|---|---|
| Hero with glass panel, three facts, tall rounded photo, "Proudly Kenyan" tag | Home, donor dashboard |
| Diagonal-cut photo with pill, headline, facts, button | Registration, event detail |
| Three action cards with a coloured icon and a chevron | Home, donor quick actions |
| Figure: icon and name, number, one line of meaning. A row of figures shares one frame | Home impact, every dashboard |
| Red donut "5K+" | Targets and completion |
| Zig-zag steps with photos (register, screen, donate, recover) | Home, "what to expect" |
| Photo card with dark veil and white title | Events, gallery |
| Card with coloured header band | Centres, stages |
| Red section with drop pattern and glass cards | Closing call to action |
| Dismissible red alert strip | Urgent blood need, set by admin |
| Selectable option tiles | Questionnaire, slot, role |
| Tinted card with an icon | Alerts, contacts |

Radius: see the size system below. Nothing moves when pointed at; the border darkens. Width: 1280. Section space: 96 desktop, 56 phone. Icons: Lucide, line style.

## Size system (KBBF's request, 29 December 2026)
KBBF sent two reference videos and asked for their sizes, margins and alignment, with our own colours. These sizes are set once, in `apps/web/src/styles.css` (`.desk`) and `ui.tsx`, and pages do not choose their own.

| Part (staff, computer with a mouse) | Size |
|---|---|
| Top bar | 52, with logo / workspace / page |
| Left menu | 232 wide. Rows 28, radius 6, icon 16, gap 8, 2 between rows, 16 before a group. The open page has a light grey fill. Set-up and Audit at the bottom |
| Page edges and gutters | 20 |
| Page head | Title 20, one line under it, buttons on the right, a thin line below |
| Statistics pages | Panels meet along 1 px lines. The side column is 380 |
| Buttons and pickers | 28 high, padding 10, radius 6, icon 16. Input 32 |
| Table | Head 32, rows 40 |
| Label (status) | 20 high, radius 4, dot 6 or icon 12 |
| Text | 13 body, 12 small, 14 section title, 22 figures. Red Hat Text for staff, Red Hat Display for donors and the public |
| Cards | Radius 8, 1 px line, no shadow. Only menus and dialogs have a shadow |

**A finger always gets large sizes.** The compact sizes apply only when the screen is wide and there is a mouse. On a phone or tablet, buttons, tabs, inputs and menu rows are at least 44 high.

## Forms (29 December 2026)
Every form a donor or visitor fills in uses `forms.tsx`: one white card, a heading for each part with a thin line between parts, two fields to a line on a computer and one on a phone. The bottom bar holds the buttons: back on the left, next step on the right; on a phone they are full width with the next step first. Longer forms show their steps on the left, or as a line on a phone. Inputs and buttons are both 44 high. Sign-in pages are one 420 card. No gradients, patterns or large logos behind a form.

## Front page bands (29 December 2026)
Deep red with the moving map, then mist, white and mist, then the dark footer with the flag's colours along its top. Bands are solid colours, 40 above and below on a phone and 64 on a computer. Text never sits on bright moving dots.

## Big visuals to build
1. **Living blood map.** Kenya's 47 counties. Stock as rising fill, drives as pulsing red dots, moving lines for consignments. Admin, KNBTS, PS.
2. **Blood type wall.** Eight large bag shapes that fill to the days of stock left, with a wave. Low is marked with a word and an icon.
3. **Journey of a donation.** A drop travels from arm to drive, lab and supply. Donor history, using only neutral stages.
4. **Chain of custody.** Vertical timeline with photo-style stage headers, people, times, temperatures. One per bag.
5. **Donor card.** Large, flag-edge card with QR, tilts gently, turns to show donations. Screen, PDF, print.
6. **Full-screen moments.** Donor registered; donor cleared; bag saved; drive closed. Green, one line, one next step, under 1.2 s, and never blocking.

Every one has a plain table or list alternative and respects reduced motion.

## Photography
Real KBBF drive photos: people first, warm light. Existing site images to reuse: `hero-image1`, `registration`, `screening`, `donation`, `recovery`, `donate-hero`, `donate-matters`, `about-page-image`, `partner-benefits` and the gallery albums. KBBF supplies originals and confirms consent from identifiable people, since this is a new use. Phase 1 stores them as AVIF and WebP in four widths.

## Where we do better than the site
| On the site | Here |
|---|---|
| Red links on dark photos are nearly unreadable | Contrast checked in CI |
| Sections stay blank until animations run ("Our Purpose" was empty in our capture) | Content is visible first, motion is added |
| Page titles written for search engines ("Impact in Kenya \| Kenyan By...") | Human headlines |
| The donate page closing banner shows what looks like a South Indian temple | Kenyan photography only. KBBF may want to fix this on the website too. |

## Two densities
**Public and donor:** spacious, photographic, playful. **Clinical and admin:** same type, colours and buttons, white background, left navigation, dense tables, no decoration near data. A thin role stripe in the header prevents confusion on shared devices: nurse green, SRBTC amber, RBTC blue, admin red, KNBTS purple, PS gold, following the flowcharts.

## Language and access
WCAG 2.1 AA for all screens, not only donor ones. Swahili text is about a third longer, so no fixed-width labels. Checked with axe, keyboard only, 200% zoom, and a screen reader on the main donor journey.
