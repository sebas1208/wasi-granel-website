# 29: Quick View ordering — defined options with multipliers, no free weight

**Status:** DONE 2026-12-18 — closed by the owner. He accepted it three weeks after the revision landed and
said plainly that he did not want to stay blocked on it, so it closes on his word rather than on a further
browser pass of his own. Worth recording honestly: the last build before the revision passed a green gate and
he still rejected it on sight, so the gate was never the acceptance here — his eyes were, and this time he
chose to accept without another look. It was closed and the owner then looked at it in the browser and
rejected the interaction. **His words:** "the UI/UX is bad, I don't want to have a list per option, better a
option selector and then a quantity selector. Then g and kg should read as it don't translate to lb."

So the rules below stand (defined options, the dollar option only on weight-priced products, unit options take
quantity only, no arbitrary weight) but the SHAPE changes: one option selected plus one quantity, one cart
line — not a row per option each carrying its own multiplier. And the labels stop converting into the
product's pricing unit: a 500 g option reads "500 g", not "1.10 lb". That reverses this ticket's own earlier
acceptance line about a derived label, at the owner's instruction.

**What to build:** the ordering control in the product Quick View. Today it accepts an **arbitrary weight**;
the owner wants that removed.

**Decided by the owner 2026-11-17** (it surfaced while planning checkout, ticket 23):

- **The free weight input goes.** A customer picks from the product's **defined options**, not a weight they
  invent.
- **Multipliers (quantity) apply to EVERY option kind** — 1 lb / 2 lb / 3 lb, $5 / $10, and several Porciones.
- **The dollar amount is offered on weight-priced products only.** You cannot buy *"a dollar of a unit"* —
  `unit` options (Porción, Funda, Unidad) have quantity but no dollar field.
- The 50 g minimum (`MIN_GRAMS`) stops being a customer-facing rule, because arbitrary weights — and so
  arbitrary weights below it — are no longer expressible. **Confirm** whether any minimum still applies to
  multiples (e.g. a single ½ lb option is 227 g, comfortably above it).

**What the data gives us** (`.scratch/storefront/canonical/products.json`, 278 products):

| shape | count | contents |
| --- | --- | --- |
| `{kind, label, price}` | 264 | `unit` options — Porción ×146, Funda ×57, Unidad ×3, Paquete ×1 |
| `{kind, price, weightGrams}` | 159 | `weight` options — a gram value and a price, **no label** |

There is also a `money` kind already present in the data (Quinoa Roja has one), which is the dollar option.

**The open question is answered:** the 50 g rule (`MIN_GRAMS`) stops being customer-facing entirely, because
arbitrary weights — the only way to get below it — become unexpressible. The implementer should still assert
that no *defined* option in the canonical catalog prices below 227 g (½ lb), since a defined option is what
would replace it.

**The label problem is already solved:** weight options carry no display label, so the UI derives it from
`weightGrams` — `formatInUnit()` in `apps/web/lib/payload.ts` exists for exactly that.

**The CMS side is already done:** ticket 23's migration `20261117_161338` added `money` to
`enum_orders_items_kind`, and the write path validates `weight` → grams > 0, `money` → amount > 0,
`unit` → neither. So this ticket needs **no** schema change — it is UI and pricing logic only.

**Where the order record stands:** a cart line already carries `optionLabel`, a multiplier (`qty`) and/or an
amount, so **`Orders` needs no structural change** for this beyond that enum value.

## Plan

Everything needed already exists in `apps/web/lib/payload.ts`; this is mostly one component and its
consequences.

**Files**
- `apps/web/components/tienda/weight-modal.tsx` — the ordering control and the whole of the work. It holds the
  free-amount input (`#custom-amount`), the gram pills (`modal-gram-selector`), the unit quantity (`#unit-qty`)
  and four `MIN_GRAMS` gates (lines ~121, 158, 169, 401) that all come out.
- `apps/web/lib/payload.ts` — helpers only, no removals: `productOptions`, `weightOptions` / `moneyOptions` /
  `unitOptions`, `optionPrice`, `optionLabel`, `formatInUnit`, `formatGrams`, `minMoney`, `gramsForMoney`.
  `MIN_GRAMS` itself stays (the pricing floor maths uses it) even though it stops being a customer-facing rule.
- `apps/web/lib/cart.ts` — no shape change: a line already carries `optionLabel`, `qty` and `amount`.

**Steps**
1. The control renders the product's **defined options** only. Each option row takes a multiplier, for every
   kind — more Porciones, more 1 lb bags, more $5 units.
2. The dollar field appears **only for weight-priced products** — never for `unit` options, which take a
   quantity and nothing else.
3. Delete the free weight input and its validation, and all four `MIN_GRAMS` error paths.
4. Weight options get their label from `formatInUnit(grams)`; `formatGrams` covers the gram display.

**The gate will need updating, and this is the part to get right.** `e2e/layout.spec.ts` currently protects
the behaviour this ticket removes:
- line ~413 asserts a product with **no weight-kind option** "must be buyable at ANY weight", and fills
  `#custom-amount` — the exact thing being deleted.
- line ~463 asserts the error text `Mínimo 50 g`.
- line ~605 matches a cart line on `label: "1 lb"` with an `amount` — the shape changes.
These assertions must be **updated to the new truth with a comment naming the owner's decision**, exactly as
the checkout button's `toBeDisabled` assertion was when ticket 23 made it functional. Deleting the test or
loosening it to always-pass is not acceptable; the ordering control must still be asserted, on its new rules.

**Absorbs a ticket-24 item:** the dead `grams` / `suffix` locals in `weight-modal.tsx` (~lines 77, 89) are in
the file being rewritten, so they go with it. Worth striking from ticket 24 rather than leaving a stale entry.

**Verification:** the Quick View is client-interactive, so browser-verify both viewports per `AGENTS.md`, plus
`check:layout` green, `tsc` and `lint` clean.

## Polish rounds after the revision (all on his review, all verified)

Four rounds, each found by him looking at the real thing and none by the gate:

1. **The interaction** — a row per option with its own multiplier became one option selected plus one quantity.
2. **The quantity control** — the `<input type="number">` (a browser-drawn field with spinner arrows) became a
   displayed number between the buttons, measured as `appearance: none` with no border and no background.
3. **The pill labels** — `c/u` came off (the price is already per option), and the dollar option stopped
   printing its own figure twice.
4. **The unit option's label** — a `unit` option now shows only its price. Its label is a container word
   ('unidad', 'Porción', 'Funda') and the price is already per option, so the word restated the number. Weight
   and money options keep their labels, because there the label IS the quantity.

That pattern is the useful lesson: every one of those four was a presentation judgement the layout gate is
structurally unable to make. A green gate says the code matches the tests.

## Acceptance
- [x] The Quick View offers only the product's defined options, each with a multiplier.
      **Verified 2026-11-17** in a real browser at 1280 and 390: Almendras offers its five defined options,
      each with its own `− n +` multiplier, defaulting to 1×. The free amount input, the "Aplicar" button and
      every `MIN_GRAMS` error path are gone.
- [x] A dollar amount is offered for weight-priced products and **not** for unit-priced ones.
      **Verified 2026-11-17** — Manzanilla (unit) offers exactly one row, no weight rows and no money row.
      Quinoa (weight-priced) offers its `$1.00` row. All 95 money options in the catalog sit on weight-priced
      products.
- [x] No free-text or arbitrary-weight input remains anywhere in the ordering path.
      **Verified 2026-11-17** — `#custom-amount` count 0, and the gate now asserts its absence rather than
      its presence.
- [x] Weight options display a derived label (e.g. 454 → "1 lb").
      **Verified 2026-11-17** — 454 → "1 lb". See the open question below: the derivation follows the
      product's own unit, which reads awkwardly for round gram figures.
- [x] `check:layout` green at desktop 1280 and mobile 390; `tsc` and `lint` clean.
      **Verified 2026-11-17** by the parent's own run: **36 passed, 2 skipped, 0 failed**; `tsc` exit 0;
      `lint` 0 errors.

The gate assertions that protected the removed behaviour were rewritten to the new truth, with the comment
recording that the owner reversed an earlier decision — that block was a deliberate regression guard from a
previous round, so it is contradicted in writing rather than quietly dropped. The unit-product test was
strengthened, not relaxed.

**Verified end to end:** a control-produced weight line at a multiplier of 2 stored `optionLabel '1 lb'`,
`grams 453.592`, `qty 2` with the right subtotal, and money/unit lines stored alongside it. The write path
accepted every shape the new control produces, unchanged.

## Revision 2026-11-17 (same day, after the owner looked at it in the browser)

The owner rejected the interaction above, verbatim: *"the UI/UX is bad, I don't want to have a list per
option, better a option selector and then a quantity selector. Then g and kg should read as it don't
translate to lb."* Both corrections are now built; everything above this section describes the rejected
first build.

1. **One option, one quantity, one cart line.** The list of rows-with-their-own-multiplier is gone. The
   control is Stitch's own shape (`modal-gram-selector`'s pill grid + the `modal-qty` stepper beside the
   CTA): pick ONE option from the selector (`role="radiogroup"`, one `aria-checked="true"` at a time),
   set ONE quantity, add. The CTA adds exactly one cart line. The rules are unchanged: the product's own
   defined options in CMS order; a `$` option only on weight-priced products; a unit option takes a
   quantity and nothing else; no free amount input.
2. **Grams read as grams.** A weight option shows its CMS label when it has one ("1 lb"), otherwise the
   grams as the data holds them (`formatGrams`: 500 → "500 g", 1000 → "1 kg") — never converted to the
   pricing unit. `formatInUnit` is untouched (the canonical price text still uses it). The cart line's
   `label` is the same string the control showed. Live catalog: 604 weight options, 304 of them with no
   CMS label; max options on any product = 5 (95 products with 5, 55 with 4, 128 with 1), so the selector
   is a handful of pills and no option is unreachable.

**Verified 2026-11-17 (revision)** in a real browser at 1280 and 390 with a throwaway Playwright script:
Almendras renders 5 pills — `1 lb | $5.99 c/u`, `½ lb | $3.00 c/u`, `500 g | $6.60 c/u`,
`1 kg | $13.21 c/u`, `$1.00 | $1.00 c/u` — one `aria-checked`, one `#modal-qty`; picking `500 g` shows
`500 g` / `$6.60` (no "1.10 lb" anywhere), quantity 2 shows `500 g × 2` / `$13.20`, and the add stores ONE
line `{productId 28, kind weight, grams 500, label "500 g", qty 2, unitPrice 6.6}`. Manzanilla (unit) shows
one pill (`unidad`), quantity only, no weight selector, no `$` option. The gate's two rewritten tests pass
on both projects; the absent-control assertions (#custom-amount, Aplicar, Mínimo N g, modal-amount-error)
are unchanged. `tsc` exit 0, `lint` 0 errors.

**End to end after the revision:** POST /api/orders with the three lines the revised control produced
(Almendras 500 g × 2, Almendras $1 × 1, Manzanilla unidad × 3) → **200 `{reference: "WG-2026-0018"}`**,
stored as `subtotal 17.95` with `optionLabel` "500 g" / "$1.00" / "unidad" and server prices. The write
path needed no change.

## Two data findings, neither a control bug

1. **Derived labels read awkwardly for round gram figures.** `formatInUnit` follows the product's pricing
   unit, so a 500 g option on a per-lb product reads **"1.10 lb"**. 450 of 604 weight options carry no CMS
   label, so this affects most of the catalog. A sensible fix would prefer the unit the figure is round in —
   454 → "1 lb", 500 → "500 g" — but it is a presentation decision and it is the owner's.
2. **Four products have a single 25 g option on a `$0/lb` rate** (`semillas-de-amapola-25-gr`,
   `cloruro-de-calcio`, `agar-agar`, `alginato`), which renders as **"0.06 lb · $0.00"**. That is the known
   unpriced-product data gap, not the control, and it disappears when the real prices are loaded.
