"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Archive,
  Copy,
  FileSpreadsheet,
  LayoutGrid,
  List,
  Package,
  Plus,
  RotateCcw,
} from "lucide-react";
import { getAdminApiClient } from "@/lib/api/client";
import type { Product } from "@/lib/api/types";
import { formatInr } from "@/lib/format";
import { useAdminAuth } from "@/components/admin/AdminProviders";
import { AdminModal } from "@/components/admin/AdminModal";
import { AdminShell } from "@/components/admin/AdminShell";
import { CatalogPreviewToggle } from "@/components/admin/CatalogPreviewToggle";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import {
  DataTable,
  type DataTableFilterConfig,
} from "@/components/admin/DataTable";
import { EmptyState } from "@/components/admin/EmptyState";
import { ErrorState } from "@/components/admin/ErrorState";
import { KpiCard } from "@/components/admin/KpiCard";
import { ProductCard } from "@/components/admin/ProductCard";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { useAdminToast } from "@/components/admin/ToastProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";

const CATEGORY_TILES = [
  { value: "all", label: "All Catalogue", subtitle: "Full inventory" },
  { value: "racquets", label: "Racquets", subtitle: "Frames & pro series" },
  { value: "shoes", label: "Court Shoes", subtitle: "Power cushion grip" },
  { value: "bags", label: "Kit Bags", subtitle: "6R / 9R / Pro packs" },
  { value: "apparel", label: "Apparel", subtitle: "Match jerseys & shorts" },
  { value: "grips", label: "Grips & Strings", subtitle: "Overgrips & stringing" },
  { value: "accessories", label: "Accessories", subtitle: "Shuttles & court gear" },
] as const;

const PRODUCT_FILTERS: DataTableFilterConfig[] = [
  {
    key: "category",
    label: "Category",
    options: [
      { value: "all", label: "All Categories" },
      { value: "racquets", label: "Racquets" },
      { value: "shoes", label: "Shoes" },
      { value: "bags", label: "Bags" },
      { value: "apparel", label: "Apparel" },
      { value: "grips", label: "Grips" },
      { value: "accessories", label: "Accessories" },
    ],
  },
  {
    key: "brand",
    label: "Brand",
    options: [
      { value: "all", label: "All Brands" },
      { value: "Yonex", label: "Yonex" },
      { value: "Li-Ning", label: "Li-Ning" },
      { value: "Victor", label: "Victor" },
      { value: "Carlton", label: "Carlton" },
    ],
  },
  {
    key: "stockHealth",
    label: "Stock Health",
    options: [
      { value: "all", label: "All Stock" },
      { value: "in_stock", label: "In Stock" },
      { value: "low_stock", label: "Low Stock" },
      { value: "out_of_stock", label: "Out of Stock" },
    ],
  },
  {
    key: "status",
    label: "Status",
    options: [
      { value: "all", label: "All Status" },
      { value: "published", label: "Published" },
      { value: "draft", label: "Draft" },
      { value: "archived", label: "Archived" },
    ],
  },
];

export default function AdminProductsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { user, permissions } = useAdminAuth();
  const { pushToast } = useAdminToast();
  const api = useMemo(() => getAdminApiClient(), []);

  const [viewMode, setViewMode] = useState<"table" | "grid">("table");
  const [queryState, setQueryState] = useState<{
    page: number;
    pageSize: number;
    sort?: string;
    search?: string;
    filters?: Record<string, string | undefined>;
  }>({
    page: Number(searchParams.get("page") || 1),
    pageSize: Number(searchParams.get("pageSize") || 20),
    sort: searchParams.get("sort") || "updatedAt:desc",
    search: searchParams.get("search") || "",
    filters: {
      category: searchParams.get("category") || "all",
      brand: searchParams.get("brand") || "all",
      stockHealth: searchParams.get("stockHealth") || "all",
      status: searchParams.get("status") || "all",
    },
  });

  const [bulkPriceModal, setBulkPriceModal] = useState<{
    ids: string[];
    clear: () => void;
  } | null>(null);
  const [pricePct, setPricePct] = useState("5");
  const [bulkReason, setBulkReason] = useState("Seasonal MRP revision");
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-products", queryState],
    queryFn: () => api.products.list(queryState),
    enabled: Boolean(user && permissions?.canManageProducts),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
  };

  const dupMutation = useMutation({
    mutationFn: (id: string) => api.products.duplicate(id),
    onSuccess: (p) => {
      pushToast({
        tone: "success",
        title: "Product duplicated as draft",
        description: p.name,
      });
      refresh();
    },
    onError: (err: Error) => {
      pushToast({ tone: "error", title: "Duplicate failed", description: err.message });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.products.archive(id, reason),
    onSuccess: (p) => {
      setArchiveTarget(null);
      pushToast({ tone: "success", title: "Product archived", description: p.name });
      refresh();
    },
    onError: (err: Error) => {
      pushToast({ tone: "error", title: "Archive failed", description: err.message });
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) =>
      api.products.restore ? api.products.restore(id) : api.products.duplicate(id),
    onSuccess: (p) => {
      pushToast({ tone: "success", title: "Product restored to draft", description: p.name });
      refresh();
    },
    onError: (err: Error) => {
      pushToast({ tone: "error", title: "Restore failed", description: err.message });
    },
  });

  const bulkMutation = useMutation({
    mutationFn: api.products.bulkUpdate,
    onSuccess: (res) => {
      setBulkPriceModal(null);
      pushToast({
        tone: "success",
        title: `Updated ${res.updatedCount} product(s)`,
      });
      refresh();
    },
    onError: (err: Error) => {
      pushToast({ tone: "error", title: "Bulk update failed", description: err.message });
    },
  });

  const columns = useMemo<ColumnDef<Product, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Product",
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5 min-w-[165px] max-w-[240px]">
            <div className="w-10 h-10 rounded-lg border border-[var(--admin-border)] bg-[var(--admin-card-subtle)] shrink-0 overflow-hidden flex items-center justify-center">
              {row.original.thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={row.original.thumbnailUrl}
                  alt={row.original.name}
                  className="w-full h-full object-contain p-1"
                />
              ) : (
                <Package className="w-4 h-4 text-[var(--admin-muted)]" strokeWidth={1.75} />
              )}
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-[var(--admin-text)] truncate">
                {row.original.name}
              </div>
              <div className="text-[11px] text-[var(--admin-muted)] tabular-nums">
                {row.original.variants.length} variant(s) ·{" "}
                {row.original.variants[0]?.sku ?? "No SKU"}
              </div>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "brand",
        header: "Brand",
        cell: ({ row }) => row.original.brand,
      },
      {
        accessorKey: "category",
        header: "Category",
        cell: ({ row }) => (
          <span className="capitalize">{row.original.category}</span>
        ),
      },
      {
        accessorKey: "pricePaise",
        header: "Selling Price",
        cell: ({ row }) => (
          <span className="font-semibold tabular-nums whitespace-nowrap">
            {formatInr(row.original.pricePaise)}
          </span>
        ),
      },
      {
        accessorKey: "totalStock",
        header: "Stock",
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="font-semibold tabular-nums">
              {row.original.totalStock}
            </span>
            <StatusBadge status={row.original.stockHealth} />
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Publish",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) => (
          <div
            className="flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              aria-label={`Duplicate ${row.original.name}`}
              onClick={() => dupMutation.mutate(row.original.id)}
            >
              <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
            </Button>
            {row.original.status !== "archived" ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                aria-label={`Archive ${row.original.name}`}
                onClick={() => setArchiveTarget(row.original)}
              >
                <Archive
                  className="w-3.5 h-3.5 text-[var(--admin-red)]"
                  strokeWidth={1.75}
                />
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                aria-label={`Restore ${row.original.name}`}
                onClick={() => restoreMutation.mutate(row.original.id)}
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
              </Button>
            )}
          </div>
        ),
      },
    ],
    [dupMutation, restoreMutation]
  );

  if (user && !permissions?.canManageProducts) {
    return (
      <AdminShell
        title="Products"
        subtitle="Catalogue editing requires Manager or Owner role."
      >
        <div className="admin-card p-8 text-center text-sm text-[var(--admin-secondary)]">
          Catalogue editing is hidden for {permissions?.label} accounts. Use
          Inventory for stock counts.
        </div>
      </AdminShell>
    );
  }

  const items = data?.items ?? [];
  const publishedOnPage = items.filter((p) => p.status === "published").length;
  const draftOnPage = items.filter((p) => p.status === "draft").length;
  const lowOnPage = items.filter((p) => p.stockHealth === "low_stock").length;
  const oosOnPage = items.filter((p) => p.stockHealth === "out_of_stock").length;
  const activeCat = queryState.filters?.category ?? "all";

  return (
    <AdminShell
      title="Products & Variants"
      subtitle="Visual catalogue directory, variant pricing, stock health, and bulk CSV import."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl<"table" | "grid">
            ariaLabel="Catalogue view mode"
            value={viewMode}
            onChange={setViewMode}
            options={[
              {
                value: "table",
                label: "Table",
                icon: <List className="w-3.5 h-3.5" strokeWidth={1.75} />,
              },
              {
                value: "grid",
                label: "Grid",
                icon: <LayoutGrid className="w-3.5 h-3.5" strokeWidth={1.75} />,
              },
            ]}
          />
          <CatalogPreviewToggle />
          <Link href="/admin/products/import">
            <Button type="button" variant="outline" size="sm">
              <FileSpreadsheet className="w-4 h-4" strokeWidth={1.75} />
              Import CSV
            </Button>
          </Link>
          <Link href="/admin/products/new">
            <Button type="button" variant="accent" size="sm">
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              Add Product
            </Button>
          </Link>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Overview Metric Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          <KpiCard
            surface="white"
            label="Matching products"
            loading={isLoading}
            value={data?.total ?? 0}
            meta="Across active filter"
          />
          <KpiCard
            surface="seafoam"
            label="Published (page)"
            loading={isLoading}
            value={publishedOnPage}
            meta={`Of ${items.length} shown`}
          />
          <KpiCard
            surface="periwinkle"
            label="Drafts (page)"
            loading={isLoading}
            value={draftOnPage}
            meta="Unpublished models"
          />
          <KpiCard
            surface="apricot"
            label="Low-stock (page)"
            loading={isLoading}
            value={lowOnPage}
            meta="Product-level health"
          />
          <KpiCard
            surface={oosOnPage > 0 ? "coral" : "white"}
            label="Out of stock (page)"
            loading={isLoading}
            value={oosOnPage}
            meta="Zero total units"
          />
        </div>

        {/* Visual Category Tiles */}
        <div className="overflow-x-auto pb-1">
          <div className="flex items-stretch gap-2.5 min-w-max">
            {CATEGORY_TILES.map((cat) => {
              const selected = activeCat === cat.value;
              return (
                <button
                  key={cat.value}
                  type="button"
                  onClick={() =>
                    setQueryState((prev) => ({
                      ...prev,
                      page: 1,
                      filters: { ...prev.filters, category: cat.value },
                    }))
                  }
                  className={`rounded-xl border px-3.5 py-2.5 text-left min-w-[140px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4ED91] ${
                    selected
                      ? "bg-[#D4ED91] border-[#BBD86F] text-[#161B19]"
                      : "bg-[var(--admin-card)] border-[var(--admin-border)] text-[var(--admin-text)] hover:bg-[var(--admin-hover)]"
                  }`}
                >
                  <div className="text-xs font-semibold">{cat.label}</div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      selected ? "text-[#161B19]/75" : "text-[var(--admin-muted)]"
                    }`}
                  >
                    {cat.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {error ? (
          <ErrorState
            title="Unable to load products"
            message={(error as Error).message}
            onRetry={() => refetch()}
          />
        ) : viewMode === "grid" ? (
          <div className="space-y-4">
            <div className="admin-card p-3.5 flex flex-wrap items-center justify-between gap-3">
              <SearchInput
                value={queryState.search ?? ""}
                onChange={(val) =>
                  setQueryState((prev) => ({ ...prev, page: 1, search: val }))
                }
                placeholder="Search product name, brand, series, or SKU..."
                containerClassName="flex-1 min-w-[240px] max-w-sm"
              />
              <div className="flex flex-wrap items-center gap-2">
                {PRODUCT_FILTERS.map((fc) => (
                  <select
                    key={fc.key}
                    aria-label={fc.label}
                    value={queryState.filters?.[fc.key] ?? "all"}
                    onChange={(e) =>
                      setQueryState((prev) => ({
                        ...prev,
                        page: 1,
                        filters: { ...prev.filters, [fc.key]: e.target.value },
                      }))
                    }
                    className="h-9 rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-card)] px-3 text-xs"
                  >
                    {fc.options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ))}
              </div>
            </div>

            {isLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <Skeleton key={i} className="h-72 w-full" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                title="No matching products"
                description="Try clearing search or category filters."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {items.map((prod) => (
                  <ProductCard
                    key={prod.id}
                    product={prod}
                    onSelect={() => router.push(`/admin/products/${prod.id}`)}
                    action={
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => dupMutation.mutate(prod.id)}
                          aria-label={`Duplicate ${prod.name}`}
                        >
                          <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </Button>
                        {prod.status !== "archived" && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setArchiveTarget(prod)}
                            aria-label={`Archive ${prod.name}`}
                          >
                            <Archive
                              className="w-3.5 h-3.5 text-[var(--admin-red)]"
                              strokeWidth={1.75}
                            />
                          </Button>
                        )}
                      </div>
                    }
                  />
                ))}
              </div>
            )}

            <div className="admin-card px-4 py-3">
              <Pagination
                page={queryState.page}
                pageSize={queryState.pageSize}
                total={data?.total ?? 0}
                onPageChange={(page) => setQueryState((prev) => ({ ...prev, page }))}
                onPageSizeChange={(pageSize) =>
                  setQueryState((prev) => ({ ...prev, page: 1, pageSize }))
                }
              />
            </div>
          </div>
        ) : (
          <DataTable<Product>
            data={items}
            total={data?.total ?? 0}
            columns={columns}
            page={queryState.page}
            pageSize={queryState.pageSize}
            sort={queryState.sort}
            search={queryState.search}
            filters={queryState.filters}
            filterConfigs={PRODUCT_FILTERS}
            isLoading={isLoading}
            error={null}
            onRetry={() => refetch()}
            onQueryChange={setQueryState}
            onRowClick={(row) => router.push(`/admin/products/${row.id}`)}
            searchPlaceholder="Search product name, brand, series, or SKU..."
            csvFilename="feathers-products-catalogue.csv"
            csvMapper={(p) => ({
              id: p.id,
              name: p.name,
              brand: p.brand,
              category: p.category,
              primarySku: p.variants[0]?.sku ?? "",
              price: formatInr(p.pricePaise),
              stock: p.totalStock,
              status: p.status,
            })}
            bulkActions={(rows, clear) => (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="accent"
                  size="sm"
                  onClick={() => {
                    bulkMutation.mutate(
                      {
                        productIds: rows.map((r) => r.id),
                        action: "publish",
                        reason: "Bulk publish from catalogue",
                      },
                      { onSuccess: () => clear() }
                    );
                  }}
                >
                  Publish
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    bulkMutation.mutate(
                      {
                        productIds: rows.map((r) => r.id),
                        action: "draft",
                        reason: "Bulk draft from catalogue",
                      },
                      { onSuccess: () => clear() }
                    );
                  }}
                >
                  Set Draft
                </Button>
                {permissions?.canEditPrices && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setBulkPriceModal({
                        ids: rows.map((r) => r.id),
                        clear,
                      })
                    }
                  >
                    Adjust Price (%)
                  </Button>
                )}
              </div>
            )}
          />
        )}
      </div>

      {/* Bulk Price Change Modal */}
      <AdminModal
        open={Boolean(bulkPriceModal)}
        onClose={() => setBulkPriceModal(null)}
        title="Bulk Price Percentage Adjustment"
        subtitle="Logged in audit trail with reason."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!bulkPriceModal) return;
            bulkMutation.mutate(
              {
                productIds: bulkPriceModal.ids,
                action: "price_percent",
                value: Number(pricePct),
                reason: bulkReason,
              },
              { onSuccess: () => bulkPriceModal.clear() }
            );
          }}
        >
          <div>
            <label className="block text-xs font-semibold mb-1.5">
              Percentage Change (e.g. 5 for +5%, -10 for -10%)
            </label>
            <Input
              type="number"
              required
              value={pricePct}
              onChange={(e) => setPricePct(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">
              Required Reason
            </label>
            <Input
              required
              value={bulkReason}
              onChange={(e) => setBulkReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setBulkPriceModal(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="accent"
              disabled={bulkMutation.isPending}
            >
              Apply to {bulkPriceModal?.ids.length ?? 0} Product(s)
            </Button>
          </div>
        </form>
      </AdminModal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title="Archive Product"
        description={`Archive "${archiveTarget?.name ?? ""}"? Products are archived rather than deleted so historical GST invoices remain intact.`}
        confirmLabel="Confirm Archive"
        tone="danger"
        isPending={archiveMutation.isPending}
        onConfirm={() => {
          if (!archiveTarget) return;
          archiveMutation.mutate({
            id: archiveTarget.id,
            reason: "Archived by admin from catalogue",
          });
        }}
      />
    </AdminShell>
  );
}
