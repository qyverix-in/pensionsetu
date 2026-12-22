# PensionSetu design

PensionSetu shares the Qyverix "paper and ink" look with os.qyverix.in: warm paper, black ink,
one vermilion accent. The tokens live in `frontend/tailwind.config.ts` and `frontend/src/index.css`.

## Colour

| Token | Hex | Use |
|---|---|---|
| paper (`bg-background`) | `#F1EEE6` | page background, with a faint grain |
| paper-sheet (`bg-card`) | `#FBFAF6` | cards, inputs |
| paper-2 (`bg-muted`, `teal-soft`) | `#E9E5DA` | quiet highlight backgrounds |
| ink (`teal-deep`, `ink`) | `#121110` | text, headings, primary buttons, active navigation |
| mute (`text-muted-foreground`) | `#5F5A51` | secondary text (5.9:1 on paper) |
| vermilion (`verm`, `accent-orange`) | `#E2452A` | the "Setu" in the logo, the full stop after display headlines, focus rings, link underlines |
| vermilion ink (`verm-ink`) | `#B8301A` | vermilion text that must pass 4.5:1 |

Document colours (`doc-*`) are the paper an applicant handles: form (pink), passbook (blue),
PRAN card (green), photo (lilac), note (yellow). Each has an `-ink` partner for text on it.
The home page's six choices use the same colours.

The older names `teal-*`, `mint`, `ivory` and `accent-*` are kept as aliases so existing screens
follow the palette; use the new names in new code.

## Type

- **Geist** for everything, **Geist Mono** for reference numbers, PRANs and small document labels (`.mono-label`).
- Telugu and Hindi fall back to Noto Sans Telugu / Devanagari. Tight display tracking applies to Latin text only,
  and Telugu/Hindi display lines get more line height.
- Display headlines use `.display .dot-end`: the vermilion full stop (a danda `।` in Hindi).
- Form labels stay 14px sentence case, for older readers; the reference's tiny capitals are used only on paper illustrations.

## Shape

Corners are small: 5px buttons and fields, 6px cards, 2px progress bars. Shadows are reserved for the paper
illustrations (`shadow-paper`); cards use a hairline border instead.
