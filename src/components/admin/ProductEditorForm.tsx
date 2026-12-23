"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ImagePlus,
  Package,
  Plus,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { getAdminApiClient } from "@/lib/api/client";
import type { Product } from "@/lib/api/types";
import { formatInr, rupeesToPaise } from "@/lib/format";
import { useAdminAuth } from "@/components/admin/AdminProviders";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { useAdminToast } from "@/components/admin/ToastProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const VariantRowSchema = z.object({
  id: z.string().optional(),
  sku: z.string().trim().min(2, "SKU required"),
  barcode: z.string().trim().min(4, "Barcode required"),
  colour: z.string().trim().min(1, "Colour required"),
  sizeOrSpec: z.string().trim().min(1, "Size/spec required"),
  priceRs: z.coerce.number().positive("Price > 0"),
  compareAtRs: z.coerce.number().nonnegative().optional(),
  costPriceRs: z.coerce.number().nonnegative(),
  stockQty: z.coerce.number().int().nonnegative(),
  lowStockThreshold: z.coerce.number().int().nonnegative(),
  isArchived: z.boolean().optional(),
});

const ProductFormSchema = z.object({
  name: z.string().trim().min(2, "Product name required"),
  brand: z.string().trim().min(1, "Brand required"),
  series: z.string().trim().min(1, "Series required"),
  category: z.enum(["racquets", "shoes", "bags", "apparel", "grips", "accessories"]),
  subcategory: z.string().trim().optional(),
  description: z.string().trim().min(5, "Description required"),
  highlightsText: z.string().optional(),
  hsnCode: z.string().trim().min(4, "HSN required"),
  gstRatePercent: z.coerce.number(),
  status: z.enum(["published", "draft", "archived"]),
  slug: z.string().trim().optional(),
  model3dUrl: z.string().trim().optional(),
  seoTitle: z.string().trim().optional(),
  seoDescription: z.string().trim().optional(),
  variants: z.array(VariantRowSchema).min(1, "Add at least one variant"),
});

type ProductFormValues = z.infer<typeof ProductFormSchema>;

const SUBCATEGORY_OPTIONS: Record<ProductFormValues["category"], string[]> = {
  racquets: ["Head Heavy", "Head Light", "Even Balance", "Beginner / Junior"],
  shoes: ["Indoor Court", "Wide Fit", "Junior"],
  bags: ["Racquet Kit Bag", "Backpack", "Duffle / Tournament Bag"],
  apparel: ["Socks", "Jerseys", "Shorts", "Tracksuits", "Caps"],
  grips: ["Overgrip", "Replacement Grip", "Towel Grip"],
  accessories: [
    "Strings",
    "Shuttlecocks",
    "Socks",
    "Wristbands & Sweatbands",
    "Dampeners",
    "Grommets",
    "Grip Powder",
    "Lead / Guard Tape",
    "Bottles & Towels",
  ],
};

const ATTRIBUTE_FIELDS: Record<
  ProductFormValues["category"],
  Array<{ key: string; label: string; placeholder: string }>
> = {
  racquets: [
    { key: "weight", label: "Weight", placeholder: "3U / 4U / 5U" },
    { key: "balance", label: "Balance", placeholder: "Head Heavy / Even / Head Light" },
    { key: "flex", label: "Flex", placeholder: "Stiff / Medium / Hi-Flex" },
    { key: "level", label: "Player Level", placeholder: "Pro Tournament / Intermediate" },
    { key: "material", label: "Frame Material", placeholder: "HM Graphite + Namd" },
  ],
  shoes: [
    { key: "sizeRange", label: "UK Size Range", placeholder: "UK 6 – UK 11" },
    { key: "width", label: "Fit Width", placeholder: "Standard / Wide" },
    { key: "courtType", label: "Court Type", placeholder: "Non-Marking Gum Rubber Indoor" },
  ],
  apparel: [
    { key: "sizeRange", label: "Size Range", placeholder: "S / M / L / XL" },
    { key: "fit", label: "Fit", placeholder: "Athletic / Regular" },
  ],
  bags: [
    { key: "capacity", label: "Racquet Capacity", placeholder: "6 Racquets / 9 Racquets" },
  ],
  grips: [
    { key: "gripType", label: "Type", placeholder: "Tacky PU Overgrip / Towel" },
  ],
  accessories: [
    { key: "spec", label: "Specification", placeholder: "Tournament Grade Pack" },
  ],
};

interface UploadedImageItem {
  url: string;
  alt: string;
  sourceType: "url" | "local_preview";
  warning?: string;
}

export function ProductEditorForm({ product }: { product?: Product }) {
  const router = useRouter();
  const api = useMemo(() => getAdminApiClient(), []);
  const { permissions } = useAdminAuth();
  const { pushToast } = useAdminToast();

  const [attributes, setAttributes] = useState<Record<string, string>>(
    () => product?.attributes ?? {}
  );
  const [images, setImages] = useState<UploadedImageItem[]>(() =>
    (product?.images ?? ["/hero/scene-1.jpg"]).map((url, idx) => ({
      url,
      alt: `${product?.name ?? "Badminton gear"} view ${idx + 1}`,
      sourceType: url.startsWith("data:") ? "local_preview" : "url",
    }))
  );
  const [newImageUrl, setNewImageUrl] = useState("");
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [customSubcategory, setCustomSubcategory] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [defaultSkuSeed] = useState(() => Date.now().toString());
  const form = useForm<ProductFormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(ProductFormSchema) as any,
    defaultValues: {
      name: product?.name ?? "",
      brand: product?.brand ?? "Yonex",
      series: product?.series ?? "Astrox",
      category: product?.category ?? "racquets",
      subcategory: product?.subcategory ?? "",
      description:
        product?.description ??
        "Precision engineered badminton equipment for tournament play.",
      highlightsText: (product?.highlights ?? []).join("\n"),
      hsnCode: product?.hsnCode ?? "9506",
      gstRatePercent: product ? Math.round(product.gstRateBps / 100) : 12,
      status: product?.status ?? "draft",
      slug: product?.slug ?? "",
      model3dUrl: product?.model3dUrl ?? "",
      seoTitle: product?.seoTitle ?? "",
      seoDescription: product?.seoDescription ?? "",
      variants:
        product && product.variants.length > 0
          ? product.variants.map((v) => ({
              id: v.id,
              sku: v.sku,
              barcode: v.barcode,
              colour: v.colour,
              sizeOrSpec: v.sizeOrSpec,
              priceRs: (v.pricePaise / 100),
              compareAtRs: v.compareAtPricePaise
                ? (v.compareAtPricePaise / 100)
                : 0,
              costPriceRs: (v.costPricePaise / 100),
              stockQty: v.stockQty,
              lowStockThreshold: v.lowStockThreshold,
              isArchived: Boolean(v.isArchived),
            }))
          : [
              {
                sku: `FB-NEW-${defaultSkuSeed.slice(-4)}`,
                barcode: `890${defaultSkuSeed.slice(-10)}`,
                colour: "Black",
                sizeOrSpec: "4U G5",
                priceRs: 8990,
                compareAtRs: 9990,
                costPriceRs: 5800,
                stockQty: 10,
                lowStockThreshold: 4,
                isArchived: false,
              },
            ],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "variants",
  });

  const watched = useWatch({ control: form.control });
  const category = watched.category ?? "racquets";
  const isDirty = form.formState.isDirty;

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const handleAddImageUrl = () => {
    const trimmed = newImageUrl.trim();
    if (!trimmed) return;
    if (!trimmed.startsWith("/") && !/^https?:\/\//i.test(trimmed)) {
      pushToast({
        tone: "warning",
        title: "Invalid image URL",
        description: "Enter a root-relative path (/...) or http(s):// image URL.",
      });
      return;
    }
    if (images.length >= 10) return;
    setImages((prev) => [
      ...prev,
      {
        url: trimmed,
        alt: `${form.getValues("name") || "Badminton product"} image ${prev.length + 1}`,
        sourceType: "url",
      },
    ]);
    setNewImageUrl("");
  };

  const handleImageFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingMedia(true);
    try {
      for (const file of Array.from(files)) {
        if (images.length >= 10) break;
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch("/api/admin/media", {
          method: "POST",
          credentials: "same-origin",
          body: fd,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || typeof json.url !== "string") {
          pushToast({
            tone: "error",
            title: "Image upload failed",
            description: json.error || `Could not upload ${file.name}.`,
          });
          continue;
        }
        setImages((prev) =>
          prev.length >= 10
            ? prev
            : [
                ...prev,
                {
                  url: json.url as string,
                  alt: `${form.getValues("name") || "Product"} ${file.name}`,
                  sourceType: "url",
                },
              ]
        );
      }
    } finally {
      setUploadingMedia(false);
    }
  };

  const moveImage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= images.length) return;
    setImages((prev) => {
      const copy = [...prev];
      const [picked] = copy.splice(idx, 1);
      copy.splice(target, 0, picked);
      return copy;
    });
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setSaveError(null);
    setSaving(true);
    try {
      const highlights = (values.highlightsText ?? "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      await api.products.upsert({
        id: product?.id,
        name: values.name,
        slug: values.slug,
        brand: values.brand,
        series: values.series,
        category: values.category,
        subcategory: values.subcategory,
        description: values.description,
        highlights,
        attributes,
        hsnCode: values.hsnCode,
        gstRateBps: Math.round(values.gstRatePercent * 100),
        status: values.status,
        images: images.map((i) => i.url),
        model3dUrl: values.model3dUrl ? values.model3dUrl : null,
        seoTitle: values.seoTitle,
        seoDescription: values.seoDescription,
        expectedUpdatedAt: product?.updatedAt,
        variants: values.variants.map((v) => ({
          id: v.id,
          sku: v.sku,
          barcode: v.barcode,
          optionSummary: `${v.colour} / ${v.sizeOrSpec}`,
          colour: v.colour,
          sizeOrSpec: v.sizeOrSpec,
          pricePaise: rupeesToPaise(v.priceRs),
          compareAtPricePaise:
            v.compareAtRs && v.compareAtRs > 0
              ? rupeesToPaise(v.compareAtRs)
              : null,
          costPricePaise: rupeesToPaise(v.costPriceRs),
          stockQty: v.stockQty,
          lowStockThreshold: v.lowStockThreshold,
          isArchived: Boolean(v.isArchived),
        })),
      });
      form.reset(values);
      pushToast({
        tone: "success",
        title: product ? "Product saved" : "Product created",
      });
      router.push("/admin/products");
    } catch (err) {
      const msg = (err as Error).message;
      setSaveError(msg);
      pushToast({ tone: "error", title: "Save failed", description: msg });
    } finally {
      setSaving(false);
    }
  });

  const canEditPrices = Boolean(permissions?.canEditPrices);
  const canSeeCost = Boolean(permissions?.canViewCostAndProfit);

  const previewMinPriceRs =
    (watched.variants?.length ?? 0) > 0
      ? Math.min(...(watched.variants ?? []).map((v) => Number(v.priceRs) || 0))
      : 0;
  const previewTotalStock = (watched.variants ?? []).reduce(
    (s, v) => s + (Number(v.stockQty) || 0),
    0
  );

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      {/* Sticky Action Bar */}
      <div className="sticky top-[68px] z-20 rounded-xl border border-[var(--admin-border)] bg-[var(--admin-card)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/admin/products">
            <Button type="button" variant="outline" size="sm">
              <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
              Catalogue
            </Button>
          </Link>
          {isDirty && (
            <span className="px-2 py-0.5 rounded-md bg-[var(--admin-amber-bg)] text-[var(--admin-amber)] text-xs font-semibold">
              Unsaved changes
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Link href="/admin/products">
            <Button type="button" variant="ghost" size="sm">
              Cancel
            </Button>
          </Link>
          <Button type="submit" variant="accent" size="sm" disabled={saving}>
            {saving
              ? "Saving..."
              : product
              ? "Save Product Changes"
              : "Create Product"}
          </Button>
        </div>
      </div>

      {saveError && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--admin-red-border)] bg-[var(--admin-red-bg)] text-[var(--admin-red)] px-4 py-3 text-xs font-medium"
        >
          {saveError}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Main Structured Form Column */}
        <div className="xl:col-span-8 space-y-5">
          {/* General Info + GST */}
          <Card>
            <CardHeader>
              <CardTitle>General Information &amp; GST</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold mb-1.5">
                  Product Name
                </label>
                <Input
                  {...form.register("name")}
                  placeholder="Yonex Astrox 100 ZZ Kurenai"
                />
                {form.formState.errors.name && (
                  <p className="text-xs text-[var(--admin-red)] mt-1">
                    {form.formState.errors.name.message}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Publication Status
                </label>
                <select
                  {...form.register("status")}
                  className="h-9 w-full rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-card)] px-3 text-sm"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Brand</label>
                <Input {...form.register("brand")} />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Series</label>
                <Input {...form.register("series")} />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Category
                </label>
                <select
                  {...form.register("category")}
                  className="h-9 w-full rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-card)] px-3 text-sm capitalize"
                >
                  <option value="racquets">Racquets</option>
                  <option value="shoes">Shoes</option>
                  <option value="bags">Bags</option>
                  <option value="apparel">Apparel</option>
                  <option value="grips">Grips</option>
                  <option value="accessories">Accessories</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  HSN Code
                </label>
                <Input {...form.register("hsnCode")} />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  GST Rate (%)
                </label>
                <select
                  {...form.register("gstRatePercent")}
                  className="h-9 w-full rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-card)] px-3 text-sm"
                >
                  <option value={0}>0% Exempt</option>
                  <option value={5}>5% GST</option>
                  <option value={12}>12% GST</option>
                  <option value={18}>18% GST</option>
                  <option value={28}>28% GST</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Subcategory
                </label>
                {(() => {
                  const options = SUBCATEGORY_OPTIONS[category] ?? [];
                  const currentVal = watched.subcategory ?? "";
                  const isCustom =
                    customSubcategory ||
                    (currentVal !== "" && !options.includes(currentVal));
                  const selectVal = isCustom ? "__other__" : currentVal;
                  return (
                    <div className="space-y-1.5">
                      <select
                        value={selectVal}
                        onChange={(e) => {
                          const next = e.target.value;
                          if (next === "__other__") {
                            setCustomSubcategory(true);
                            if (options.includes(currentVal)) {
                              form.setValue("subcategory", "", {
                                shouldDirty: true,
                              });
                            }
                          } else {
                            setCustomSubcategory(false);
                            form.setValue("subcategory", next, {
                              shouldDirty: true,
                            });
                          }
                        }}
                        className="h-9 w-full rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-card)] px-3 text-sm"
                      >
                        <option value="">Select subcategory...</option>
                        {options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                        <option value="__other__">Other (specify)</option>
                      </select>
                      {isCustom && (
                        <Input
                          {...form.register("subcategory")}
                          placeholder="Specify accessory / subcategory..."
                        />
                      )}
                    </div>
                  );
                })()}
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-semibold mb-1.5">
                  Description
                </label>
                <textarea
                  {...form.register("description")}
                  rows={3}
                  className="w-full rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-card)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#D4ED91]"
                />
                {form.formState.errors.description && (
                  <p className="text-xs text-[var(--admin-red)] mt-1">
                    {form.formState.errors.description.message}
                  </p>
                )}
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-semibold mb-1.5">
                  Product Highlights (one per line)
                </label>
                <textarea
                  {...form.register("highlightsText")}
                  rows={2}
                  placeholder="Namd carbon shaft&#10;Isometric sweet spot"
                  className="w-full rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-card)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#D4ED91]"
                />
              </div>
            </CardContent>
          </Card>

          {/* Badminton / Category Specs */}
          <Card>
            <CardHeader>
              <CardTitle className="capitalize">
                {category} Specifications
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {ATTRIBUTE_FIELDS[category].map((attr) => (
                <div key={attr.key}>
                  <label className="block text-xs font-semibold mb-1.5">
                    {attr.label}
                  </label>
                  <Input
                    placeholder={attr.placeholder}
                    value={attributes[attr.key] ?? ""}
                    onChange={(e) =>
                      setAttributes((prev) => ({
                        ...prev,
                        [attr.key]: e.target.value,
                      }))
                    }
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Variants Matrix */}
          <Card>
            <CardHeader>
              <CardTitle>Variants &amp; Inventory ({fields.length})</CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  append({
                    sku: `FB-VAR-${Date.now().toString().slice(-4)}`,
                    barcode: `890${Date.now().toString().slice(-10)}`,
                    colour: "Black",
                    sizeOrSpec: "Standard",
                    priceRs: 4990,
                    compareAtRs: 0,
                    costPriceRs: 3200,
                    stockQty: 5,
                    lowStockThreshold: 4,
                  })
                }
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                Add Variant
              </Button>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[var(--admin-card-subtle)] border-b border-[var(--admin-border)]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">SKU</th>
                    <th className="py-2.5 px-3 font-semibold">Barcode</th>
                    <th className="py-2.5 px-3 font-semibold">Colour</th>
                    <th className="py-2.5 px-3 font-semibold">Size/Spec</th>
                    <th className="py-2.5 px-3 font-semibold">Price (₹)</th>
                    <th className="py-2.5 px-3 font-semibold">MRP (₹)</th>
                    {canSeeCost && (
                      <th className="py-2.5 px-3 font-semibold">Cost (₹)</th>
                    )}
                    <th className="py-2.5 px-3 font-semibold">Stock</th>
                    <th className="py-2.5 px-3 font-semibold">Threshold</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--admin-border)]">
                  {fields.map((field, idx) => (
                    <tr key={field.id}>
                      <td className="p-2 min-w-[130px]">
                        <Input {...form.register(`variants.${idx}.sku`)} />
                      </td>
                      <td className="p-2 min-w-[130px]">
                        <Input {...form.register(`variants.${idx}.barcode`)} />
                      </td>
                      <td className="p-2 min-w-[96px]">
                        <Input {...form.register(`variants.${idx}.colour`)} />
                      </td>
                      <td className="p-2 min-w-[96px]">
                        <Input {...form.register(`variants.${idx}.sizeOrSpec`)} />
                      </td>
                      <td className="p-2 w-24">
                        <Input
                          type="number"
                          disabled={!canEditPrices}
                          {...form.register(`variants.${idx}.priceRs`)}
                        />
                      </td>
                      <td className="p-2 w-24">
                        <Input
                          type="number"
                          disabled={!canEditPrices}
                          {...form.register(`variants.${idx}.compareAtRs`)}
                        />
                      </td>
                      {canSeeCost && (
                        <td className="p-2 w-24">
                          <Input
                            type="number"
                            {...form.register(`variants.${idx}.costPriceRs`)}
                          />
                        </td>
                      )}
                      <td className="p-2 w-20">
                        <Input
                          type="number"
                          {...form.register(`variants.${idx}.stockQty`)}
                        />
                      </td>
                      <td className="p-2 w-20">
                        <Input
                          type="number"
                          {...form.register(`variants.${idx}.lowStockThreshold`)}
                        />
                      </td>
                      <td className="p-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            form.setValue(
                              `variants.${idx}.isArchived`,
                              !Boolean(watched.variants?.[idx]?.isArchived),
                              { shouldDirty: true }
                            )
                          }
                          className={`px-2 py-1 rounded-md text-[11px] font-medium border ${
                            watched.variants?.[idx]?.isArchived
                              ? "border-[var(--admin-border)] bg-[var(--admin-card-subtle)] text-[var(--admin-secondary)]"
                              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-800"
                          }`}
                        >
                          {watched.variants?.[idx]?.isArchived ? "Archived · Restore" : "Active · Archive"}
                        </button>
                      </td>
                      <td className="p-2">
                        {fields.length > 1 && !watched.variants?.[idx]?.id && (
                          <button
                            type="button"
                            aria-label={`Remove variant ${idx + 1}`}
                            onClick={() => remove(idx)}
                            className="p-1.5 rounded-lg text-[var(--admin-red)] hover:bg-[var(--admin-red-bg)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Media */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ImagePlus className="w-4 h-4" strokeWidth={1.75} />
                Images &amp; Media ({images.length}/10)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Input
                  placeholder="Add hosted image URL (/hero/scene-1.jpg or https://...)"
                  value={newImageUrl}
                  onChange={(e) => setNewImageUrl(e.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAddImageUrl}
                  disabled={images.length >= 10}
                >
                  Add URL
                </Button>
              </div>

              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleImageFiles(e.dataTransfer.files);
                }}
                className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--admin-border)] bg-[var(--admin-card-subtle)] py-5 px-4 text-center cursor-pointer hover:border-[var(--admin-text)]/40 transition-colors"
              >
                <UploadCloud className="w-5 h-5 text-[var(--admin-muted)] mb-1.5" strokeWidth={1.75} />
                <span className="text-xs font-semibold text-[var(--admin-text)]">
                  {uploadingMedia ? "Uploading media..." : "Upload product image (JPG, PNG, WebP, AVIF, max 5 MB)"}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  multiple
                  disabled={uploadingMedia}
                  className="hidden"
                  onChange={(e) => void handleImageFiles(e.target.files)}
                />
              </label>

              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  3D Model Asset Path (Optional .glb)
                </label>
                <Input
                  {...form.register("model3dUrl")}
                  placeholder="/api/media/products/... or https://..."
                />
              </div>

              <div className="space-y-2.5">
                {images.map((img, idx) => (
                  <div
                    key={`${img.url.slice(0, 40)}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--admin-border)] p-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={img.url}
                        alt={img.alt}
                        className="w-12 h-12 rounded-lg object-cover border border-[var(--admin-border)] bg-white shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {idx === 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-[#D4ED91] text-[#161B19] text-[10px] font-bold">
                              Cover Image
                            </span>
                          )}
                          <span className="text-[11px] font-mono text-[var(--admin-muted)] truncate max-w-[260px]">
                            {img.sourceType === "local_preview"
                              ? "Unsaved local data: preview"
                              : img.url}
                          </span>
                        </div>
                        {img.warning && (
                          <div className="text-[11px] text-[var(--admin-amber)]">
                            {img.warning}
                          </div>
                        )}
                        <Input
                          aria-label={`Alt text for image ${idx + 1}`}
                          placeholder="Image alt text..."
                          value={img.alt}
                          onChange={(e) =>
                            setImages((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, alt: e.target.value } : it
                              )
                            )
                          }
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={idx === 0}
                        aria-label="Move image up"
                        onClick={() => moveImage(idx, -1)}
                      >
                        <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={idx === images.length - 1}
                        aria-label="Move image down"
                        onClick={() => moveImage(idx, 1)}
                      >
                        <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </Button>
                      {images.length > 1 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label="Remove image"
                          onClick={() =>
                            setImages((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          <Trash2
                            className="w-3.5 h-3.5 text-[var(--admin-red)]"
                            strokeWidth={1.75}
                          />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* SEO */}
          <Card>
            <CardHeader>
              <CardTitle>Search Engine Optimization (SEO)</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  URL Slug
                </label>
                <Input
                  {...form.register("slug")}
                  placeholder="yonex-astrox-100-zz"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Meta Title
                </label>
                <Input {...form.register("seoTitle")} />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold mb-1.5">
                  Meta Description
                </label>
                <Input {...form.register("seoDescription")} />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Live Preview Column */}
        <div className="xl:col-span-4 space-y-5 xl:sticky xl:top-[132px]">
          <Card>
            <CardHeader>
              <CardTitle>Live Catalogue Preview</CardTitle>
              <StatusBadge status={watched.status ?? "draft"} />
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="aspect-[16/10] rounded-xl border border-[var(--admin-border)] bg-[var(--admin-card-subtle)] flex items-center justify-center overflow-hidden">
                {images[0]?.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={images[0].url}
                    alt={watched.name || "Preview"}
                    className="w-full h-full object-contain p-3"
                  />
                ) : (
                  <Package
                    className="w-8 h-8 text-[var(--admin-muted)]"
                    strokeWidth={1.5}
                  />
                )}
              </div>

              <div>
                <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--admin-secondary)]">
                  {watched.brand || "Brand"} · {watched.series || "Series"} ·{" "}
                  {category}
                </div>
                <div className="text-base font-semibold text-[var(--admin-text)] mt-0.5">
                  {watched.name || "Untitled Product"}
                </div>
                <p className="text-xs text-[var(--admin-secondary)] mt-1 line-clamp-2">
                  {watched.description || "Product summary appears here."}
                </p>
              </div>

              <div className="pt-3 border-t border-[var(--admin-border)] flex items-center justify-between text-sm">
                <span className="font-bold tabular-nums">
                  {formatInr(Math.round(previewMinPriceRs * 100))}
                </span>
                <span className="text-xs text-[var(--admin-secondary)] tabular-nums">
                  {previewTotalStock} total stock ·{" "}
                  {watched.variants?.length ?? 0} SKU(s)
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
