"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, ShieldCheck, Truck } from "lucide-react";
import { Product } from "@/data/products";
import { SITE } from "@/config/site";
import { SHOE_UK_TO_CM } from "@/lib/collectionFilter";
import { TransitionLink } from "@/components/TransitionLink";

export interface LiveProductMeta {
  description?: string | null;
  compareAtPricePaise?: number | null;
  hsnCode?: string | null;
  gstRateBps?: number | null;
  images?: string[];
  variants?: Array<{
    id: string;
    sku: string;
    title: string;
    colourName: string;
    colourHex: string;
    sizeLabel: string;
    pricePaise: number;
    availableOnline: number;
    lowStockThreshold?: number;
    inStock: boolean;
    /** Strictly populated only in dev-only draft preview mode; never on public storefront. */
    previewPhysicalStock?: number;
  }>;
}

function resolveVariantTensionText(
  product: Product,
  selectedSize: string
): string | null {
  const limits = product.specs.variantTensionLimits;
  if (limits) {
    if (selectedSize && limits[selectedSize]) {
      const b = limits[selectedSize];
      return `${b.minLbs}–${b.maxLbs} lbs`;
    }
    const weightCode = selectedSize.match(/\b([2-6]U)\b/i)?.[1]?.toUpperCase();
    if (weightCode && limits[weightCode]) {
      const b = limits[weightCode];
      return `${b.minLbs}–${b.maxLbs} lbs (${weightCode})`;
    }
  }
  if (
    typeof product.specs.minTensionLbs === "number" &&
    typeof product.specs.maxTensionLbs === "number"
  ) {
    return `${product.specs.minTensionLbs}–${product.specs.maxTensionLbs} lbs`;
  }
  if (product.specs.recommendedTension) {
    return product.specs.recommendedTension;
  }
  if (product.specs.maxTensionLbs) {
    return `Up to ${product.specs.maxTensionLbs} lbs`;
  }
  return null;
}

export function normalizeTechnicalTerm(raw: string): string {
  const key = raw.trim().toLowerCase();
  if (key === "head heavy") return "Head-heavy";
  if (key === "head light") return "Head-light";
  if (key === "even balance") return "Even balance";
  if (key === "extra stiff") return "Extra stiff";
  return raw;
}

interface ProductDetailsTabsProps {
  product: Product;
  liveMeta?: LiveProductMeta | null;
  selectedColour: string;
  selectedSize: string;
  selectedSku?: string | null;
  description: string;
}

type DetailTabKey = "specifications" | "description" | "features";

export function ProductDetailsTabs({
  product,
  selectedColour,
  selectedSize,
  description,
}: ProductDetailsTabsProps) {
  const [activeTab, setActiveTab] = useState<DetailTabKey>("specifications");
  const [openPolicyRow, setOpenPolicyRow] = useState<
    "shipping" | "returns" | null
  >("shipping");

  const specRows = useMemo(() => {
    const rows: Array<{ label: string; value: string }> = [
      { label: "Brand", value: product.brand },
      { label: "Series", value: product.series },
      { label: "Model", value: product.name },
    ];

    if (product.category === "racquets") {
      if (product.specs.weight) {
        const pickedWeight = selectedSize.match(/\b([2-6]U)\b/i)?.[1]?.toUpperCase();
        const defaultWeight = product.specs.weight.match(/\b([2-6]U)\b/i)?.[1]?.toUpperCase();
        rows.push({
          label: "Weight",
          value:
            pickedWeight && defaultWeight && pickedWeight !== defaultWeight
              ? pickedWeight
              : product.specs.weight,
        });
      }
      if (product.specs.balance) {
        rows.push({
          label: "Balance",
          value: normalizeTechnicalTerm(product.specs.balance),
        });
      }
      if (product.specs.flex) {
        rows.push({
          label: "Shaft flexibility",
          value: normalizeTechnicalTerm(product.specs.flex),
        });
      }
      if (selectedSize && selectedSize !== "Standard") {
        rows.push({ label: "Selected weight & grip", value: selectedSize });
      }
      if (product.specs.playStyle) {
        rows.push({ label: "Playing style", value: product.specs.playStyle });
      }
      if (product.specs.level) {
        rows.push({ label: "Playing level", value: product.specs.level });
      }
      const tensionText = resolveVariantTensionText(product, selectedSize);
      if (tensionText) {
        rows.push({
          label: "Supported string tension",
          value: tensionText,
        });
      }
      if (product.specs.factoryStringing) {
        rows.push({
          label: "Factory setup",
          value:
            product.specs.factoryStringing === "unstrung"
              ? "Supplied unstrung"
              : "Factory pre-strung",
        });
      }
    } else if (product.category === "shoes") {
      if (product.specs.weight) {
        rows.push({ label: "Weight", value: product.specs.weight });
      }
      if (product.specs.balance) {
        rows.push({ label: "Court profile", value: product.specs.balance });
      }
      if (product.specs.flex) {
        rows.push({ label: "Cushioning & midsole", value: product.specs.flex });
      }
      if (selectedSize && selectedSize !== "Standard") {
        const cm = SHOE_UK_TO_CM[selectedSize];
        rows.push({
          label: "Selected size",
          value: cm ? `${selectedSize} (${cm})` : selectedSize,
        });
      }
      if (product.specs.level) {
        rows.push({ label: "Playing level", value: product.specs.level });
      }
    } else if (product.category === "bags") {
      if (selectedSize && selectedSize !== "Standard") {
        rows.push({ label: "Capacity", value: selectedSize });
      }
      if (product.specs.balance) {
        rows.push({ label: "Compartments & build", value: product.specs.balance });
      }
      if (product.specs.flex) {
        rows.push({ label: "Structure", value: product.specs.flex });
      }
      if (product.specs.weight) {
        rows.push({ label: "Bag weight", value: product.specs.weight });
      }
      if (product.specs.level) {
        rows.push({ label: "Playing level", value: product.specs.level });
      }
    } else if (product.category === "apparel") {
      if (product.specs.weight) {
        rows.push({ label: "Fabric weight", value: product.specs.weight });
      }
      if (product.specs.balance) {
        rows.push({ label: "Performance finish", value: product.specs.balance });
      }
      if (product.specs.flex) {
        rows.push({ label: "Fit & construction", value: product.specs.flex });
      }
      if (selectedSize && selectedSize !== "Standard") {
        rows.push({ label: "Selected size", value: selectedSize });
      }
      if (product.specs.level) {
        rows.push({ label: "Playing level", value: product.specs.level });
      }
      rows.push({
        label: "Care",
        value: "Machine wash cold gently; air dry away from direct heat",
      });
    } else if (
      product.category === "accessories" &&
      product.specs.accessoryGroup === "Shuttles"
    ) {
      const material = selectedColour.includes("/")
        ? selectedColour.split("/")[0].trim()
        : product.specs.flex;
      if (material) rows.push({ label: "Feather / cork", value: material });
      if (selectedSize && selectedSize !== "Standard") {
        rows.push({ label: "Speed", value: selectedSize });
      }
      if (product.specs.balance) {
        rows.push({ label: "Grade", value: product.specs.balance });
      }
      if (product.specs.weight) {
        rows.push({ label: "Pack quantity", value: product.specs.weight });
      }
      if (product.specs.flex && product.specs.flex !== material) {
        rows.push({ label: "Base", value: product.specs.flex });
      }
    } else {
      if (product.specs.accessoryGroup) {
        rows.push({
          label: "Product type",
          value: product.specs.accessoryGroup,
        });
      }
      if (product.specs.weight) {
        rows.push({ label: "Specification", value: product.specs.weight });
      }
      if (product.specs.balance) {
        rows.push({ label: "Profile", value: product.specs.balance });
      }
      if (product.specs.flex) {
        rows.push({ label: "Material & build", value: product.specs.flex });
      }
      if (selectedSize && selectedSize !== "Standard") {
        rows.push({ label: "Option", value: selectedSize });
      }
    }

    if (selectedColour && selectedColour !== "Standard") {
      rows.push({ label: "Colour", value: selectedColour });
    }

    return rows;
  }, [product, selectedColour, selectedSize]);

  const tabOrder: DetailTabKey[] = ["specifications", "description", "features"];
  const tabLabels: Record<DetailTabKey, string> = {
    specifications: "Specifications",
    description: "Description",
    features: "Key features",
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setActiveTab(tabOrder[(idx + 1) % tabOrder.length]);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveTab(tabOrder[(idx - 1 + tabOrder.length) % tabOrder.length]);
    }
  };

  return (
    <>
      {/* ─── SECTION 3: PRODUCT DETAILS (TABS: SPECIFICATIONS [DEFAULT], DESCRIPTION, KEY FEATURES) ─── */}
      <section
        id="product-details"
        aria-labelledby="product-details-heading"
        className="pt-8 border-t border-[#111C28]/10 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2
            id="product-details-heading"
            className="text-[22px] sm:text-[26px] font-bold tracking-[-0.02em] text-[#111C28]"
            style={{
              fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
            }}
          >
            Product details
          </h2>

          <div
            role="tablist"
            aria-label="Product details tabs"
            className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-full bg-[#F2F4F7] border border-[#111C28]/8 self-start sm:self-auto"
          >
            {tabOrder.map((key, idx) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  id={`tab-${key}`}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  aria-controls={`panel-${key}`}
                  tabIndex={active ? 0 : -1}
                  onClick={() => setActiveTab(key)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`h-9 px-4 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? "bg-[#162332] text-white"
                      : "text-[#475569] hover:text-[#111C28]"
                  }`}
                >
                  {tabLabels[key]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-[#111C28]/10 bg-[#F7F8FA] p-5 sm:p-7">
          {activeTab === "specifications" && (
            <div
              id="panel-specifications"
              role="tabpanel"
              aria-labelledby="tab-specifications"
            >
              <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-0">
                {specRows.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-baseline justify-between gap-4 py-3 border-b border-[#111C28]/[0.08]"
                  >
                    <dt className="text-[13px] font-medium text-[#475569] shrink-0">
                      {row.label}
                    </dt>
                    <dd className="text-[13px] font-semibold text-[#111C28] text-right">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {activeTab === "description" && (
            <div
              id="panel-description"
              role="tabpanel"
              aria-labelledby="tab-description"
              className="max-w-3xl space-y-3 text-[14px] sm:text-[14.5px] text-[#111C28]/85 leading-[1.65]"
            >
              <p>{description}</p>
            </div>
          )}

          {activeTab === "features" && (
            <div
              id="panel-features"
              role="tabpanel"
              aria-labelledby="tab-features"
            >
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13.5px] text-[#111C28]/85">
                {product.badges.map((badge) => (
                  <li
                    key={badge}
                    className="flex items-start gap-2.5 rounded-xl bg-white border border-[#111C28]/8 px-4 py-3"
                  >
                    <ShieldCheck
                      size={16}
                      className="text-[#162332] shrink-0 mt-0.5"
                    />
                    <span>{badge}</span>
                  </li>
                ))}
                <li className="flex items-start gap-2.5 rounded-xl bg-white border border-[#111C28]/8 px-4 py-3">
                  <ShieldCheck
                    size={16}
                    className="text-[#162332] shrink-0 mt-0.5"
                  />
                  <span>
                    Authentic {product.brand} {product.series} equipment suited
                    for {product.specs.level.toLowerCase()} play
                  </span>
                </li>
                {(() => {
                  const summaryParts = [
                    product.specs.weight,
                    normalizeTechnicalTerm(product.specs.balance),
                    normalizeTechnicalTerm(product.specs.flex),
                  ].filter((v) => Boolean(v && v.trim()));
                  if (summaryParts.length === 0) return null;
                  return (
                    <li className="flex items-start gap-2.5 rounded-xl bg-white border border-[#111C28]/8 px-4 py-3">
                      <ShieldCheck
                        size={16}
                        className="text-[#162332] shrink-0 mt-0.5"
                      />
                      <span>{summaryParts.join(" · ")}</span>
                    </li>
                  );
                })()}
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* ─── SECTION 4: SHIPPING & RETURNS ─── */}
      <section
        aria-labelledby="shipping-returns-heading"
        className="pt-8 border-t border-[#111C28]/10 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="shipping-returns-heading"
            className="text-[20px] sm:text-[24px] font-bold tracking-[-0.02em] text-[#111C28]"
            style={{
              fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
            }}
          >
            Shipping &amp; returns
          </h2>
          <div className="flex items-center gap-4 text-[12.5px] font-semibold text-[#111C28]">
            <TransitionLink
              href="/policies/shipping"
              className="hover:underline underline-offset-4"
            >
              Shipping policy
            </TransitionLink>
            <TransitionLink
              href="/policies/returns"
              className="hover:underline underline-offset-4"
            >
              Returns policy
            </TransitionLink>
          </div>
        </div>

        <div className="rounded-2xl border border-[#111C28]/10 bg-white divide-y divide-[#111C28]/10 px-5 sm:px-6">
          {/* Dispatch & Delivery */}
          <div className="py-4">
            <button
              type="button"
              aria-expanded={openPolicyRow === "shipping"}
              onClick={() =>
                setOpenPolicyRow((prev) =>
                  prev === "shipping" ? null : "shipping"
                )
              }
              className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 text-[14px] font-semibold text-[#111C28]">
                <Truck size={16} className="text-[#162332]" />
                <span>Dispatch &amp; delivery</span>
              </span>
              <ChevronDown
                size={16}
                className={`text-[#475569] transition-transform duration-200 ${
                  openPolicyRow === "shipping" ? "rotate-180" : ""
                }`}
              />
            </button>

            {openPolicyRow === "shipping" && (
              <div className="pt-2.5 text-[13.5px] text-[#475569] leading-relaxed max-w-3xl space-y-1.5">
                <p>
                  Orders confirmed before 2:00 PM IST ship the same business day
                  via insured courier partners. Estimated delivery is 2–3
                  business days in metro cities and 4–6 business days across the
                  rest of India.
                </p>
                <p>
                  Orders above ₹{SITE.freeShippingThreshold.toLocaleString("en-IN")}{" "}
                  qualify for free shipping. Cash on Delivery availability is
                  verified by 6-digit PIN code above.
                </p>
              </div>
            )}
          </div>

          {/* Returns & Refunds */}
          <div className="py-4">
            <button
              type="button"
              aria-expanded={openPolicyRow === "returns"}
              onClick={() =>
                setOpenPolicyRow((prev) =>
                  prev === "returns" ? null : "returns"
                )
              }
              className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 text-[14px] font-semibold text-[#111C28]">
                <ShieldCheck size={16} className="text-[#162332]" />
                <span>7-day returns &amp; refunds</span>
              </span>
              <ChevronDown
                size={16}
                className={`text-[#475569] transition-transform duration-200 ${
                  openPolicyRow === "returns" ? "rotate-180" : ""
                }`}
              />
            </button>

            {openPolicyRow === "returns" && (
              <div className="pt-2.5 text-[13.5px] text-[#475569] leading-relaxed max-w-3xl space-y-1.5">
                <p>
                  Unused rackets (with factory grip plastic intact), unworn
                  indoor court shoes, and sealed bags or equipment may be
                  returned within 7 days of delivery through your{" "}
                  <TransitionLink
                    href="/account"
                    className="font-semibold text-[#111C28] underline underline-offset-2"
                  >
                    Orders portal
                  </TransitionLink>
                  .
                </p>
                <p>
                  Approved returns are inspected and refunded to the original
                  payment method within 3–5 business days with a GST credit note.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
