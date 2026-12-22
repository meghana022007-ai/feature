import { ROLE_PERMISSIONS } from "@/config/admin";
import { assertRefundAllowed, assertValidOrderTransition } from "@/lib/domain/orders";
import { computeInclusiveGstSplit } from "@/lib/domain/tax";
import { formatRs, rupeesToPaise } from "@/lib/format";
import type { AdminApiClient } from "../client";
import type { Invoice, Order, Product, StockMovement, VariantWithProduct } from "../types";
import {
  appendAudit,
  delay,
  findVariantAndProduct,
  getStoreAndRequire,
  paginateAndSort,
  recomputeProductTotals,
  requirePermission,
} from "./helpers";
import { getMockStore } from "./seed";

function ensureInvoiceForOrder(
  store: ReturnType<typeof getMockStore>,
  order: Order
): Invoice {
  if (order.invoiceId) {
    const existing = store.invoices.find((i) => i.id === order.invoiceId);
    if (existing) return existing;
  }
  const split = computeInclusiveGstSplit(
    order.totalPaise,
    order.items[0]?.gstRateBps ?? 1200,
    order.state
  );
  const nextSeq = 1001 + store.invoices.length;
  const invNumber = `FB/26-27/${String(nextSeq).padStart(5, "0")}`;
  const invId = `inv-${Date.now()}-${store.invoices.length + 1}`;
  const invoice: Invoice = {
    id: invId,
    invoiceNumber: invNumber,
    orderId: order.id,
    orderNumber: order.orderNumber,
    customerName: order.customerName,
    customerGstin: order.gstin,
    taxablePaise: split.taxablePaise,
    cgstPaise: split.cgstPaise,
    sgstPaise: split.sgstPaise,
    igstPaise: split.igstPaise,
    totalPaise: split.totalPaise,
    status: "issued",
    pdfUrl: `/api/admin/invoices/${invId}/pdf`,
    issuedAt: new Date().toISOString(),
  };
  store.invoices.unshift(invoice);
  order.invoiceId = invId;
  order.invoiceNumber = invNumber;
  return invoice;
}

export const mockOrdersProductsApi: Pick<
  AdminApiClient,
  "orders" | "products" | "inventory" | "invoices"
> = {
  orders: {
    async list(query) {
      await delay(50);
      const { store } = getStoreAndRequire("canManageOrders");
      const q = query.search?.trim().toLowerCase() ?? "";
      const f = query.filters ?? {};

      const filtered = store.orders.filter((o) => {
        if (f.status && f.status !== "all" && o.status !== f.status) return false;
        if (f.paymentStatus && f.paymentStatus !== "all" && o.paymentStatus !== f.paymentStatus)
          return false;
        if (f.paymentMethod && f.paymentMethod !== "all" && o.paymentMethod !== f.paymentMethod)
          return false;
        if (f.cityOrPin) {
          const cp = f.cityOrPin.toLowerCase();
          if (!o.city.toLowerCase().includes(cp) && !o.pincode.includes(cp)) return false;
        }
        if (f.dateFrom && o.createdAt < f.dateFrom) return false;
        if (f.dateTo && o.createdAt > `${f.dateTo}T23:59:59.999Z`) return false;
        if (f.minAmountRs) {
          const minPaise = Number(f.minAmountRs) * 100;
          if (!Number.isNaN(minPaise) && o.totalPaise < minPaise) return false;
        }
        if (f.view === "to_pack" && !["paid", "invoiced"].includes(o.status)) return false;
        if (f.view === "awaiting_payment" && o.paymentStatus !== "pending") return false;
        if (
          f.view === "needs_attention" &&
          o.paymentStatus !== "failed" &&
          o.paymentStatus !== "pending" &&
          o.status !== "paid"
        ) {
          return false;
        }
        if (!q) return true;
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          o.customerEmail.toLowerCase().includes(q) ||
          o.city.toLowerCase().includes(q) ||
          o.pincode.includes(q)
        );
      });

      return paginateAndSort<Order>(filtered, query, (item, field) => {
        if (field === "totalPaise") return item.totalPaise;
        if (field === "orderNumber") return item.orderNumber;
        if (field === "customerName") return item.customerName;
        if (field === "status") return item.status;
        return item.createdAt;
      });
    },

    async getById(id) {
      await delay(30);
      const { store } = getStoreAndRequire("canManageOrders");
      return store.orders.find((o) => o.id === id) ?? null;
    },

    async confirm(id) {
      await delay(60);
      const { store, actor } = getStoreAndRequire("canManageOrders");
      const order = store.orders.find((o) => o.id === id);
      if (!order) throw new Error("Order not found.");
      assertValidOrderTransition(order.status, "paid");

      const before = order.status;
      order.status = "paid";
      order.paymentStatus = order.paymentMethod === "cod" ? order.paymentStatus : "paid";
      order.payment.status = order.paymentStatus;
      order.payment.paidAt = order.payment.paidAt ?? new Date().toISOString();
      order.updatedAt = new Date().toISOString();
      order.timeline.push({
        id: `tl-${Date.now()}`,
        status: "paid",
        actorName: actor.name,
        note: "Order confirmed and payment verified",
        createdAt: order.updatedAt,
      });
      ensureInvoiceForOrder(store, order);
      appendAudit(store, actor, {
        action: "order.confirmed",
        entityType: "Order",
        entityId: order.orderNumber,
        beforeSummary: before,
        afterSummary: "paid",
      });
      return { ...order };
    },

    async pack(id, scannedSkus) {
      await delay(70);
      const { store, actor } = getStoreAndRequire("canPackOrders");
      const order = store.orders.find((o) => o.id === id);
      if (!order) throw new Error("Order not found.");
      assertValidOrderTransition(order.status, "packed");

      const required = order.items.map((i) => i.sku.toUpperCase());
      const scannedSet = new Set(scannedSkus.map((s) => s.trim().toUpperCase()));
      const missing = required.filter((sku) => !scannedSet.has(sku));
      if (missing.length > 0) {
        throw new Error(`Scan all order SKUs before packing. Missing: ${missing.join(", ")}`);
      }

      const before = order.status;
      ensureInvoiceForOrder(store, order);
      order.status = "packed";
      order.shipment.labelUrl = `/api/admin/orders/${order.id}/label`;
      order.updatedAt = new Date().toISOString();
      order.timeline.push({
        id: `tl-${Date.now()}`,
        status: "packed",
        actorName: actor.name,
        note: `Verified ${order.items.length} SKU(s) via barcode scan and packed`,
        createdAt: order.updatedAt,
      });
      appendAudit(store, actor, {
        action: "order.packed",
        entityType: "Order",
        entityId: order.orderNumber,
        beforeSummary: before,
        afterSummary: "packed",
      });
      return { ...order };
    },

    async createLabel(id, courier) {
      await delay(60);
      const { store, actor } = getStoreAndRequire("canPackOrders");
      const order = store.orders.find((o) => o.id === id);
      if (!order) throw new Error("Order not found.");
      order.shipment.courier = courier;
      order.shipment.trackingNumber =
        order.shipment.trackingNumber ?? `DLV${Math.floor(100000 + Math.random() * 899999)}IN`;
      order.shipment.labelUrl = `/api/admin/orders/${order.id}/label`;
      order.updatedAt = new Date().toISOString();
      appendAudit(store, actor, {
        action: "order.label_created",
        entityType: "Order",
        entityId: order.orderNumber,
        afterSummary: `${courier} (${order.shipment.trackingNumber})`,
      });
      return { ...order };
    },

    async markShipped(id, courier, trackingNumber) {
      await delay(60);
      const { store, actor } = getStoreAndRequire("canManageOrders");
      const order = store.orders.find((o) => o.id === id);
      if (!order) throw new Error("Order not found.");
      assertValidOrderTransition(order.status, "shipped");
      if (!trackingNumber.trim()) throw new Error("Tracking number is required.");

      const before = order.status;
      order.status = "shipped";
      order.shipment.courier = courier;
      order.shipment.trackingNumber = trackingNumber.trim();
      order.shipment.shippedAt = new Date().toISOString();
      order.updatedAt = order.shipment.shippedAt;
      order.timeline.push({
        id: `tl-${Date.now()}`,
        status: "shipped",
        actorName: actor.name,
        note: `Shipped via ${courier} (${trackingNumber.trim()})`,
        createdAt: order.updatedAt,
      });
      appendAudit(store, actor, {
        action: "order.shipped",
        entityType: "Order",
        entityId: order.orderNumber,
        beforeSummary: before,
        afterSummary: `shipped (${trackingNumber.trim()})`,
      });
      return { ...order };
    },

    async markDelivered(id) {
      await delay(50);
      const { store, actor } = getStoreAndRequire("canManageOrders");
      const order = store.orders.find((o) => o.id === id);
      if (!order) throw new Error("Order not found.");
      assertValidOrderTransition(order.status, "delivered");

      const before = order.status;
      order.status = "delivered";
      order.shipment.deliveredAt = new Date().toISOString();
      order.updatedAt = order.shipment.deliveredAt;
      order.timeline.push({
        id: `tl-${Date.now()}`,
        status: "delivered",
        actorName: actor.name,
        note: "Marked delivered",
        createdAt: order.updatedAt,
      });
      appendAudit(store, actor, {
        action: "order.delivered",
        entityType: "Order",
        entityId: order.orderNumber,
        beforeSummary: before,
        afterSummary: "delivered",
      });
      return { ...order };
    },

    async markCodCollected(id) {
      await delay(50);
      const { store, actor } = getStoreAndRequire("canManageOrders");
      const order = store.orders.find((o) => o.id === id);
      if (!order) throw new Error("Order not found.");
      if (order.paymentMethod !== "cod") {
        throw new Error("Only COD orders can be marked collected.");
      }
      order.paymentStatus = "paid";
      order.payment.status = "paid";
      order.payment.paidAt = new Date().toISOString();
      order.updatedAt = order.payment.paidAt;
      appendAudit(store, actor, {
        action: "order.cod_collected",
        entityType: "Order",
        entityId: order.orderNumber,
        afterSummary: formatRs(order.totalPaise),
      });
      return { ...order };
    },

    async cancel(id, reason) {
      await delay(60);
      const { store, actor } = getStoreAndRequire("canManageOrders");
      if (!reason.trim()) throw new Error("Cancellation reason is required.");
      const order = store.orders.find((o) => o.id === id);
      if (!order) throw new Error("Order not found.");
      assertValidOrderTransition(order.status, "cancelled");

      const before = order.status;
      order.status = "cancelled";
      order.updatedAt = new Date().toISOString();
      for (const item of order.items) {
        const pair = findVariantAndProduct(store, item.variantId);
        if (pair) {
          pair.variant.stockQty += item.quantity;
          recomputeProductTotals(pair.product);
          store.stockMovements.unshift({
            id: `sm-${Date.now()}-${store.stockMovements.length}`,
            variantId: item.variantId,
            sku: item.sku,
            productName: item.productName,
            delta: item.quantity,
            reason: "restock",
            reference: order.orderNumber,
            actorName: actor.name,
            createdAt: order.updatedAt,
          });
        }
      }
      order.timeline.push({
        id: `tl-${Date.now()}`,
        status: "cancelled",
        actorName: actor.name,
        note: `Cancelled: ${reason.trim()}`,
        createdAt: order.updatedAt,
      });
      appendAudit(store, actor, {
        action: "order.cancelled",
        entityType: "Order",
        entityId: order.orderNumber,
        reason: reason.trim(),
        beforeSummary: before,
        afterSummary: "cancelled",
      });
      return { ...order };
    },

    async refund(id, amountPaise, reason) {
      await delay(70);
      const { store, actor } = getStoreAndRequire("canRefund");
      if (!reason.trim()) throw new Error("Refund reason is required.");
      const order = store.orders.find((o) => o.id === id);
      if (!order) throw new Error("Order not found.");
      if (order.paymentStatus !== "paid" && order.paymentStatus !== "partially_refunded") {
        throw new Error("Only paid or partially refunded orders can be refunded.");
      }
      const alreadyRefunded = order.refundedPaise ?? 0;
      assertRefundAllowed(actor.role, amountPaise, order.totalPaise, alreadyRefunded);

      const nextRefunded = alreadyRefunded + amountPaise;
      order.refundedPaise = nextRefunded;
      const isFull = nextRefunded >= order.totalPaise;
      const before = order.paymentStatus;
      order.paymentStatus = isFull ? "refunded" : "partially_refunded";
      order.payment.status = order.paymentStatus;
      order.updatedAt = new Date().toISOString();

      if (order.invoiceId && order.invoiceNumber) {
        const split = computeInclusiveGstSplit(amountPaise, 1200, order.state);
        store.creditNotes.unshift({
          id: `cn-${Date.now()}`,
          creditNoteNumber: `CN/26-27/${String(store.creditNotes.length + 101).padStart(4, "0")}`,
          invoiceId: order.invoiceId,
          invoiceNumber: order.invoiceNumber,
          orderNumber: order.orderNumber,
          reason: reason.trim(),
          amountPaise,
          gstPaise: split.totalGstPaise,
          issuedAt: order.updatedAt,
        });
      }

      order.timeline.push({
        id: `tl-${Date.now()}`,
        status: order.status,
        actorName: actor.name,
        note: `Refunded ${formatRs(amountPaise)} (${reason.trim()})`,
        createdAt: order.updatedAt,
      });
      appendAudit(store, actor, {
        action: "order.refunded",
        entityType: "Order",
        entityId: order.orderNumber,
        reason: reason.trim(),
        beforeSummary: before,
        afterSummary: `${order.paymentStatus} (${formatRs(amountPaise)})`,
      });
      return { ...order };
    },

    async requestReturn(id, reason) {
      await delay(60);
      const { store, actor } = getStoreAndRequire("canManageOrders");
      if (!reason.trim()) throw new Error("Return reason is required.");
      const order = store.orders.find((o) => o.id === id);
      if (!order) throw new Error("Order not found.");
      assertValidOrderTransition(order.status, "returned");

      const before = order.status;
      order.status = "returned";
      order.updatedAt = new Date().toISOString();
      store.returns.unshift({
        id: `ret-${Date.now()}`,
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        reason: reason.trim(),
        status: "requested",
        refundAmountPaise: order.totalPaise,
        restock: true,
        createdAt: order.updatedAt,
      });
      order.timeline.push({
        id: `tl-${Date.now()}`,
        status: "returned",
        actorName: actor.name,
        note: `Return requested: ${reason.trim()}`,
        createdAt: order.updatedAt,
      });
      appendAudit(store, actor, {
        action: "order.return_requested",
        entityType: "Order",
        entityId: order.orderNumber,
        reason: reason.trim(),
        beforeSummary: before,
        afterSummary: "returned",
      });
      return { ...order };
    },

    async addNote(id, note) {
      await delay(40);
      const { store, actor } = getStoreAndRequire("canManageOrders");
      const order = store.orders.find((o) => o.id === id);
      if (!order) throw new Error("Order not found.");
      order.notes = order.notes ? `${order.notes}\n[${actor.name}] ${note}` : `[${actor.name}] ${note}`;
      order.updatedAt = new Date().toISOString();
      return { ...order };
    },

    async resendInvoice(id) {
      await delay(50);
      const { store, actor } = getStoreAndRequire("canManageOrders");
      const order = store.orders.find((o) => o.id === id);
      if (!order) throw new Error("Order not found.");
      const inv = ensureInvoiceForOrder(store, order);
      const entry = {
        id: `ntf-${Date.now()}`,
        channel: "email" as const,
        template: `invoice_${inv.invoiceNumber}`,
        recipient: order.customerEmail,
        status: "sent" as const,
        sentAt: new Date().toISOString(),
      };
      store.orderNotifications[order.id] = [
        entry,
        ...(store.orderNotifications[order.id] ?? []),
      ];
      appendAudit(store, actor, {
        action: "invoice.resent",
        entityType: "Order",
        entityId: order.orderNumber,
        afterSummary: `${inv.invoiceNumber} to ${order.customerEmail}`,
      });
      return { message: `Invoice ${inv.invoiceNumber} queued to ${order.customerEmail}.` };
    },

    async resendNotification(id, channel) {
      await delay(40);
      const { store } = getStoreAndRequire("canManageOrders");
      const order = store.orders.find((o) => o.id === id);
      if (!order) throw new Error("Order not found.");
      const entry = {
        id: `ntf-${Date.now()}`,
        channel,
        template: `status_${order.status}`,
        recipient: channel === "email" ? order.customerEmail : order.customerPhone,
        status: "sent" as const,
        sentAt: new Date().toISOString(),
      };
      store.orderNotifications[order.id] = [
        entry,
        ...(store.orderNotifications[order.id] ?? []),
      ];
      return entry;
    },

    async getNotifications(id) {
      await delay(30);
      const store = getMockStore();
      return store.orderNotifications[id] ?? [];
    },

    async bulkMarkPacked(ids) {
      await delay(70);
      const { store, actor } = getStoreAndRequire("canPackOrders");
      let updatedCount = 0;
      for (const id of ids) {
        const order = store.orders.find((o) => o.id === id);
        if (order && ["paid", "invoiced"].includes(order.status)) {
          ensureInvoiceForOrder(store, order);
          order.status = "packed";
          order.updatedAt = new Date().toISOString();
          updatedCount++;
        }
      }
      if (updatedCount > 0) {
        appendAudit(store, actor, {
          action: "orders.bulk_packed",
          entityType: "Order",
          entityId: `${updatedCount} orders`,
        });
      }
      return { updatedCount };
    },
  },

  products: {
    async list(query) {
      await delay(50);
      const { store, actor } = getStoreAndRequire("canManageProducts");
      const hideCost = !ROLE_PERMISSIONS[actor.role].canViewCostAndProfit;
      const q = query.search?.trim().toLowerCase() ?? "";
      const f = query.filters ?? {};

      const filtered = store.products
        .filter((p) => {
          if (f.category && f.category !== "all" && p.category !== f.category) return false;
          if (f.brand && f.brand !== "all" && p.brand !== f.brand) return false;
          if (f.stockHealth && f.stockHealth !== "all" && p.stockHealth !== f.stockHealth) return false;
          if (f.status && f.status !== "all" && p.status !== f.status) return false;
          if (!q) return true;
          return (
            p.name.toLowerCase().includes(q) ||
            p.brand.toLowerCase().includes(q) ||
            p.series.toLowerCase().includes(q) ||
            p.variants.some((v) => v.sku.toLowerCase().includes(q) || v.barcode.includes(q))
          );
        })
        .map((p) =>
          hideCost
            ? {
                ...p,
                variants: p.variants.map((v) => ({ ...v, costPricePaise: 0 })),
              }
            : p
        );

      return paginateAndSort<Product>(filtered, query, (item, field) => {
        if (field === "pricePaise") return item.pricePaise;
        if (field === "totalStock") return item.totalStock;
        if (field === "name") return item.name;
        return item.updatedAt;
      });
    },

    async getById(id) {
      await delay(30);
      const { store, actor } = getStoreAndRequire("canManageProducts");
      const prod = store.products.find((p) => p.id === id);
      if (!prod) return null;
      if (!ROLE_PERMISSIONS[actor.role].canViewCostAndProfit) {
        return {
          ...prod,
          variants: prod.variants.map((v) => ({ ...v, costPricePaise: 0 })),
        };
      }
      return prod;
    },

    async upsert(input) {
      await delay(70);
      const { store, actor } = getStoreAndRequire("canManageProducts");
      const now = new Date().toISOString();
      const existingIdx = input.id
        ? store.products.findIndex((p) => p.id === input.id)
        : -1;
      const prodId = existingIdx >= 0 ? store.products[existingIdx].id : `prod-${Date.now()}`;

      const existingProduct = existingIdx >= 0 ? store.products[existingIdx] : null;
      if (existingProduct) {
        const canEditPrices = ROLE_PERMISSIONS[actor.role].canEditPrices;
        if (!canEditPrices) {
          for (const v of input.variants) {
            const prevVar = existingProduct.variants.find(
              (ov) => (v.id && ov.id === v.id) || ov.sku === v.sku.trim()
            );
            if (!prevVar || prevVar.pricePaise !== v.pricePaise) {
              throw new Error("Role cannot change product prices.");
            }
          }
        }
      }

      const product: Product = {
        id: prodId,
        slug:
          input.slug?.trim() ||
          `${input.brand}-${input.name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        name: input.name.trim(),
        brand: input.brand.trim(),
        series: input.series.trim(),
        category: input.category,
        description: input.description.trim(),
        attributes: input.attributes,
        hsnCode: input.hsnCode.trim(),
        gstRateBps: input.gstRateBps,
        status: input.status,
        thumbnailUrl: input.images[0] || "/hero/scene-1.jpg",
        images: input.images.length > 0 ? input.images : ["/hero/scene-1.jpg"],
        pricePaise: Math.min(...input.variants.map((v) => v.pricePaise)),
        totalStock: 0,
        stockHealth: "in_stock",
        variants: input.variants.map((v, idx) => {
          const prevVar = existingProduct?.variants.find(
            (ov) => (v.id && ov.id === v.id) || ov.sku === v.sku.trim()
          );
          return {
            id: v.id || `var-${Date.now()}-${idx + 1}`,
            productId: prodId,
            sku: v.sku.trim(),
            barcode: v.barcode.trim(),
            optionSummary: v.optionSummary.trim() || `${v.colour} / ${v.sizeOrSpec}`,
            colour: v.colour.trim(),
            sizeOrSpec: v.sizeOrSpec.trim(),
            pricePaise: v.pricePaise,
            compareAtPricePaise: v.compareAtPricePaise,
            costPricePaise: v.costPricePaise,
            stockQty: v.stockQty,
            reservedQty: prevVar?.reservedQty ?? 0,
            lowStockThreshold: v.lowStockThreshold,
          };
        }),
        updatedAt: now,
      };
      recomputeProductTotals(product);

      if (existingIdx >= 0) {
        store.products[existingIdx] = product;
        appendAudit(store, actor, {
          action: "product.updated",
          entityType: "Product",
          entityId: product.id,
          afterSummary: `${product.name} (${product.variants.length} variants)`,
        });
      } else {
        store.products.unshift(product);
        appendAudit(store, actor, {
          action: "product.created",
          entityType: "Product",
          entityId: product.id,
          afterSummary: product.name,
        });
      }
      return product;
    },

    async duplicate(id) {
      await delay(50);
      const { store, actor } = getStoreAndRequire("canManageProducts");
      const src = store.products.find((p) => p.id === id);
      if (!src) throw new Error("Product not found.");
      const copyId = `prod-${Date.now()}`;
      const copy: Product = {
        ...src,
        id: copyId,
        name: `${src.name} (Copy)`,
        slug: `${src.slug}-copy-${Date.now().toString().slice(-4)}`,
        status: "draft",
        variants: src.variants.map((v, idx) => ({
          ...v,
          id: `var-${Date.now()}-${idx + 1}`,
          productId: copyId,
          sku: `${v.sku}-COPY`,
        })),
        updatedAt: new Date().toISOString(),
      };
      store.products.unshift(copy);
      appendAudit(store, actor, {
        action: "product.duplicated",
        entityType: "Product",
        entityId: copy.id,
        beforeSummary: src.id,
        afterSummary: copy.name,
      });
      return copy;
    },

    async archive(id, reason) {
      await delay(50);
      const { store, actor } = getStoreAndRequire("canManageProducts");
      const prod = store.products.find((p) => p.id === id);
      if (!prod) throw new Error("Product not found.");
      const before = prod.status;
      prod.status = "archived";
      prod.updatedAt = new Date().toISOString();
      appendAudit(store, actor, {
        action: "product.archived",
        entityType: "Product",
        entityId: prod.id,
        reason,
        beforeSummary: before,
        afterSummary: "archived",
      });
      return { ...prod };
    },

    async restore(id) {
      await delay(40);
      const { store, actor } = getStoreAndRequire("canManageProducts");
      const prod = store.products.find((p) => p.id === id);
      if (!prod) throw new Error("Product not found.");
      prod.status = "draft";
      prod.updatedAt = new Date().toISOString();
      void actor;
      return { ...prod };
    },

    async setStatus(id, status) {
      await delay(40);
      const { store } = getStoreAndRequire("canManageProducts");
      const prod = store.products.find((p) => p.id === id);
      if (!prod) throw new Error("Product not found.");
      prod.status = status;
      prod.updatedAt = new Date().toISOString();
      return { ...prod };
    },

    async remove(id) {
      await delay(40);
      const { store } = getStoreAndRequire("canManageProducts");
      store.products = store.products.filter((p) => p.id !== id);
      return { deleted: true as const };
    },

    async bulkUpdate(input) {
      await delay(80);
      const store = getMockStore();
      const actor = requirePermission(store, "canManageProducts");
      if (input.action === "price_percent") {
        requirePermission(store, "canEditPrices");
      }
      let updatedCount = 0;
      for (const id of input.productIds) {
        const prod = store.products.find((p) => p.id === id);
        if (!prod) continue;
        if (input.action === "publish") prod.status = "published";
        if (input.action === "draft") prod.status = "draft";
        if (input.action === "archive") prod.status = "archived";
        if (input.action === "category" && typeof input.value === "string") {
          prod.category = input.value as Product["category"];
        }
        if (input.action === "price_percent" && typeof input.value === "number") {
          const factor = 1 + input.value / 100;
          for (const v of prod.variants) {
            v.pricePaise = Math.max(100, Math.round((v.pricePaise * factor) / 100) * 100);
          }
        }
        if (input.action === "stock_delta" && typeof input.value === "number") {
          for (const v of prod.variants) {
            v.stockQty = Math.max(0, v.stockQty + Math.round(input.value));
          }
        }
        recomputeProductTotals(prod);
        updatedCount++;
      }
      appendAudit(store, actor, {
        action: `products.bulk_${input.action}`,
        entityType: "Product",
        entityId: `${updatedCount} products`,
        reason: input.reason,
        afterSummary: String(input.value ?? input.action),
      });
      return { updatedCount };
    },

    async importRows(rows) {
      await delay(90);
      const { store, actor } = getStoreAndRequire("canManageProducts");
      let createdCount = 0;
      let updatedCount = 0;
      for (const row of rows) {
        const existingProd = store.products.find(
          (p) =>
            p.variants.some((v) => v.sku.toUpperCase() === row.sku.toUpperCase()) ||
            p.name.toLowerCase() === row.productName.toLowerCase()
        );
        const pricePaise = rupeesToPaise(row.priceRs);
        const costPricePaise =
          row.costPriceRs !== undefined ? rupeesToPaise(row.costPriceRs) : 0;
        const barcode = row.barcode ?? "";
        const colour = row.colour ?? "Standard";
        const sizeOrSpec = row.sizeOrSpec ?? "Standard";
        const hasTax = Boolean(row.hsnCode?.trim()) && row.gstRatePercent !== undefined;
        const effectiveStatus =
          hasTax && row.taxConfirmed !== false ? row.status ?? "draft" : "draft";

        if (existingProd) {
          const existingVar = existingProd.variants.find(
            (v) => v.sku.toUpperCase() === row.sku.toUpperCase()
          );
          if (existingVar) {
            existingVar.pricePaise = pricePaise;
            if (row.costPriceRs !== undefined) {
              existingVar.costPricePaise = costPricePaise;
            }
            existingVar.stockQty = row.stockQty;
            if (row.barcode) existingVar.barcode = barcode;
          } else {
            existingProd.variants.push({
              id: `var-${Date.now()}-${existingProd.variants.length + 1}`,
              productId: existingProd.id,
              sku: row.sku,
              barcode,
              optionSummary: `${colour} / ${sizeOrSpec}`,
              colour,
              sizeOrSpec,
              pricePaise,
              compareAtPricePaise:
                row.compareAtPriceRs != null
                  ? rupeesToPaise(row.compareAtPriceRs)
                  : null,
              costPricePaise,
              stockQty: row.stockQty,
              reservedQty: 0,
              lowStockThreshold: row.lowStockThreshold ?? 4,
            });
          }
          recomputeProductTotals(existingProd);
          updatedCount++;
        } else {
          const prodId = `prod-${Date.now()}-${createdCount + 1}`;
          const newProd: Product = {
            id: prodId,
            slug: `${row.brand}-${row.productName}-${createdCount}`
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-"),
            name: row.productName,
            brand: row.brand,
            series: row.series ?? "",
            category: row.category,
            description: row.description ?? "",
            attributes: {},
            hsnCode: row.hsnCode ?? "",
            gstRateBps:
              row.gstRatePercent !== undefined
                ? Math.round(row.gstRatePercent * 100)
                : 0,
            status: effectiveStatus,
            thumbnailUrl: row.images?.[0] ?? "",
            images: row.images ?? [],
            pricePaise,
            totalStock: row.stockQty,
            stockHealth: row.stockQty === 0 ? "out_of_stock" : row.stockQty <= (row.lowStockThreshold ?? 4) ? "low_stock" : "in_stock",
            variants: [
              {
                id: `var-${Date.now()}-${createdCount + 1}`,
                productId: prodId,
                sku: row.sku,
                barcode,
                optionSummary: `${colour} / ${sizeOrSpec}`,
                colour,
                sizeOrSpec,
                pricePaise,
                compareAtPricePaise:
                  row.compareAtPriceRs != null
                    ? rupeesToPaise(row.compareAtPriceRs)
                    : null,
                costPricePaise,
                stockQty: row.stockQty,
                reservedQty: 0,
                lowStockThreshold: row.lowStockThreshold ?? 4,
              },
            ],
            updatedAt: new Date().toISOString(),
          };
          store.products.unshift(newProd);
          createdCount++;
        }
      }
      appendAudit(store, actor, {
        action: "products.csv_imported",
        entityType: "Product",
        entityId: "bulk_import",
        afterSummary: `${createdCount} created, ${updatedCount} updated`,
      });
      return { createdCount, updatedCount };
    },
  },

  inventory: {
    async listVariants(query) {
      await delay(50);
      const { store, actor } = getStoreAndRequire("canAdjustStock");
      const canSeeCost = ROLE_PERMISSIONS[actor.role].canViewCostAndProfit;
      const q = query.search?.trim().toLowerCase() ?? "";
      const f = query.filters ?? {};

      const all: VariantWithProduct[] = [];
      for (const p of store.products) {
        if (f.category && f.category !== "all" && p.category !== f.category) continue;
        for (const v of p.variants) {
          const availableQty = Math.max(0, v.stockQty - v.reservedQty);
          const stockHealth =
            v.stockQty === 0
              ? "out_of_stock"
              : v.stockQty <= v.lowStockThreshold
              ? "low_stock"
              : "in_stock";
          if (f.stockHealth && f.stockHealth !== "all" && stockHealth !== f.stockHealth) continue;
          if (
            q &&
            !v.sku.toLowerCase().includes(q) &&
            !v.barcode.includes(q) &&
            !p.name.toLowerCase().includes(q) &&
            !p.brand.toLowerCase().includes(q)
          ) {
            continue;
          }
          all.push({
            variant: canSeeCost ? v : { ...v, costPricePaise: 0 },
            productId: p.id,
            productName: p.name,
            brand: p.brand,
            category: p.category,
            hsnCode: p.hsnCode,
            gstRateBps: p.gstRateBps,
            availableQty,
            stockHealth,
          });
        }
      }

      const paged = paginateAndSort(all, query, (item, field) => {
        if (field === "sku") return item.variant.sku;
        if (field === "stockQty") return item.variant.stockQty;
        if (field === "productName") return item.productName;
        return item.variant.stockQty;
      });
      // Inject `id` for DataTable row identity via spread? Wait: VariantWithProduct has variant.id; attach top-level id safely or handle in page
      return paged;
    },

    async adjustStock(input) {
      await delay(50);
      const { store, actor } = getStoreAndRequire("canAdjustStock");
      if (!input.note.trim()) throw new Error("Adjustment note/reason detail is required.");
      const found = findVariantAndProduct(store, input.variantId);
      if (!found) throw new Error("Variant not found.");

      const beforeQty = found.variant.stockQty;
      const nextQty =
        input.mode === "add"
          ? beforeQty + input.quantity
          : input.mode === "remove"
          ? Math.max(0, beforeQty - input.quantity)
          : Math.max(0, input.quantity);
      const delta = nextQty - beforeQty;
      found.variant.stockQty = nextQty;
      recomputeProductTotals(found.product);

      const mov: StockMovement = {
        id: `sm-${Date.now()}`,
        variantId: found.variant.id,
        sku: found.variant.sku,
        productName: found.product.name,
        delta,
        reason: input.reason,
        reference: input.note.trim(),
        actorName: actor.name,
        createdAt: new Date().toISOString(),
      };
      store.stockMovements.unshift(mov);
      appendAudit(store, actor, {
        action: "inventory.adjusted",
        entityType: "Variant",
        entityId: found.variant.sku,
        reason: `${input.reason}: ${input.note.trim()}`,
        beforeSummary: String(beforeQty),
        afterSummary: String(nextQty),
      });

      const canSeeCost = ROLE_PERMISSIONS[actor.role].canViewCostAndProfit;
      return {
        variant: canSeeCost ? found.variant : { ...found.variant, costPricePaise: 0 },
        productId: found.product.id,
        productName: found.product.name,
        brand: found.product.brand,
        category: found.product.category,
        hsnCode: found.product.hsnCode,
        gstRateBps: found.product.gstRateBps,
        availableQty: Math.max(0, found.variant.stockQty - found.variant.reservedQty),
        stockHealth:
          found.variant.stockQty === 0
            ? "out_of_stock"
            : found.variant.stockQty <= found.variant.lowStockThreshold
            ? "low_stock"
            : "in_stock",
      };
    },

    async listMovements(variantId) {
      await delay(30);
      const store = getMockStore();
      return variantId
        ? store.stockMovements.filter((m) => m.variantId === variantId)
        : store.stockMovements.slice(0, 100);
    },

    async applyStockTake(entries, note) {
      await delay(70);
      const { store, actor } = getStoreAndRequire("canAdjustStock");
      let adjustedCount = 0;
      for (const entry of entries) {
        const found = findVariantAndProduct(store, entry.variantId);
        if (!found) continue;
        const diff = entry.countedQty - found.variant.stockQty;
        if (diff === 0) continue;
        found.variant.stockQty = Math.max(0, entry.countedQty);
        recomputeProductTotals(found.product);
        store.stockMovements.unshift({
          id: `sm-${Date.now()}-${adjustedCount}`,
          variantId: found.variant.id,
          sku: found.variant.sku,
          productName: found.product.name,
          delta: diff,
          reason: "count_correction",
          reference: note.trim() || "Physical Stock Take",
          actorName: actor.name,
          createdAt: new Date().toISOString(),
        });
        adjustedCount++;
      }
      if (adjustedCount > 0) {
        appendAudit(store, actor, {
          action: "inventory.stock_take_approved",
          entityType: "Inventory",
          entityId: `${adjustedCount} SKUs`,
          reason: note.trim() || "Stock take variance approval",
        });
      }
      return { adjustedCount };
    },
  },

  invoices: {
    async listInvoices(query) {
      await delay(40);
      const store = getMockStore();
      const q = query.search?.trim().toLowerCase() ?? "";
      const f = query.filters ?? {};
      const filtered = store.invoices.filter((inv) => {
        if (f.status && f.status !== "all" && inv.status !== f.status) return false;
        if (!q) return true;
        return (
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.orderNumber.toLowerCase().includes(q) ||
          inv.customerName.toLowerCase().includes(q) ||
          (inv.customerGstin?.toLowerCase().includes(q) ?? false)
        );
      });
      return paginateAndSort(filtered, query, (item, field) => {
        if (field === "totalPaise") return item.totalPaise;
        if (field === "invoiceNumber") return item.invoiceNumber;
        return item.issuedAt;
      });
    },

    async listCreditNotes(query) {
      await delay(40);
      const store = getMockStore();
      const q = query.search?.trim().toLowerCase() ?? "";
      const filtered = store.creditNotes.filter((cn) => {
        if (!q) return true;
        return (
          cn.creditNoteNumber.toLowerCase().includes(q) ||
          cn.invoiceNumber.toLowerCase().includes(q) ||
          cn.orderNumber.toLowerCase().includes(q)
        );
      });
      return paginateAndSort(filtered, query, (item) => item.issuedAt);
    },

    async listDebitNotes() {
      await delay(30);
      return getMockStore().debitNotes;
    },

    async issueCreditNote(invoiceId, amountPaise, reason) {
      await delay(50);
      const { store, actor } = getStoreAndRequire("canManageInvoices");
      if (!reason.trim()) throw new Error("Credit note reason is required.");
      const inv = store.invoices.find((i) => i.id === invoiceId);
      if (!inv) throw new Error("Invoice not found.");
      if (inv.status === "cancelled_by_credit_note") {
        throw new Error("Invoice is already cancelled by a credit note.");
      }
      const alreadyCredited = store.creditNotes
        .filter((c) => c.invoiceId === inv.id)
        .reduce((sum, c) => sum + c.amountPaise, 0);
      assertRefundAllowed(actor.role, amountPaise, inv.totalPaise, alreadyCredited);
      const isIntra = inv.igstPaise === 0;
      const split = computeInclusiveGstSplit(
        amountPaise,
        1200,
        isIntra ? "Karnataka" : "Maharashtra"
      );
      const cn = {
        id: `cn-${Date.now()}`,
        creditNoteNumber: `CN/26-27/${String(store.creditNotes.length + 101).padStart(4, "0")}`,
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        orderNumber: inv.orderNumber,
        reason: reason.trim(),
        amountPaise,
        gstPaise: split.totalGstPaise,
        issuedAt: new Date().toISOString(),
      };
      if (alreadyCredited + amountPaise >= inv.totalPaise) {
        inv.status = "cancelled_by_credit_note";
      }
      store.creditNotes.unshift(cn);
      appendAudit(store, actor, {
        action: "invoice.credit_note_issued",
        entityType: "CreditNote",
        entityId: cn.creditNoteNumber,
        reason: reason.trim(),
        afterSummary: formatRs(amountPaise),
      });
      return cn;
    },

    async issueDebitNote(invoiceId, amountPaise, reason) {
      await delay(50);
      const { store, actor } = getStoreAndRequire("canManageInvoices");
      if (!reason.trim()) throw new Error("Debit note reason is required.");
      const inv = store.invoices.find((i) => i.id === invoiceId);
      if (!inv) throw new Error("Invoice not found.");
      const isIntra = inv.igstPaise === 0;
      const split = computeInclusiveGstSplit(
        amountPaise,
        1200,
        isIntra ? "Karnataka" : "Maharashtra"
      );
      const dn = {
        id: `dn-${Date.now()}`,
        debitNoteNumber: `DN/26-27/${String(store.debitNotes.length + 101).padStart(4, "0")}`,
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        orderNumber: inv.orderNumber,
        reason: reason.trim(),
        amountPaise,
        gstPaise: split.totalGstPaise,
        issuedAt: new Date().toISOString(),
      };
      store.debitNotes.unshift(dn);
      appendAudit(store, actor, {
        action: "invoice.debit_note_issued",
        entityType: "DebitNote",
        entityId: dn.debitNoteNumber,
        reason: reason.trim(),
        afterSummary: formatRs(amountPaise),
      });
      return dn;
    },

    async resendEmail(invoiceId) {
      await delay(40);
      const { store } = getStoreAndRequire("canManageInvoices");
      const inv = store.invoices.find((i) => i.id === invoiceId);
      if (!inv) throw new Error("Invoice not found.");
      return { message: `GST Invoice ${inv.invoiceNumber} emailed to ${inv.customerName}.` };
    },

    async getSignedPdfUrl(invoiceId) {
      await delay(20);
      return `/api/admin/invoices/${invoiceId}/pdf?exp=${Date.now() + 300_000}`;
    },
  },
};
