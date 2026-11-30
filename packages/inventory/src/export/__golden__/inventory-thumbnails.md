# Component inventory: https://shop.example.com/category/shoes

Scanned 2026-11-29T10:15:00.000Z · engine 0.3.0 · 3,412 elements · 4 components · 4 overrides applied, 1 unmatched

## Layout

| Component | Instances | Variants | Confidence |
| --- | ---: | ---: | --- |
| Footer | 1 | 1 | high (0.80) |

## Card

| Component | Instances | Variants | Confidence |
| --- | ---: | ---: | --- |
| ProductTile (edited) | 4 | 2 | high (0.80) |

## Control

| Component | Instances | Variants | Confidence |
| --- | ---: | ---: | --- |
| Button (edited) | 8 | 2 | high (0.80) |
| ButtonLookBtnDanger (edited) | 2 | 1 | high (0.80) |

## Components

### Button

- control · 8 instances · confidence high (0.80)
- Name: class "button" (strong class rule)
- Structure: `button(btn)`
- Style: `bg:fff fg:333`
- Variants: default (6), Chip (2)
- Edited: merged, split

![Button](data:image/webp;base64,AgME/w==)

### ProductTile

- card · 4 instances · confidence high (0.80)
- Name: set by the user
- Structure: ``article(img, div(h3, span[price|sale]), `code`)``
- Style: `bg:fff fg:333`
- Variants: default (3), look card-sale (1)
- Parts: Price (indicator, in 100%)
- Edited: renamed

![ProductTile](data:image/webp;base64,AQID/w==)

### ButtonLookBtnDanger

- control · 2 instances · confidence high (0.80)
- Name: given when the user split it off
- Structure: `button(btn-danger)`
- Style: `bg:f00 fg:fff`
- Variants: look btn-danger (2)
- Edited: split
- Thumbnail: none captured

### Footer

- layout · 1 instance · confidence high (0.80)
- Name: class "footer" (strong class rule)
- Structure: `footer(footer)`
- Style: `bg:fff fg:333`
- Variants: default (1)
- Thumbnail: none captured

## Hidden

Marked "not a component":

- Badge
