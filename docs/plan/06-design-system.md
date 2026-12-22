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
| Primary | Red pill, white 600, height 48, padding 32, arrow slides 4 px on hover | The one main action |
| Positive | Green pill, 2 px white edge on black | Header action, "Clear to donate" |
| Light | White pill, black or red text | On red or photos |
| Glass | Black 60%, 2 px white edge | Second action on photos |
| Outline | White, 1 px red, green or black, radius 6 | "View all" |
| Gradient | Green to red, radius 8, full width, 60 high | Final submit in public forms |
| Quiet | Text only | Cancel, back |

The Gradient uses `#006600` → `#DC241F`; the site's brighter green fails contrast under white text.

Every button has: default, hover, focus ring (2 px, offset 2), pressed (scale .98), loading (spinner, same width, cannot be pressed twice), disabled **with a visible reason**, success. Touch size is at least 48 × 48, and 56 in nurse screens.

## Sections and cards from the site
| Pattern | Reused for |
|---|---|
| Hero with glass panel, three facts, tall rounded photo, "Proudly Kenyan" tag | Home, donor dashboard |
| Diagonal-cut photo with pill, headline, facts, button | Registration, event detail |
| Three action cards with 6 px left edge (red, green, black) and round arrow | Home, donor quick actions |
| Number card with round icon and 3 px bottom edge | Home impact, every dashboard |
| Red donut "5K+" | Targets and completion |
| Zig-zag steps with photos (register, screen, donate, recover) | Home, "what to expect" |
| Photo card with dark veil and white title | Events, gallery |
| Card with coloured header band | Centres, stages |
| Red section with drop pattern and glass cards | Closing call to action |
| Dismissible red alert strip | Urgent blood need, set by admin |
| Selectable option tiles | Questionnaire, slot, role |
| Card with left accent | Alerts, contacts |

Radius: 6 inputs, 8 tiles, 12 cards, 16 large cards, pill for buttons. Shadow: soft at rest, lifts 4 px on hover. Width: 1280. Section space: 96 desktop, 56 phone. Icons: Lucide, line style.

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
