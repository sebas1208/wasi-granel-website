"use client"

import { useMemo, useState } from "react"
import Image from "next/image"
import Markdown from "react-markdown"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { useFavorite } from "@/lib/favorites"
import { addToCart } from "@/lib/cart"
import {
  canonicalRateLabel,
  fmtPrice,
  formatInUnit,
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
 * description, "Beneficios Clave", the weight pills, an EXACT amount row (weight or money) and the
 * quantity stepper + CTA, with the trust strip underneath.
 *
 * Deliberately absent (user decisions): origen, rating, and the "Empaque Eco" block (packaging
 * belongs to the cart, ticket 14).
 *
 * ORDERING — THE OWNER'S DECISION (ticket 29, 2026-11-17). The free exact-amount input is gone. A
 * customer orders the product's DEFINED options, and every option row carries a MULTIPLIER, so the
 * amounts the old input used to express are still reachable as multiples of a real option:
 * 2 lb is the 1 lb option × 2, 3 kg is the 1 kg option × 3, $5 is the $1 option × 5. "They can buy
 * more units, but can't buy a dollar of a unit": a `money` ($) option is offered only on a
 * WEIGHT-PRICED product, while a `unit` option (Porción, Funda, Unidad) takes a quantity and nothing
 * else. MIN_GRAMS therefore stops being a customer-facing rule — an arbitrary weight below the 50 g
 * floor is no longer expressible (it stays in lib/payload.ts: the pricing floor maths uses it).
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
   * The rows the customer can order: the product's OWN options, in CMS order, and nothing else.
   *  - `weight` rows need their grams (that is what prices them);
   *  - `money` ($) rows exist only for a weight-priced product;
   *  - `unit` rows always pass.
   */
  const options = useMemo(
    () =>
      productOptions(product).filter((o) => {
        if (o.kind === "weight") return !!o.weightGrams
        if (o.kind === "money") return weightPriced && o.amount != null
        return true
      }),
    [product, weightPriced],
  )

  const [qtyByKey, setQtyByKey] = useState<Record<string, number>>(() =>
    options[0] ? { [optionKey(options[0])]: 1 } : {},
  )
  const [photo, setPhoto] = useState(0)
  const [descOpen, setDescOpen] = useState(false)

  const initialQty = useMemo(
    () => (options[0] ? { [optionKey(options[0])]: 1 } : {}),
    [options],
  )

  const setQty = (key: string, value: number) =>
    setQtyByKey((prev) => ({ ...prev, [key]: Math.max(0, Number.isFinite(value) ? value : 0) }))

  /** Weight options carry no display label in the CMS — derive it from the grams (owner, ticket 29). */
  const rowLabel = (o: PurchaseOption) =>
    o.kind === "weight" && !o.label?.trim() && o.weightGrams
      ? formatInUnit(o.weightGrams, product.priceUnit)
      : optionLabel(o)

  const firstUnitIdx = options.findIndex((o) => o.kind === "unit")

  const multiplier = (o: PurchaseOption) => qtyByKey[optionKey(o)] ?? 0
  const active = options.filter((o) => multiplier(o) > 0)
  const total = active.reduce((sum, o) => sum + (optionPrice(product, o) ?? 0) * multiplier(o), 0)

  /** Label for the CURRENT selection line ("1 lb", "3 opciones") — mirrors the old single-option line. */
  const selectionLabel =
    active.length === 1 ? rowLabel(active[0]) : active.length > 1 ? `${active.length} opciones` : "Elige una opción"
  const selectionQty = active.length === 1 && multiplier(active[0]) > 1 ? ` × ${multiplier(active[0])}` : ""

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
      setQtyByKey({ ...initialQty })
      setDescOpen(false)
      setPhoto(0)
    }
    onOpenChange(next)
  }

  /** One defined option: its (derived) label, its unit price, and its multiplier. */
  function renderRow(o: PurchaseOption, i: number) {
    const key = optionKey(o)
    const q = multiplier(o)
    const unit = optionPrice(product, o)
    const label = rowLabel(o)
    // `#unit-qty` is kept for the plain single-unit case (a unit-priced product's own control).
    const inputId = o.kind === "unit" ? (i === firstUnitIdx ? "unit-qty" : `unit-qty-${i}`) : `option-qty-${i}`
    return (
      <div
        key={key}
        data-testid="modal-option-row"
        data-kind={o.kind}
        data-multiplier={q}
        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 transition-all ${
          q > 0 ? "border-[#e5ac00] bg-surface-container-low" : "border-[#ead7c3] bg-surface-container-lowest"
        }`}
      >
        <div className="min-w-0">
          <span className="block text-xs font-bold text-on-surface truncate">{label}</span>
          <span className="block text-[11px] font-semibold text-muted-foreground">
            {unit != null ? `${fmtPrice(unit)} c/u` : "—"}
          </span>
        </div>
        <div className="flex items-center border border-[#d3c5ab] rounded-xl bg-surface p-0.5 shrink-0">
          <button
            type="button"
            aria-label={`Quitar una unidad de ${label}`}
            onClick={() => setQty(key, q - 1)}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-on-surface hover:bg-surface-container active:scale-90 transition-all"
          >
            <span className="material-symbols-outlined text-[16px]">remove</span>
          </button>
          <input
            id={inputId}
            type="number"
            min={0}
            inputMode="numeric"
            value={q}
            aria-label={`Cantidad de ${label}`}
            onChange={(e) => setQty(key, parseInt(e.target.value, 10) || 0)}
            className="w-12 h-7 bg-transparent text-center text-xs font-bold text-on-surface outline-none"
          />
          <button
            type="button"
            aria-label={`Añadir una unidad de ${label}`}
            onClick={() => setQty(key, q + 1)}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-on-surface hover:bg-surface-container active:scale-90 transition-all"
          >
            <span className="material-symbols-outlined text-[16px]">add</span>
          </button>
        </div>
      </div>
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

          {/* Right: details, option rows with multipliers, add to cart */}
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

              {/* CURRENT price for the chosen options (what the customer is actually buying) */}
              <div className="flex items-baseline gap-1.5 mb-3 flex-wrap">
                <span data-testid="modal-selection-label" className="text-xs font-semibold text-secondary">
                  {selectionLabel}
                  {selectionQty}
                </span>
                <span className="text-xs text-secondary">·</span>
                <span data-testid="modal-price" className="font-headline text-lg font-bold text-deep-amber">
                  {active.length ? fmtPrice(total) : "—"}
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

              {weightPriced ? (
                <div className="mb-5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-secondary">Selecciona tus opciones:</span>
                    <span className="text-[11px] font-semibold text-deep-amber">Precio por opción</span>
                  </div>
                  {/* The Stitch "Selecciona el peso" block, now listing every defined option (weights
                      plus the $ option) with its multiplier. The testid is kept for the layout gate. */}
                  <div
                    id="modal-gram-selector"
                    data-testid="modal-gram-selector"
                    role="group"
                    aria-label="Opciones del producto"
                    className="flex flex-col gap-1.5"
                  >
                    {options.map((o, i) => renderRow(o, i))}
                  </div>
                  <p className="mt-2 text-[11px] font-medium text-muted-foreground">
                    Multiplica cada opción: 2 × 1 lb = 2 lb, 5 × $1 = $5.
                  </p>
                </div>
              ) : (
                <div className="mb-5">
                  <label
                    htmlFor={firstUnitIdx >= 0 ? "unit-qty" : undefined}
                    className="text-xs font-bold uppercase tracking-wider text-secondary block mb-2"
                  >
                    ¿Cuántas unidades?
                  </label>
                  <div
                    data-testid="modal-unit-options"
                    role="group"
                    aria-label="Opciones del producto"
                    className="flex flex-col gap-1.5"
                  >
                    {options.map((o, i) => renderRow(o, i))}
                  </div>
                </div>
              )}
            </div>

            <div className="sticky bottom-0 bg-surface-container-lowest pt-3 pb-1 -mx-6 sm:-mx-8 px-6 sm:px-8 border-t border-[#f3dfcb]/60">
              <div className="mb-4 mt-1">
                <button
                  type="button"
                  data-testid="modal-add-to-cart"
                  disabled={active.length === 0}
                  onClick={() => {
                    // Adds EVERY option row with a multiplier (each one is its own cart line).
                    for (const o of active) {
                      addToCart({
                        productId: product.id,
                        slug: product.slug,
                        name: product.name,
                        image: img,
                        kind: o.kind,
                        grams: o.kind === "weight" ? (o.weightGrams ?? null) : null,
                        amount: o.kind === "money" ? (o.amount ?? null) : null,
                        label: rowLabel(o),
                        unitPrice: optionPrice(product, o) ?? 0,
                        qty: multiplier(o),
                      })
                    }
                    handleOpenChange(false)
                  }}
                  className="w-full py-3 px-5 rounded-2xl bg-foreground hover:bg-[#3a2e21] text-white text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-md disabled:opacity-40 disabled:cursor-not-allowed"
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
