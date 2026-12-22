"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Edit3,
  FolderPlus,
  GitCompareArrows,
  Globe,
  Heart,
  Link2Off,
  RotateCcw,
  Share2,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { useMotionContext } from "@/providers/MotionProvider";
import { PRODUCTS, Product } from "@/data/products";
import { SEARCH_CATEGORIES } from "@/lib/search";
import { TransitionLink } from "@/components/TransitionLink";
import { RecentlyViewedSection } from "@/components/RecentlyViewedSection";
import {
  WishlistProductCard,
  type WishlistCardEntry,
} from "@/components/WishlistProductCard";
import {
  FilterableProduct,
  FilterableVariant,
} from "@/lib/collectionFilter";

interface WishlistCollection {
  id: string;
  name: string;
  isPublic: boolean;
  shareToken: string | null;
}

interface WishlistEntryMeta {
  slug: string;
  collectionId: string | null;
  savedPricePaise: number | null;
  preferredColour: string | null;
  preferredSize: string | null;
  alertBackInStock: boolean;
  alertPriceDrop: boolean;
  createdAt?: string | null;
}

type WishlistSortOption =
  | "recent"
  | "price_asc"
  | "price_desc"
  | "name_asc"
  | "price_drop";

const GUEST_COLLECTIONS_KEY = "feathers_guest_wishlist_collections_v1";
const GUEST_META_KEY = "feathers_guest_wishlist_meta_v1";

const PRODUCTS_BY_SLUG = new Map(PRODUCTS.map((p) => [p.slug, p]));

export default function WishlistPage() {
  const {
    wishlistSlugs,
    wishlistSyncError,
    clearWishlistSyncError,
    toggleWishlist,
    restoreWishlistSlug,
    addToBag,
    customerUser,
    customerAuthLoaded,
    compareSlugs,
    isCompared,
    toggleCompare,
    openCompare,
  } = useMotionContext();

  // Live catalog products + loading/error state
  const [liveProductsMap, setLiveProductsMap] = useState<
    Record<string, FilterableProduct>
  >({});
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [catalogError, setCatalogError] = useState(false);
  const [catalogRetryTick, setCatalogRetryTick] = useState(0);

  // Authenticated wishlist API data (unavailable slugs, saved prices, variants)
  const [accountUnavailableSlugs, setAccountUnavailableSlugs] = useState<
    Set<string>
  >(new Set());
  const [accountItemMeta, setAccountItemMeta] = useState<
    Record<string, Partial<WishlistEntryMeta>>
  >({});

  // Guest metadata (saved price snapshots & preferred variant across refreshes)
  const [guestMeta, setGuestMeta] = useState<
    Record<string, Partial<WishlistEntryMeta>>
  >({});

  // Collections
  const [collections, setCollections] = useState<WishlistCollection[]>([
    { id: "default", name: "Saved Gear", isPublic: false, shareToken: null },
  ]);
  const [itemCollections, setItemCollections] = useState<
    Record<string, WishlistEntryMeta>
  >({});
  const [activeCollectionId, setActiveCollectionId] = useState<string>("all");

  // Collection management & confirmation state
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedTokenUrl, setCopiedTokenUrl] = useState(false);
  const [collectionError, setCollectionError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<WishlistSortOption>("recent");

  // Feedback bars
  const [addedProductName, setAddedProductName] = useState<string | null>(null);
  const [removedBanner, setRemovedBanner] = useState<{
    slug: string;
    name: string;
  } | null>(null);

  // Fetch authoritative catalog inventory & pricing
  useEffect(() => {
    let active = true;
    fetch("/api/products")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => {
        if (!active) return;
        const list: FilterableProduct[] = Array.isArray(json?.products)
          ? json.products
          : [];
        const map: Record<string, FilterableProduct> = {};
        for (const p of list) {
          map[p.slug] = p;
        }
        setLiveProductsMap(map);
        setCatalogError(false);
        setCatalogLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setCatalogError(true);
        setCatalogLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [catalogRetryTick]);

  // Record & persist guest saved price/date snapshots cleanly across refreshes
  useEffect(() => {
    if (!customerAuthLoaded || customerUser) return;
    let rafId = 0;
    try {
      const raw = window.localStorage.getItem(GUEST_META_KEY);
      const parsed: Record<string, Partial<WishlistEntryMeta>> = raw
        ? JSON.parse(raw)
        : {};
      let changed = false;
      const next: Record<string, Partial<WishlistEntryMeta>> = { ...parsed };

      for (const slug of wishlistSlugs) {
        if (!next[slug]) {
          const live = liveProductsMap[slug];
          next[slug] = {
            slug,
            savedPricePaise: live ? live.pricePaise : null,
            createdAt: new Date().toISOString(),
          };
          changed = true;
        } else if (next[slug].savedPricePaise == null && liveProductsMap[slug]) {
          next[slug].savedPricePaise = liveProductsMap[slug].pricePaise;
          changed = true;
        }
      }

      if (changed) {
        window.localStorage.setItem(GUEST_META_KEY, JSON.stringify(next));
      }
      rafId = window.requestAnimationFrame(() => setGuestMeta(next));
    } catch {
      // ignore storage errors
    }
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [customerAuthLoaded, customerUser, liveProductsMap, wishlistSlugs]);

  // Load collections & account wishlist details
  const loadCollectionsState = useCallback(async () => {
    if (customerUser) {
      setCollectionError(null);
      const [colsRes, itemsRes] = await Promise.all([
        fetch("/api/customer/wishlist/collections"),
        fetch("/api/customer/wishlist"),
      ]);

      if (!colsRes.ok || !itemsRes.ok) {
        setCollectionError("Unable to sync your account wishlist right now.");
        return;
      }

      const [colsJson, itemsJson] = await Promise.all([
        colsRes.json(),
        itemsRes.json(),
      ]);

      if (Array.isArray(colsJson.collections) && colsJson.collections.length > 0) {
        setCollections(colsJson.collections);
      }

      const entryMap: Record<string, WishlistEntryMeta> = {};
      for (const entry of colsJson.entries ?? []) {
        entryMap[entry.slug] = {
          slug: entry.slug,
          collectionId: entry.collectionId ?? null,
          savedPricePaise: entry.savedPricePaise ?? null,
          preferredColour: entry.preferredColour ?? null,
          preferredSize: entry.preferredSize ?? null,
          alertBackInStock: Boolean(entry.alertBackInStock),
          alertPriceDrop: Boolean(entry.alertPriceDrop),
          createdAt: entry.createdAt ?? null,
        };
      }
      setItemCollections(entryMap);

      const unavail = new Set<string>(
        Array.isArray(itemsJson.unavailableSlugs)
          ? itemsJson.unavailableSlugs
          : []
      );
      setAccountUnavailableSlugs(unavail);

      const itemMetaMap: Record<string, Partial<WishlistEntryMeta>> = {};
      for (const it of itemsJson.items ?? []) {
        itemMetaMap[it.slug] = {
          savedPricePaise: it.savedPricePaise ?? null,
          preferredColour: it.preferredColour ?? null,
          preferredSize: it.preferredSize ?? null,
          createdAt: it.createdAt ?? null,
        };
      }
      setAccountItemMeta(itemMetaMap);
      return;
    }

    setAccountUnavailableSlugs(new Set());
    setAccountItemMeta({});
    try {
      const raw = window.localStorage.getItem(GUEST_COLLECTIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          collections?: WishlistCollection[];
          itemMap?: Record<string, WishlistEntryMeta>;
        };
        if (parsed.collections && parsed.collections.length > 0) {
          setCollections(parsed.collections);
        }
        if (parsed.itemMap) {
          setItemCollections(parsed.itemMap);
        }
      } else {
        setCollections([
          { id: "default", name: "Saved Gear", isPublic: false, shareToken: null },
        ]);
        setItemCollections({});
      }
    } catch {
      // ignore
    }
  }, [customerUser]);

  useEffect(() => {
    if (!customerAuthLoaded) return;
    let cancelled = false;
    const rafId = window.requestAnimationFrame(() => {
      if (!cancelled) {
        loadCollectionsState().catch(() => {
          if (customerUser && !cancelled) {
            setCollectionError("Unable to load your saved wishlist collections.");
          }
        });
      }
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [customerAuthLoaded, customerUser, loadCollectionsState]);

  const persistGuestCollections = (
    nextCols: WishlistCollection[],
    nextMap: Record<string, WishlistEntryMeta>
  ) => {
    if (customerUser) return;
    try {
      window.localStorage.setItem(
        GUEST_COLLECTIONS_KEY,
        JSON.stringify({ collections: nextCols, itemMap: nextMap })
      );
    } catch {
      // ignore
    }
  };

  const handleCreateCollection = async (nameInput: string) => {
    const clean = nameInput.trim();
    if (!clean) return;
    setCollectionError(null);

    if (customerUser) {
      const res = await fetch("/api/customer/wishlist/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: clean }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        setCollectionError(err?.error || "Could not create collection.");
        return;
      }
      const j = await res.json();
      setCollections((prev) => [...prev, j.collection]);
      setActiveCollectionId(j.collection.id);
    } else {
      const created: WishlistCollection = {
        id: `guest_${Date.now()}`,
        name: clean,
        isPublic: false,
        shareToken: null,
      };
      const nextCols = [...collections, created];
      setCollections(nextCols);
      persistGuestCollections(nextCols, itemCollections);
      setActiveCollectionId(created.id);
    }
    setNewCollectionName("");
    setCreatingCollection(false);
  };

  const handleRenameCollection = async (id: string) => {
    const clean = renameValue.trim();
    if (!clean) return;
    setCollectionError(null);

    if (customerUser) {
      const res = await fetch("/api/customer/wishlist/collections", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "rename",
          collectionId: id,
          name: clean,
        }),
      });
      if (!res.ok) {
        setCollectionError("Could not rename collection.");
        return;
      }
      const j = await res.json();
      setCollections((prev) =>
        prev.map((c) => (c.id === id ? j.collection : c))
      );
    } else {
      const nextCols = collections.map((c) =>
        c.id === id ? { ...c, name: clean } : c
      );
      setCollections(nextCols);
      persistGuestCollections(nextCols, itemCollections);
    }
    setRenamingId(null);
    setRenameValue("");
  };

  const handleDeleteCollection = async (id: string) => {
    if (collections.length <= 1) return;
    setCollectionError(null);
    const fallbackId = collections.find((c) => c.id !== id)?.id ?? "default";

    if (customerUser) {
      const res = await fetch(
        `/api/customer/wishlist/collections?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        setCollectionError("Could not delete collection.");
        return;
      }
      await loadCollectionsState();
    } else {
      const nextCols = collections.filter((c) => c.id !== id);
      const nextMap: Record<string, WishlistEntryMeta> = { ...itemCollections };
      for (const slug of Object.keys(nextMap)) {
        if (nextMap[slug].collectionId === id) {
          nextMap[slug] = { ...nextMap[slug], collectionId: fallbackId };
        }
      }
      setCollections(nextCols);
      setItemCollections(nextMap);
      persistGuestCollections(nextCols, nextMap);
    }

    if (activeCollectionId === id) setActiveCollectionId("all");
    setConfirmDeleteId(null);
  };

  const handleMoveItem = async (slug: string, targetCollectionId: string) => {
    const prevMap = itemCollections;
    const existing = itemCollections[slug] ?? {
      slug,
      collectionId: collections[0]?.id ?? "default",
      savedPricePaise: null,
      preferredColour: null,
      preferredSize: null,
      alertBackInStock: false,
      alertPriceDrop: false,
    };
    const nextMap = {
      ...itemCollections,
      [slug]: { ...existing, collectionId: targetCollectionId },
    };
    setItemCollections(nextMap);

    if (customerUser) {
      const res = await fetch("/api/customer/wishlist/collections", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "move_item",
          productSlug: slug,
          targetCollectionId,
        }),
      }).catch(() => null);
      if (!res?.ok) {
        setItemCollections(prevMap);
        setCollectionError("Could not move item between collections.");
      }
    } else {
      persistGuestCollections(collections, nextMap);
    }
  };

  const handleSelectVariant = (slug: string, colour: string, size: string) => {
    if (customerUser) {
      setAccountItemMeta((prev) => ({
        ...prev,
        [slug]: {
          ...prev[slug],
          preferredColour: colour,
          preferredSize: size,
        },
      }));
      fetch("/api/customer/wishlist/collections", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_variant",
          productSlug: slug,
          preferredColour: colour,
          preferredSize: size,
        }),
      }).catch(() => {});
    } else {
      setGuestMeta((prev) => {
        const next = {
          ...prev,
          [slug]: {
            ...prev[slug],
            preferredColour: colour,
            preferredSize: size,
          },
        };
        try {
          window.localStorage.setItem(GUEST_META_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
    }
  };

  const handleToggleItemAlert = async (
    slug: string,
    field: "alertBackInStock" | "alertPriceDrop"
  ) => {
    if (!customerUser) return;
    const prev = itemCollections[slug] ?? {
      slug,
      collectionId: collections[0]?.id ?? null,
      savedPricePaise: null,
      preferredColour: null,
      preferredSize: null,
      alertBackInStock: false,
      alertPriceDrop: false,
    };
    const nextVal = !prev[field];
    setItemCollections((m) => ({
      ...m,
      [slug]: { ...prev, [field]: nextVal },
    }));

    const res = await fetch("/api/customer/wishlist/collections", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "item_alerts",
        productSlug: slug,
        [field]: nextVal,
      }),
    }).catch(() => null);

    if (!res?.ok) {
      setItemCollections((m) => ({ ...m, [slug]: prev }));
      setCollectionError("Unable to update notification preference.");
    }
  };

  const handleShareAction = async (
    collectionId: string,
    action: "share_generate" | "share_toggle" | "share_revoke",
    isPublic?: boolean
  ) => {
    if (!customerUser) return;
    const res = await fetch("/api/customer/wishlist/collections", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        action === "share_toggle"
          ? { action, collectionId, isPublic: Boolean(isPublic) }
          : { action, collectionId }
      ),
    });
    if (res.ok) {
      const j = await res.json();
      setCollections((prev) =>
        prev.map((c) => (c.id === collectionId ? j.collection : c))
      );
    } else {
      setCollectionError("Unable to update share link.");
    }
  };

  const uniqueWishlistSlugs = useMemo(
    () => Array.from(new Set(wishlistSlugs)),
    [wishlistSlugs]
  );

  // Show custom collection tabs only when they add distinct filtering beyond All items
  const visibleCustomCollections = useMemo(() => {
    const defaultColId = collections[0]?.id ?? "default";
    const defaultCount = uniqueWishlistSlugs.filter(
      (s) => (itemCollections[s]?.collectionId ?? defaultColId) === defaultColId
    ).length;

    return collections.filter((c, index) => {
      if (index === 0 && c.name === "Saved Gear") {
        // Hide default bucket whenever it matches All items identically (single or all-default items)
        return collections.length > 1 && defaultCount < uniqueWishlistSlugs.length;
      }
      return true;
    });
  }, [collections, itemCollections, uniqueWishlistSlugs]);

  const activeCollectionObj =
    activeCollectionId === "all"
      ? null
      : visibleCustomCollections.find((c) => c.id === activeCollectionId) ??
        null;

  // Build normalized entries for all saved slugs
  const allSavedEntries: WishlistCardEntry[] = useMemo(() => {
    const defaultColId = collections[0]?.id ?? "default";

    return uniqueWishlistSlugs.map((slug, index) => {
      const colMeta = itemCollections[slug];
      const acctMeta = accountItemMeta[slug];
      const gMeta = guestMeta[slug];
      const resolvedColId = colMeta?.collectionId ?? defaultColId;

      const staticProd = PRODUCTS_BY_SLUG.get(slug);
      const live = liveProductsMap[slug] ?? null;
      const confirmedUnpublished =
        accountUnavailableSlugs.has(slug) ||
        (catalogLoaded && !catalogError && !live);

      const resolvedProduct: Product | null = confirmedUnpublished
        ? null
        : staticProd
        ? {
            ...staticProd,
            price: live ? (live.pricePaise / 100) : staticProd.price,
            inStock: live ? live.inStock : staticProd.inStock,
          }
        : live
        ? {
            slug: live.slug,
            name: live.name,
            brand: live.brand,
            series: live.series,
            category:
              live.category === "racquets" ||
              live.category === "shoes" ||
              live.category === "bags" ||
              live.category === "apparel"
                ? live.category
                : "accessories",
            price: (live.pricePaise / 100),
            compareAtPrice: live.compareAtPricePaise
              ? (live.compareAtPricePaise / 100)
              : undefined,
            front: live.images[0] ?? "",
            back: live.images[1] ?? live.images[0] ?? "",
            gallery: live.images,
            colours: [{ name: "Standard", hex: "#111C28" }],
            sizes: live.variants.map((v) => ({
              label: v.sizeLabel,
              inStock: v.inStock,
            })),
            specs: {
              weight: live.specs.weight || "Standard",
              balance: live.specs.balance || "Standard",
              flex: live.specs.flex || "Standard",
              level:
                live.specs.level === "Beginner" ||
                live.specs.level === "Intermediate" ||
                live.specs.level === "Advanced" ||
                live.specs.level === "Pro"
                  ? live.specs.level
                  : "Intermediate",
              playStyle:
                live.specs.playStyle === "Attacking" ||
                live.specs.playStyle === "Speed" ||
                live.specs.playStyle === "Balanced"
                  ? live.specs.playStyle
                  : undefined,
            },
            theme: "light",
            badges: live.badges,
            inStock: live.inStock,
          }
        : null;

      const createdAtIso =
        colMeta?.createdAt ?? acctMeta?.createdAt ?? gMeta?.createdAt ?? null;
      const createdAtMs = createdAtIso
        ? new Date(createdAtIso).getTime()
        : -index * 1000;

      const savedPricePaise =
        colMeta?.savedPricePaise ??
        acctMeta?.savedPricePaise ??
        gMeta?.savedPricePaise ??
        null;

      return {
        slug,
        product: resolvedProduct,
        live,
        unavailable: confirmedUnpublished || !resolvedProduct,
        collectionId: resolvedColId,
        savedPricePaise,
        preferredColour:
          colMeta?.preferredColour ??
          acctMeta?.preferredColour ??
          gMeta?.preferredColour ??
          null,
        preferredSize:
          colMeta?.preferredSize ??
          acctMeta?.preferredSize ??
          gMeta?.preferredSize ??
          null,
        alertBackInStock: Boolean(colMeta?.alertBackInStock),
        alertPriceDrop: Boolean(colMeta?.alertPriceDrop),
        createdAtMs: Number.isFinite(createdAtMs) ? createdAtMs : 0,
      };
    });
  }, [
    accountItemMeta,
    accountUnavailableSlugs,
    catalogError,
    catalogLoaded,
    collections,
    guestMeta,
    itemCollections,
    liveProductsMap,
    uniqueWishlistSlugs,
  ]);

  const hasGenuinePriceDrop = useMemo(
    () =>
      allSavedEntries.some((e) => {
        if (e.unavailable || e.savedPricePaise === null) return false;
        const currPaise =
          e.live?.pricePaise ?? (e.product ? e.product.price * 100 : null);
        return currPaise !== null && currPaise < e.savedPricePaise;
      }),
    [allSavedEntries]
  );

  const visibleEntries = useMemo(() => {
    const filtered = activeCollectionObj
      ? allSavedEntries.filter((e) => e.collectionId === activeCollectionObj.id)
      : allSavedEntries;

    const getEffectivePaise = (e: WishlistCardEntry) =>
      e.live?.pricePaise ?? (e.product ? e.product.price * 100 : 0);

    const activeSort =
      sortBy === "price_drop" && !hasGenuinePriceDrop ? "recent" : sortBy;

    if (activeSort === "price_asc") {
      return [...filtered].sort(
        (a, b) => getEffectivePaise(a) - getEffectivePaise(b)
      );
    }
    if (activeSort === "price_desc") {
      return [...filtered].sort(
        (a, b) => getEffectivePaise(b) - getEffectivePaise(a)
      );
    }
    if (activeSort === "name_asc") {
      return [...filtered].sort((a, b) =>
        (a.product?.name ?? a.slug).localeCompare(b.product?.name ?? b.slug)
      );
    }
    if (activeSort === "price_drop") {
      return [...filtered].sort((a, b) => {
        const dropA =
          a.savedPricePaise !== null
            ? a.savedPricePaise - getEffectivePaise(a)
            : -1;
        const dropB =
          b.savedPricePaise !== null
            ? b.savedPricePaise - getEffectivePaise(b)
            : -1;
        return dropB - dropA;
      });
    }
    return [...filtered].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [activeCollectionObj, allSavedEntries, hasGenuinePriceDrop, sortBy]);

  const handleAddToBagFromCard = ({
    entry,
    colour,
    size,
    variant,
    unitPriceInr,
    image,
  }: {
    entry: WishlistCardEntry;
    colour: string;
    size: string;
    variant: FilterableVariant | null;
    unitPriceInr: number;
    image: string;
  }): boolean => {
    if (!entry.product || entry.unavailable) return false;
    if (variant && (!variant.inStock || variant.availableOnline <= 0)) {
      return false;
    }
    addToBag({
      slug: entry.slug,
      sku: variant?.sku,
      category: entry.product.category,
      name: entry.product.name,
      brand: entry.product.brand,
      price: unitPriceInr,
      racketPrice: unitPriceInr,
      image,
      size: variant?.sizeLabel ?? size,
      colour: variant?.colourName ?? colour,
      quantity: 1,
    });
    setAddedProductName(entry.product.name);
    window.setTimeout(() => {
      setAddedProductName((curr) =>
        curr === entry.product?.name ? null : curr
      );
    }, 2800);
    return true;
  };

  const handleRemoveFromWishlist = (slug: string, name: string) => {
    toggleWishlist(slug);
    setRemovedBanner({ slug, name });
  };

  const handleUndoRemove = async () => {
    if (!removedBanner) return;
    const { slug } = removedBanner;
    setRemovedBanner(null);
    await restoreWishlistSlug(slug);
  };

  const shareOrigin =
    typeof window !== "undefined" ? window.location.origin : "";
  const activeShareUrl =
    activeCollectionObj?.isPublic && activeCollectionObj.shareToken
      ? `${shareOrigin}/wishlist/shared/${activeCollectionObj.shareToken}`
      : null;

  const liveAvailableSlugs = useMemo(
    () =>
      catalogLoaded && !catalogError
        ? new Set(Object.keys(liveProductsMap))
        : null,
    [catalogError, catalogLoaded, liveProductsMap]
  );

  const totalSavedCount = uniqueWishlistSlugs.length;
  const isInitialLoading = !customerAuthLoaded || (!catalogLoaded && totalSavedCount > 0);

  return (
    <div
      data-theme="light"
      className="min-h-screen bg-white text-[#111C28] pt-[96px] pb-10 lg:pb-12"
    >
      <div className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 pt-[56px] sm:pt-[52px] md:pt-[44px] lg:pt-[48px] space-y-6">
        {/* Page Heading + Breadcrumb */}
        <div className="border-b border-[#111C28]/10 pb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <nav
              aria-label="Breadcrumb"
              className="text-[12px] text-[#475569] mb-2 flex items-center gap-1.5"
            >
              <TransitionLink
                href="/"
                className="hover:text-[#111C28] transition-colors"
              >
                Home
              </TransitionLink>
              <span aria-hidden="true">/</span>
              <span className="text-[#111C28] font-medium">Wishlist</span>
            </nav>

            <h1
              className="text-[28px] sm:text-[36px] font-bold tracking-[-0.03em] leading-[1.08] text-[#111C28]"
              style={{
                fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
              }}
            >
              My Wishlist
            </h1>

            <p className="text-[13.5px] sm:text-[14.5px] text-[#475569] mt-2 leading-relaxed">
              {totalSavedCount} {totalSavedCount === 1 ? "saved item" : "saved items"}
            </p>
          </div>

          {compareSlugs.length > 0 && (
            <button
              type="button"
              onClick={openCompare}
              className="h-10 px-4 rounded-full border border-[#111C28]/20 bg-white text-[#111C28] hover:border-[#111C28] text-[12.5px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <GitCompareArrows size={14} aria-hidden="true" />
              <span>Compare ({compareSlugs.length})</span>
            </button>
          )}
        </div>

        {/* Guest Sign-In Banner (Hidden for Authenticated Users) */}
        {customerAuthLoaded && !customerUser && (
          <div className="rounded-2xl border border-[#111C28]/10 bg-[#F7F8FA] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="text-[15px] font-semibold text-[#111C28]">
                Keep your favourites with you
              </h2>
              <p className="text-[13px] text-[#475569]">
                Sign in to access your wishlist across devices.
              </p>
            </div>
            <TransitionLink
              href="/account"
              className="h-9 px-4 rounded-full bg-[#162332] text-white hover:bg-[#0B131C] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
            >
              <UserPlus size={14} aria-hidden="true" />
              <span>Sign in</span>
            </TransitionLink>
          </div>
        )}

        {/* Sync Error / Catalog Error Alert (Never masks failure as empty state) */}
        {(wishlistSyncError || collectionError || catalogError) && (
          <div
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-amber-950"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
              <span>
                {wishlistSyncError ||
                  collectionError ||
                  "Unable to load latest prices and stock. Showing cached details."}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {catalogError && (
                <button
                  type="button"
                  onClick={() => {
                    setCatalogError(false);
                    setCatalogRetryTick((t) => t + 1);
                  }}
                  className="h-7 px-3 rounded-full bg-white border border-amber-300 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw size={11} />
                  <span>Retry</span>
                </button>
              )}
              {(wishlistSyncError || collectionError) && (
                <button
                  type="button"
                  onClick={() => {
                    clearWishlistSyncError();
                    setCollectionError(null);
                  }}
                  aria-label="Dismiss error"
                  className="p-1 cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Action Banners: Add to Bag & Undo Removal */}
        {addedProductName && (
          <div className="rounded-xl bg-[#162332] text-white px-4 py-3 flex items-center justify-between gap-4 text-[13px]">
            <span className="inline-flex items-center gap-2">
              <Check size={15} aria-hidden="true" />
              <span>Added {addedProductName} to your bag.</span>
            </span>
            <TransitionLink
              href="/cart"
              className="font-semibold underline underline-offset-4 shrink-0"
            >
              View bag →
            </TransitionLink>
          </div>
        )}

        {removedBanner && (
          <div className="rounded-xl border border-[#111C28]/12 bg-[#F7F8FA] px-4 py-3 flex items-center justify-between gap-4 text-[13px] text-[#111C28]">
            <span className="truncate">
              Removed <strong>{removedBanner.name}</strong> from your wishlist.
            </span>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleUndoRemove}
                className="font-semibold text-[#162332] hover:underline underline-offset-4 cursor-pointer"
              >
                Undo
              </button>
              <button
                type="button"
                onClick={() => setRemovedBanner(null)}
                aria-label="Dismiss notification"
                className="text-[#475569] hover:text-[#111C28] cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Loading State */}
        {isInitialLoading ? (
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-[#111C28]/10 bg-[#F7F8FA] h-[440px] animate-pulse"
              />
            ))}
          </div>
        ) : totalSavedCount === 0 ? (
          /* Clean Empty Wishlist State (Zero empty grids, tabs, or sort controls) */
          <div className="rounded-2xl border border-[#111C28]/10 bg-[#F7F8FA] p-8 sm:p-14 text-center space-y-5">
            <div className="w-12 h-12 rounded-full bg-white border border-[#111C28]/12 flex items-center justify-center mx-auto text-[#111C28]">
              <Heart size={20} strokeWidth={1.65} aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h2
                className="text-[20px] sm:text-[24px] font-bold tracking-[-0.02em] text-[#111C28]"
                style={{
                  fontFamily:
                    'var(--font-inter-tight), "Inter Tight", sans-serif',
                }}
              >
                Your wishlist is empty
              </h2>
              <p className="text-[13.5px] sm:text-[14.5px] text-[#475569] max-w-md mx-auto leading-relaxed">
                Save your favourite badminton equipment and come back to it
                whenever you&apos;re ready.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <TransitionLink
                href="/search"
                className="h-11 px-6 rounded-full bg-[#162332] text-white hover:bg-[#0B131C] text-[13px] font-semibold inline-flex items-center justify-center transition-colors"
              >
                Explore products
              </TransitionLink>
              <TransitionLink
                href="/collections/racquets"
                className="h-11 px-5 rounded-full border border-[#111C28]/18 bg-white text-[#111C28] hover:border-[#111C28] text-[13px] font-semibold inline-flex items-center justify-center transition-colors"
              >
                Shop rackets
              </TransitionLink>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
              {SEARCH_CATEGORIES.map((cat) => (
                <TransitionLink
                  key={cat.id}
                  href={cat.href}
                  className="h-8 px-3.5 rounded-full border border-[#111C28]/12 bg-white text-[12px] font-medium text-[#111C28] hover:border-[#111C28] inline-flex items-center transition-colors"
                >
                  {cat.label}
                </TransitionLink>
              ))}
            </div>
          </div>
        ) : (
          /* Populated Wishlist Experience */
          <div className="space-y-5">
            {/* Compact Collection Tabs + New Collection + Sort By */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-[#111C28]/10">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveCollectionId("all");
                    setConfirmDeleteId(null);
                  }}
                  className={`h-9 px-4 rounded-full border text-[12.5px] font-semibold transition-colors cursor-pointer ${
                    activeCollectionId === "all" || !activeCollectionObj
                      ? "bg-[#162332] text-white border-[#162332]"
                      : "border-[#111C28]/15 bg-white text-[#111C28] hover:border-[#111C28]"
                  }`}
                >
                  All items ({totalSavedCount})
                </button>

                {visibleCustomCollections.map((col) => {
                  const defaultColId = collections[0]?.id ?? "default";
                  const count = uniqueWishlistSlugs.filter(
                    (s) =>
                      (itemCollections[s]?.collectionId ?? defaultColId) ===
                      col.id
                  ).length;
                  const active = activeCollectionId === col.id;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => {
                        setActiveCollectionId(col.id);
                        setConfirmDeleteId(null);
                      }}
                      className={`h-9 px-4 rounded-full border text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        active
                          ? "bg-[#162332] text-white border-[#162332] font-semibold"
                          : "border-[#111C28]/15 bg-white text-[#111C28] hover:border-[#111C28]"
                      }`}
                    >
                      <span>
                        {col.name} ({count})
                      </span>
                      {col.isPublic && <Globe size={12} aria-hidden="true" />}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setCreatingCollection((v) => !v)}
                  className="h-9 px-3.5 rounded-full border border-dashed border-[#111C28]/25 bg-white text-[12.5px] font-medium text-[#475569] hover:text-[#111C28] hover:border-[#111C28] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FolderPlus size={13} aria-hidden="true" />
                  <span>New collection</span>
                </button>
              </div>

              {/* Sort By */}
              <div className="flex items-center justify-between lg:justify-end gap-2 shrink-0">
                <label
                  htmlFor="wishlist-sort-select"
                  className="text-[12.5px] font-medium text-[#475569]"
                >
                  Sort by:
                </label>
                <select
                  id="wishlist-sort-select"
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as WishlistSortOption)
                  }
                  className="h-9 rounded-full border border-[#111C28]/15 bg-white hover:border-[#111C28] px-3.5 text-[12.5px] font-medium text-[#111C28] cursor-pointer focus:outline-none focus:border-[#162332]"
                >
                  <option value="recent">Recently added</option>
                  <option value="price_asc">Price: Low to high</option>
                  <option value="price_desc">Price: High to low</option>
                  <option value="name_asc">Name: A to Z</option>
                  {hasGenuinePriceDrop && (
                    <option value="price_drop">Price drop</option>
                  )}
                </select>
              </div>
            </div>

            {/* Inline New Collection Creator */}
            {creatingCollection && (
              <div className="rounded-xl border border-[#111C28]/12 bg-[#F7F8FA] p-3.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleCreateCollection(newCollectionName);
                  }}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input
                    required
                    value={newCollectionName}
                    onChange={(e) => setNewCollectionName(e.target.value)}
                    placeholder="Collection name (e.g. Tournament Setup)"
                    className="flex-1 min-w-[200px] h-9 rounded-full border border-[#111C28]/15 bg-white px-4 text-[13px] text-[#111C28] focus:outline-none focus:border-[#162332]"
                  />
                  <button
                    type="submit"
                    className="h-9 px-4 rounded-full bg-[#162332] text-white hover:bg-[#0B131C] text-[12.5px] font-semibold cursor-pointer transition-colors"
                  >
                    Create
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingCollection(false);
                      setNewCollectionName("");
                    }}
                    className="h-9 px-3 rounded-full text-[12px] font-medium text-[#475569] hover:text-[#111C28] cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              </div>
            )}

            {/* Active Custom Collection Management Bar (Rename, Confirm Delete, Share) */}
            {activeCollectionObj && (
              <div className="rounded-xl border border-[#111C28]/10 bg-[#F7F8FA] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  {renamingId === activeCollectionObj.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleRenameCollection(activeCollectionObj.id);
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        className="h-8 rounded-full border border-[#111C28]/20 bg-white px-3.5 text-[12.5px] text-[#111C28] focus:outline-none focus:border-[#162332]"
                      />
                      <button
                        type="submit"
                        className="h-8 px-3.5 rounded-full bg-[#162332] text-white text-[12px] font-semibold cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(null);
                          setRenameValue("");
                        }}
                        className="text-[12px] text-[#475569] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : confirmDeleteId === activeCollectionObj.id ? (
                    <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                      <span className="text-[#111C28]">
                        Delete &ldquo;{activeCollectionObj.name}&rdquo;? Saved
                        items remain in your wishlist.
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteCollection(activeCollectionObj.id)
                        }
                        className="h-7 px-3 rounded-full bg-red-600 text-white text-[11.5px] font-semibold cursor-pointer"
                      >
                        Confirm delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="h-7 px-3 rounded-full border border-[#111C28]/15 bg-white text-[11.5px] font-medium cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="text-[13px] font-semibold text-[#111C28]">
                        {activeCollectionObj.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(activeCollectionObj.id);
                          setRenameValue(activeCollectionObj.name);
                        }}
                        className="text-[12px] font-medium text-[#475569] hover:text-[#111C28] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 size={12} aria-hidden="true" />
                        <span>Rename</span>
                      </button>
                      {collections.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteId(activeCollectionObj.id)
                          }
                          className="text-[12px] font-medium text-red-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      )}
                    </>
                  )}
                </div>

                {customerUser && (
                  <div className="flex flex-wrap items-center gap-2">
                    {activeShareUrl ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(activeShareUrl);
                            setCopiedTokenUrl(true);
                            window.setTimeout(
                              () => setCopiedTokenUrl(false),
                              1800
                            );
                          }}
                          className="h-8 px-3 rounded-full bg-[#162332] text-white text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedTokenUrl ? (
                            <Check size={12} />
                          ) : (
                            <Copy size={12} />
                          )}
                          <span>
                            {copiedTokenUrl ? "Copied link" : "Copy share link"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleShareAction(
                              activeCollectionObj.id,
                              "share_toggle",
                              false
                            )
                          }
                          className="h-8 px-3 rounded-full border border-[#111C28]/15 bg-white text-[11.5px] font-medium text-[#111C28] cursor-pointer"
                        >
                          Make private
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleShareAction(
                              activeCollectionObj.id,
                              "share_revoke"
                            )
                          }
                          className="h-8 px-3 rounded-full border border-[#111C28]/15 bg-white text-[11.5px] font-medium text-red-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Link2Off size={12} />
                          <span>Revoke</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          handleShareAction(
                            activeCollectionObj.id,
                            "share_generate"
                          )
                        }
                        className="h-8 px-3.5 rounded-full border border-[#111C28]/18 bg-white text-[11.5px] font-semibold text-[#111C28] hover:border-[#111C28] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Share2 size={12} />
                        <span>Share collection</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Product Grid (4 columns desktop, equal card widths even for 1–2 items) */}
            {visibleEntries.length === 0 && activeCollectionObj ? (
              <div className="rounded-2xl border border-[#111C28]/10 bg-[#F7F8FA] p-8 text-center space-y-3">
                <p className="text-[16px] font-semibold text-[#111C28]">
                  No items in &ldquo;{activeCollectionObj.name}&rdquo; yet
                </p>
                <p className="text-[13px] text-[#475569]">
                  Switch to All items to move saved equipment into this
                  collection.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveCollectionId("all")}
                  className="h-9 px-4 rounded-full bg-[#162332] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  View All items
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5 items-stretch">
                {visibleEntries.map((entry) => (
                  <WishlistProductCard
                    key={entry.slug}
                    entry={entry}
                    collections={collections}
                    showCollectionPicker={collections.length > 1}
                    isSignedIn={Boolean(customerUser)}
                    isCompared={isCompared(entry.slug)}
                    onSelectVariant={handleSelectVariant}
                    onAddToBag={handleAddToBagFromCard}
                    onRemove={handleRemoveFromWishlist}
                    onToggleCompare={toggleCompare}
                    onMoveCollection={handleMoveItem}
                    onToggleAlert={handleToggleItemAlert}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Recently Viewed Products (Compact horizontal cards, hidden when empty) */}
        <RecentlyViewedSection liveAvailableSlugs={liveAvailableSlugs} />
      </div>
    </div>
  );
}
