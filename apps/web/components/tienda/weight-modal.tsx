"use client"

import { useState } from "react"
import Image from "next/image"
import Markdown from "react-markdown"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { useFavorite } from "@/lib/favorites"
import { addToCart } from "@/lib/cart"
import {
  canonicalRateLabel,
  fmtPrice,
  formatGrams,
  hasWeightPricing,
  optionLabel,
  optionPrice,
  productOptions,
  productImageUrl,
  productImageUrls,
  type Product,
  type PurchaseOption,
} from "@/lib/payload"

/**
 * Stitch "Modal Detalle de Producto (Quick View)": image showcase left; on the right the category
 * strip + close, title, price with the unit it refers to plus the canonical-rate badge, short + long
 * description, "Beneficios Clave", the option selector and the quantity stepper + CTA, with the trust
 * strip underneath.
 *
 * Deliberately absent (user decisions): origen, rating, and the "Empaque Eco" block (packaging
 * belongs to the cart, ticket 14).
 *
 * ORDERING — THE OWNER'S DECISION (ticket 29, 2026-11-17, REVISED after seeing the first build).
 * The free exact-amount input is gone and so is the "one row per option, each with its own
 * multiplier" list: the owner rejected that as bad UI/UX ("I don't want to have a list per option,
 * better a option selector and then a quantity selector"). So the control is now Stitch's own shape:
 * pick ONE option from the selector, set ONE quantity, add ONCE — one choice, one quantity, one cart
 * line. The rules behind it do not change:
 *  - the options offered are the product's DEFINED options, in CMS order, and nothing else;
 *  - a `money` ($) option is offered only on a WEIGHT-PRICED product ("they can buy more units, but
 *    can't buy a dollar of a unit");
 *  - a `unit` option (Porción, Funda, Unidad) takes a quantity and nothing else;
 *  - there is no free amount input anywhere.
 * MIN_GRAMS is not a customer-facing rule here — an arbitrary weight below the 50 g floor is no
 * longer expressible (it stays in lib/payload.ts: the pricing floor maths uses it).
 *
 * PRESENTATION, NOT RULES — the owner's third look at this modal (2026-11-29), after the screenshots
 * with the offending element circled. Three things only, nothing about the ordering rules above:
 *  - the quantity is no longer a number INPUT. It is a plain display between the two stepper buttons
 *    (`− 2 +`): no field, no box, no background, no native spinner affordances around the number;
 *  - an option pill's price no longer carries "c/u" (the price is already per unit);
 *  - when that price would merely repeat the option's own label — the `$1.00` money option — it is
 *    shown once, under the label, not twice;
 *  - a `unit` option's pill shows ONLY its price: its label ("Porción", "Funda", "Unidad") is a
 *    container word and the price is already per option, so the label is not rendered. Weight pills
 *    keep their label (there it IS the quantity) and the money pill keeps its (it IS the price).
 *
 * LABELS — the owner's second correction: grams read as grams. A weight option uses its CMS label
 * when it has one ("1 lb"), otherwise the grams exactly as the data holds them ("500 g", "1 kg") via
 * `formatGrams` — NEVER converted into the product's pricing unit. `formatInUnit` is deliberately not
 * used here: it converts into the pricing unit, which renders a 500 g option as "1.10 lb", and most
 * weight options in the catalog carry no CMS label. `formatInUnit` is untouched — the canonical price
 * text elsewhere still uses it.
 */
export function WeightModal({
  product,
  open,
  onOpenChange,
  trigger,
}: {
  product: Product
  open: boolean
  onOpenChange: (v: boolean) => void
  /** Optional: in the catalog the dialog is driven by the URL (see QuickViewProvider), not a trigger. */
  trigger?: React.ReactNode
}) {
  const [fav, toggleFav] = useFavorite(product.id)
  const weightPriced = hasWeightPricing(product)
  const canonical = canonicalRateLabel(product)
  const gallery = productImageUrls(product)
  const img = gallery[0] ?? productImageUrl(product)

  /**
   * The options the customer can pick from: the product's OWN options, in CMS order, and nothing else.
   *  - `weight` options need their grams (that is what prices them);
   *  - `money` ($) options exist only for a weight-priced product;
   *  - `unit` options always pass.
   */
  const options = productOptions(product).filter((o) => {
    if (o.kind === "weight") return !!o.weightGrams
    if (o.kind === "money") return weightPriced && o.amount != null
    return true
  })

  /** The default selection: the FIRST defined option (the canonical unit), as the card does. */
  const defaultKey = options[0] ? optionKey(options[0]) : null
  const [selectedKey, setSelectedKey] = useState<string | null>(defaultKey)
  const [qty, setQty] = useState(1)
  const [photo, setPhoto] = useState(0)
  const [descOpen, setDescOpen] = useState(false)

  // A stale key (or none) falls back to the first option, so the control is never without a selection.
  const selected = options.find((o) => optionKey(o) === selectedKey) ?? options[0] ?? null

  /** The server accepts qty 1..999 — the stepper can never produce anything it would reject. */
  const clampQty = (v: number) => Math.min(999, Math.max(1, Math.round(Number.isFinite(v) ? v : 1)))

  /**
   * The option's display label: its CMS label when it has one, otherwise the grams AS THE DATA HOLDS
   * THEM — 500 -> "500 g", 1000 -> "1 kg" — never converted to the product's pricing unit (owner's
   * correction, ticket 29 revision). `optionLabel` already prefers the CMS label; the weight fallback
   * is spelled out here so the "no pounds" rule is visible at the point it is applied.
   */
  const optionText = (o: PurchaseOption) =>
    o.label?.trim() || (o.kind === "weight" && o.weightGrams ? formatGrams(o.weightGrams) : optionLabel(o))

  const selectedLabel = selected ? optionText(selected) : ""
  const selectedUnitPrice = selected ? optionPrice(product, selected) : null
  const total = (selectedUnitPrice ?? 0) * qty

  const benefits = (product.benefits ?? []).map((b) => b?.text?.trim()).filter(Boolean) as string[]
  const short = product.shortDescription?.trim() ?? ""
  const desc = product.description ?? ""
  const descLong = desc.length > 220
  // The drafted line usually OPENS the long description — showing both reads as duplicated text.
  const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase()
  const shortDuplicatesDesc =
    short.length > 0 && norm(desc).startsWith(norm(short).slice(0, 40))

  /** Closing the Quick View resets it, so reopening starts from the default option again. */
  function handleOpenChange(next: boolean) {
    if (!next) {
      setSelectedKey(defaultKey)
      setQty(1)
      setDescOpen(false)
      setPhoto(0)
    }
    onOpenChange(next)
  }

  /** One selectable option: its label, its price, and whether it is the current choice. */
  function renderOption(o: PurchaseOption) {
    const isSel = selected != null && optionKey(o) === optionKey(selected)
    const unit = optionPrice(product, o)
    const label = optionText(o)
    // OWNER'S CHANGE (2026-11-29): the price stood there as "$6.60 c/u". The price is already the
    // price PER UNIT, so the "c/u" suffix is redundant and is gone. And when the price can only
    // repeat the option's own label — the money option's label IS "$1.00" — it is shown ONCE
    // (the label), never a second "$1.00" underneath it.
    const price = unit != null ? fmtPrice(unit) : null
    const priceRepeatsLabel = price != null && price === label.trim()
    // OWNER'S CHANGE (2026-11-29, the SAME pill, second round): a `unit` option shows ONLY its
    // price. Its label is a CONTAINER word — "Porción", "Funda", "Unidad" — and the price is
    // already per option, so "unidad $7.50" says nothing "$7.50" does not, and the owner asked for
    // the price alone. Scoped to `unit` on purpose: a WEIGHT label IS the quantity ("1 lb",
    // "500 g", "1 kg") and the MONEY label IS its price ("$1.00"), so both stay labelled. The
    // label is not gone from the element — only from the rendered text — so `data-label` and the
    // accessible name keep telling the CMS's own word for the option.
    const unitPill = o.kind === "unit"
    return (
      <button
        key={optionKey(o)}
        type="button"
        role="radio"
        aria-checked={isSel}
        data-testid="modal-option"
        data-kind={o.kind}
        data-label={label}
        onClick={() => setSelectedKey(optionKey(o))}
        className={`py-2 px-2 rounded-xl border text-center transition-all active:scale-95 ${
          isSel
            ? "bg-[#fcbf00] border-[#e5ac00] text-[#3a2e21] font-bold shadow-xs"
            : "bg-surface-container-low text-secondary border-[#ead7c3] font-semibold hover:bg-surface-container hover:text-on-surface"
        }`}
      >
        {unitPill ? (
          // The price IS the pill: no label line above it, so nothing is left where a label would
          // be. It takes the label line's own typography and inherits the button's colour, so the
          // selected (yellow) and unselected styling read exactly as before.
          <span className="block text-xs leading-tight truncate">{price ?? "—"}</span>
        ) : (
          <>
            <span className="block text-xs leading-tight truncate">{label}</span>
            {price == null ? (
              <span className={`block text-[10px] leading-tight ${isSel ? "text-[#3a2e21]/75" : "text-muted-foreground"}`}>
                —
              </span>
            ) : !priceRepeatsLabel ? (
              <span className={`block text-[10px] leading-tight ${isSel ? "text-[#3a2e21]/75" : "text-muted-foreground"}`}>
                {price}
              </span>
            ) : null}
          </>
        )}
      </button>
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent
        data-testid="product-modal"
        showCloseButton={false}
        className="sm:max-w-3xl w-[calc(100vw-1.5rem)] max-h-[95vh] overflow-y-auto rounded-3xl border border-outline-variant p-0 gap-0"
      >
        <div className="flex flex-col md:flex-row">
          {/* Left: image showcase */}
          <div className="md:w-1/2 relative bg-surface-container-low flex flex-col items-center justify-center p-5 sm:p-6 min-h-[240px] md:min-h-[520px]">
            <span className="absolute top-4 left-4 z-10 bg-surface-container-lowest/95 backdrop-blur text-[11px] font-bold text-deep-amber px-3 py-1 rounded-full shadow-xs uppercase tracking-wider">
              {product.category?.name ?? ""}
            </span>
            <button
              type="button"
              aria-label={`Añadir ${product.name} a favoritos`}
              aria-pressed={fav}
              onClick={toggleFav}
              className={`fav-toggle absolute bottom-4 left-4 z-10 w-9 h-9 rounded-full bg-surface-container-lowest/90 backdrop-blur flex items-center justify-center shadow-xs active:scale-90 transition-all ${
                fav ? "text-destructive" : "text-secondary hover:text-destructive"
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">{fav ? "favorite" : "favorite_border"}</span>
            </button>
            <div className="relative w-full max-w-[340px]">
              <div className="relative w-full aspect-square rounded-2xl overflow-hidden shadow-sm bg-white p-2 flex items-center justify-center">
                {gallery.length ? (
                  <Image
                    src={gallery[photo] ?? gallery[0]}
                    alt={product.name}
                    width={680}
                    height={680}
                    data-testid="modal-image"
                    className="w-full h-full object-cover object-bottom rounded-xl"
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">Sin foto</span>
                )}
              </div>

              {/* All product photos as a carousel (arrows + dots) when there is more than one. */}
              {gallery.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Foto anterior"
                    onClick={() => setPhoto((i) => (i - 1 + gallery.length) % gallery.length)}
                    className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-surface-container-lowest/90 backdrop-blur shadow-xs flex items-center justify-center text-on-surface hover:bg-surface-container active:scale-90 transition-all"
                  >
                    <span className="material-symbols-outlined text-[18px]">chevron_left</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Foto siguiente"
                    onClick={() => setPhoto((i) => (i + 1) % gallery.length)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-surface-container-lowest/90 backdrop-blur shadow-xs flex items-center justify-center text-on-surface hover:bg-surface-container active:scale-90 transition-all"
                  >
                    <span className="material-symbols-outlined text-[18px]">chevron_right</span>
                  </button>
                  <div
                    data-testid="modal-gallery-dots"
                    className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-surface-container-lowest/85 backdrop-blur px-2 py-1 rounded-full"
                  >
                    {gallery.map((url, i) => (
                      <button
                        key={url}
                        type="button"
                        aria-label={`Foto ${i + 1}`}
                        aria-current={i === photo}
                        onClick={() => setPhoto(i)}
                        className={`h-1.5 rounded-full transition-all ${i === photo ? "w-4 bg-deep-amber" : "w-1.5 bg-outline-variant"}`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right: details, ONE option selector, quantity stepper + add to cart */}
          <div className="md:w-1/2 p-6 sm:p-8 flex flex-col justify-between bg-surface-container-lowest">
            <div>
              <div className="flex items-center justify-between gap-4 mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-secondary flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-primary" />
                  {product.category?.name ?? ""}
                </span>
                <DialogClose asChild>
                  <button
                    type="button"
                    aria-label="Cerrar"
                    className="shrink-0 w-9 h-9 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface flex items-center justify-center active:scale-90 transition-all"
                  >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                  </button>
                </DialogClose>
              </div>

              <DialogTitle className="font-headline text-2xl sm:text-3xl text-on-surface font-bold leading-tight mb-2">
                {product.name}
              </DialogTitle>

              {/* Radix warns (and screen readers suffer) when a dialog has no description: the dialog is
                  announced with a name but no context. Visually hidden, matching the privacy modal, because
                  the design has no room for a paragraph — but it still has to exist for assistive tech. */}
              <DialogDescription className="sr-only">
                {`Detalle de ${product.name}: fotos, precio y opciones de cantidad para añadirlo al carrito.`}
              </DialogDescription>

              {/* CANONICAL price — the fixed rate everything derives from, never changes */}
              <div className="flex items-baseline gap-2 mb-1 flex-wrap">
                <span
                  data-testid="modal-canonical-price"
                  className="font-headline text-2xl sm:text-3xl font-bold text-foreground"
                >
                  {canonical ? canonical.split(" / ")[0] : "—"}
                </span>
                {canonical && (
                  <span className="text-xs font-semibold text-muted-foreground">/ {canonical.split(" / ")[1]}</span>
                )}
              </div>

              {/* CURRENT price for the chosen option × quantity (what the customer is actually buying) */}
              <div className="flex items-baseline gap-1.5 mb-3 flex-wrap">
                <span data-testid="modal-selection-label" className="text-xs font-semibold text-secondary">
                  {selectedLabel}
                  {selected && qty > 1 ? ` × ${qty}` : ""}
                </span>
                <span className="text-xs text-secondary">·</span>
                <span data-testid="modal-price" className="font-headline text-lg font-bold text-deep-amber">
                  {selected ? fmtPrice(total) : "—"}
                </span>
              </div>

              {short && !shortDuplicatesDesc && (
                <p className="text-xs sm:text-sm text-secondary leading-relaxed mb-3">{short}</p>
              )}

              {desc && (
                <div className="mb-4">
                  <div
                    className={`text-xs sm:text-sm text-secondary leading-relaxed [&_p]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-4 [&_li]:mb-0.5 ${
                      descLong && !descOpen ? "line-clamp-3" : ""
                    } ${descOpen ? "max-h-[240px] overflow-y-auto pr-1" : ""}`}
                  >
                    <Markdown>{desc}</Markdown>
                  </div>
                  {descLong && (
                    <button
                      type="button"
                      onClick={() => setDescOpen((v) => !v)}
                      className="mt-1 text-xs font-bold text-deep-amber hover:underline"
                    >
                      {descOpen ? "Ver menos" : "Leer más"}
                    </button>
                  )}
                </div>
              )}

              {benefits.length > 0 && (
                <div className="bg-surface-container-low/80 border border-[#ead7c3] rounded-2xl p-3 mb-4">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-on-surface mb-2">
                    <span className="material-symbols-outlined text-[16px] text-deep-amber">verified</span>
                    Beneficios Clave
                  </div>
                  <ul className="flex flex-col gap-1.5 text-[11px] text-secondary font-medium">
                    {benefits.map((b, i) => (
                      <li key={b} className="flex items-center gap-2">
                        <span className="text-xs shrink-0">{["⚡", "❤️", "🛡️"][i] ?? "•"}</span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* THE option selector — Stitch's "Selecciona el peso" pill block, one pill per DEFINED
                  option, exactly one selected at a time. `#modal-gram-selector` (the historical name)
                  is only on a weight-priced product, which is also the only case with weight options. */}
              <div className="mb-5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-secondary">
                    Selecciona tu opción:
                  </span>
                  <span className="text-[11px] font-semibold text-deep-amber">Precio por opción</span>
                </div>
                <div
                  id={weightPriced ? "modal-gram-selector" : undefined}
                  data-testid="modal-option-selector"
                  role="radiogroup"
                  aria-label={`Opciones de ${product.name}`}
                  className={`grid gap-1.5 ${options.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}
                >
                  {options.map((o) => renderOption(o))}
                </div>
              </div>
            </div>

            <div className="sticky bottom-0 bg-surface-container-lowest pt-3 pb-1 -mx-6 sm:-mx-8 px-6 sm:px-8 border-t border-[#f3dfcb]/60">
              {/* ONE quantity for the ONE selected option, then add — one cart line. The stepper is
                  Stitch's own (`modal-qty-minus` / `modal-qty-value` / `modal-qty-plus`) sitting beside
                  the CTA. `#unit-qty` is kept for a unit-priced product's quantity, as before.
                  OWNER'S CHANGE (2026-11-29): the middle element used to be an `<input type="number">`,
                  which the browser drew as a field with spinner arrows — the box he circled. It is now
                  a plain display of the number between the two buttons: `− 2 +`, nothing around it. It
                  stays a `spinbutton` for assistive tech (name + aria-valuenow/min/max) and keeps the
                  arrow-key behaviour the input had, so it is still operable and announced without the box. */}
              <div className="flex items-center gap-3 mb-4 mt-1">
                <div className="flex items-center border border-[#d3c5ab] rounded-2xl bg-surface p-1 shadow-2xs shrink-0">
                  <button
                    type="button"
                    aria-label={`Quitar una unidad de ${selectedLabel}`}
                    disabled={qty <= 1}
                    onClick={() => setQty((q) => clampQty(q - 1))}
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-on-surface hover:bg-surface-container active:scale-90 transition-all disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <span className="material-symbols-outlined text-[18px]">remove</span>
                  </button>
                  <span
                    id={weightPriced ? "modal-qty" : "unit-qty"}
                    data-testid="modal-qty-value"
                    role="spinbutton"
                    tabIndex={0}
                    aria-label={`Cantidad de ${selectedLabel}`}
                    aria-valuenow={qty}
                    aria-valuemin={1}
                    aria-valuemax={999}
                    aria-valuetext={`${qty}`}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowUp") {
                        e.preventDefault()
                        setQty((q) => clampQty(q + 1))
                      } else if (e.key === "ArrowDown") {
                        e.preventDefault()
                        setQty((q) => clampQty(q - 1))
                      } else if (e.key === "Home") {
                        e.preventDefault()
                        setQty(1)
                      } else if (e.key === "End") {
                        e.preventDefault()
                        setQty(999)
                      }
                    }}
                    className="w-9 h-8 flex items-center justify-center text-center text-xs font-bold text-on-surface tabular-nums rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-deep-amber"
                  >
                    {qty}
                  </span>
                  <button
                    type="button"
                    aria-label={`Añadir una unidad de ${selectedLabel}`}
                    onClick={() => setQty((q) => clampQty(q + 1))}
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-on-surface hover:bg-surface-container active:scale-90 transition-all"
                  >
                    <span className="material-symbols-outlined text-[18px]">add</span>
                  </button>
                </div>
                <button
                  type="button"
                  data-testid="modal-add-to-cart"
                  disabled={!selected}
                  onClick={() => {
                    // Exactly ONE line: the selected option at the selected quantity.
                    if (!selected) return
                    addToCart({
                      productId: product.id,
                      slug: product.slug,
                      name: product.name,
                      image: img,
                      kind: selected.kind,
                      grams: selected.kind === "weight" ? (selected.weightGrams ?? null) : null,
                      amount: selected.kind === "money" ? (selected.amount ?? null) : null,
                      label: optionText(selected),
                      unitPrice: optionPrice(product, selected) ?? 0,
                      qty,
                    })
                    handleOpenChange(false)
                  }}
                  className="flex-1 py-3 px-5 rounded-2xl bg-foreground hover:bg-[#3a2e21] text-white text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-md disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span className="material-symbols-outlined text-[20px]">shopping_bag</span>
                  Agregar a mi canasta
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#ead7c3]/60 text-center text-[10px] text-secondary font-medium">
                <span className="flex items-center justify-center gap-1">
                  <span className="material-symbols-outlined text-[14px] text-deep-amber">local_shipping</span>
                  Envíos 24h
                </span>
                <span className="flex items-center justify-center gap-1">
                  <span className="material-symbols-outlined text-[14px] text-deep-amber">eco</span>
                  Cero Plástico
                </span>
                <span className="flex items-center justify-center gap-1">
                  <span className="material-symbols-outlined text-[14px] text-deep-amber">handshake</span>
                  Trato Justo
                </span>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Identity of a defined option — the same key `productOptions` dedupes on. */
function optionKey(o: PurchaseOption): string {
  return `${o.kind}:${o.weightGrams ?? ""}:${o.amount ?? ""}:${o.label ?? ""}`
}
