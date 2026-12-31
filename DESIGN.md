# UI design: Morning handover

One page for the morning manager. The goal is to show what needs action within 60 seconds, with the original evidence one click away.

This file describes layout, style and behaviour only. All hotel names, rooms, items, counts and warnings on the page come from the API response.

## Principles

- Calm and readable. Hierarchy comes from spacing, weight and soft tints.
- Urgent work comes first. Nothing decorative sits above it.
- Every item leads to its original source text, shown in full.
- A failed or empty response never looks like a clear night.

## Page structure

From top to bottom:

1. **Top bar**: building icon and hotel name on the left, date control on the right.
2. **Title row**: "Morning handover" with the shift line below it, for example "Saturday 30 May 2026, shift ending 07:00 (+08:00)". On the right, one count per priority.
3. **Warning panel**: "Unclear or missing information", one bullet per warning. Hidden when there are no warnings.
4. **Act now**: full width.
5. **Pending** and **For your information**: side by side, with Pending slightly wider.

Content width is 1120px maximum, centred, with 24px side padding. Main padding is 40px top and 72px bottom. The gap between blocks is 28px, and 32px between priority sections.

Not included: sidebar, search, filters, avatar, hotel switcher.

## Tokens

Define these once as CSS variables.

| Token | Value | Use |
|---|---|---|
| `--page` | `#FAF8F4` | Page background, source blocks |
| `--surface` | `#FFFFFF` | Cards |
| `--border` | `#ECE8DF` | Card borders |
| `--divider` | `#F0EDE6` | Lines between items, source block borders |
| `--hover` | `#FCFBF8` | Item hover |
| `--text` | `#2C3646` | Main text |
| `--text-muted` | `#5E6776` | Secondary text |
| `--link` | `#46608A` | Source counts |
| `--bar` | `#556B8D` | Top bar, primary button |
| `--bar-control` | `#4A5F80` | Date control |
| `--bar-control-hover` | `#3F5371` | Date control hover |
| `--focus` | `#7D97BD` | Focus ring on light surfaces |

Section colours:

| Section | Background | Text and icon |
|---|---|---|
| Act now | `#FBF1EC` | `#874328` |
| Pending | `#EFF3F8` | `#3E5779` |
| For your information | `#F5F3EE` | `#565D69` |
| Warning, empty feed | `#FCF8EC`, border `#EFE6CC` | heading `#6A5420`, icon `#8A6D2A`, body `#4D4838` |
| Failed | `#FCF4F0`, border `#EFD9CE` | heading `#7F4128` |

State badges:

| API value | Label | Background | Text |
|---|---|---|---|
| `still_open` | Still open | `#F7F0DF` | `#6A5420` |
| `new_tonight` | New tonight | `#EAF0F7` | `#3E5779` |
| `newly_resolved` | Newly resolved | `#E8F2EB` | `#38614A` |
| `resolved_earlier` | Resolved earlier | `#F1EFEA` | `#5B606B` |

Shape: cards 14px radius, controls and source blocks 10px, badges 7px. Card shadow is `0 1px 3px rgba(60, 66, 80, 0.04)`. No gradients or blur.

## Typography

Figtree from Google Fonts in weights 400, 500 and 600, with `system-ui, sans-serif` as fallback. Base size 16px, line height 1.55.

| Element | Size | Weight |
|---|---|---|
| Page title | 32px | 600 |
| Section heading | 18px | 600 |
| Warning heading | 17px | 600 |
| Item title | 17px | 500 |
| Body and item detail | 16px | 400 |
| Badge, source count, source label | 14px | 400 |

## Components

**Date control.** One rounded group: previous button, calendar icon with the date as "Sat, 30 May 2026", next button. Each part is 44px high. Clicking the date opens a native date input layered invisibly over the label. Any valid date can be chosen.

**Priority counts.** Three soft-tinted links such as "4 Act now", "8 Pending", "7 FYI". The number is 18px at weight 600. Each link jumps to its section. Counts are calculated from the response.

**Section card.** Tinted heading row with a thin outline icon, the title and the item count. Icons: alert circle, clock, info circle. Section title in the third card is "For your information".

**Item.** The whole row is a button with 21px by 28px padding:

- title, with a thin chevron at the top right
- detail in muted text
- state badge on the left, document icon and source count on the right of the same row

All items start collapsed. The chevron rotates when an item is open. Opening an item closes the one that was open.

**Source block.** Shown under an open item, one block per reference:

- muted label with source ID, time and room when available
- original text in full, with line breaks kept
- for non-English text, a line starting "Machine translation:"

Never shorten source text.

**Icons.** Inline SVG, 1.4 to 1.5px stroke, round caps, no fill, `aria-hidden="true"`.

## Page states

| State | Behaviour |
|---|---|
| Loading | White card with "Preparing the handover…" and three neutral bars. Uses `role="status"`. |
| Failed | "The handover could not be generated", then "This does not mean the night was clear. Try again. If it keeps failing, ask the night team for the log." and a "Try again" button. Uses `role="alert"`. |
| Empty feed | "No input received; verify the feed." with "Check with the night team before assuming all is clear." |
| Section with no items | Keep the section and show "No items". |

Hide counts and sections while loading, after a failure and for an empty feed. The date control stays available in every state.

## Accessibility and small screens

- Use real buttons, links, labels and headings. Items use `aria-expanded`.
- Everything works with the keyboard and has a visible focus ring. Use a white ring inside the top bar.
- Text contrast is at least 4.5:1. State and priority always have a text label.
- Interactive targets are at least 44px high.
- On narrow screens the title row wraps and the two lower sections stack. The page never scrolls sideways.
- Respect `prefers-reduced-motion`.
- Render all source text as text, never as HTML.
