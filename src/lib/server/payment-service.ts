import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { ROLE_PERMISSIONS, type AdminRole, type OrderStatus, type PaymentStatus } from "@/config/admin";
import { getDb, schema } from "@/db";
import type { AuthUser } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import type { CustomerPublicUser } from "@/lib/customerAuth";
import { assertRefundAllowed } from "@/lib/domain/orders";
import { queueNotification } from "@/lib/notifications";
import type {
  PaginatedQuery,
  PaginatedResult,
  PaymentTransactionRecord,
  RefundRequestRecord,
} from "@/lib/api/types";
import { clearUserCartAfterPayment } from "./cart-service";
import { releaseOrderCouponTx } from "./checkout-service";
import { InventoryServiceError } from "./inventory-math";
import {
  commitReservation,
  releaseReservation,
  reserveStock,
  type DbExecutor,
} from "./inventory-service";
import { recordOrderEventTx } from "./order-events";
import { getWebhookSecret } from "./secret";
import { revalidateStorefrontCatalogue } from "./storefront-revalidate";

export class PaymentServiceError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "PaymentServiceError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface PaymentProviderOrderInput {
  orderNumber: string;
  amountPaise: number;
  currency: string;
  receipt: string;
}

export interface PaymentProviderRefundInput {
  providerTransactionRef: string;
  amountPaise: number;
  reason: string;
  idempotencyKey: string;
}

export interface PaymentProvider {
  readonly name: "sandbox" | "razorpay";
  createOrderIntent(input: PaymentProviderOrderInput): Promise<{
    providerOrderId: string;
    status: string;
  }>;
  verifyWebhookSignature(rawBody: string, signature: string | null): boolean;
  executeRefund(input: PaymentProviderRefundInput): Promise<{
    ok: boolean;
    providerRefundRef?: string;
    failureReason?: string;
  }>;
}

class LocalSandboxPaymentProvider implements PaymentProvider {
  readonly name = "sandbox" as const;

  async createOrderIntent(input: PaymentProviderOrderInput) {
    return {
      providerOrderId: `sbx_ord_${input.orderNumber}_${randomBytes(3).toString("hex").toUpperCase()}`,
      status: "created",
    };
  }

  verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
    const secret = getWebhookSecret();
    if (!secret || !signature) return false;
    const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  async executeRefund(input: PaymentProviderRefundInput) {
    if (isProductionEnv()) {
      return {
        ok: false,
        failureReason: "Sandbox refund execution is strictly forbidden in production.",
      };
    }
    if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
      return {
        ok: false,
        failureReason: "Refund amount must be a positive integer in paise.",
      };
    }
    return {
      ok: true,
      providerRefundRef: `sbx_rfnd_${randomBytes(6).toString("hex").toUpperCase()}`,
    };
  }
}

class RazorpayFutureStubProvider implements PaymentProvider {
  readonly name = "razorpay" as const;

  async createOrderIntent(): Promise<{ providerOrderId: string; status: string }> {
    throw new PaymentServiceError(
      501,
      "PAYMENT_PROVIDER_NOT_CONFIGURED",
      "Live Razorpay payment intents are scheduled for Phase 15 once gateway credentials are provisioned."
    );
  }

  verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET || getWebhookSecret();
    if (!secret || !signature) return false;
    const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  async executeRefund(): Promise<{
    ok: boolean;
    providerRefundRef?: string;
    failureReason?: string;
  }> {
    return {
      ok: false,
      failureReason:
        "Actual financial refund processing is disabled until Phase 15 Razorpay provider integration.",
    };
  }
}

const sandboxProvider = new LocalSandboxPaymentProvider();
const razorpayStubProvider = new RazorpayFutureStubProvider();

function isProductionEnv(): boolean {
  return (process.env.NODE_ENV || "").trim().toLowerCase() === "production";
}

export function getPaymentProvider(options?: {
  allowSandbox?: boolean;
}): PaymentProvider {
  if (isProductionEnv()) {
    return razorpayStubProvider;
  }
  if (options?.allowSandbox === false && process.env.RAZORPAY_KEY_ID) {
    return razorpayStubProvider;
  }
  return sandboxProvider;
}

export async function createPaymentIntentTx(
  tx: DbExecutor,
  params: {
    orderId: string;
    orderNumber: string;
    amountPaise: number;
    method: "upi" | "netbanking" | "card" | "cod";
    idempotencyKey?: string | null;
    expiresAt?: Date | null;
    provider?: "sandbox" | "razorpay";
    metadata?: Record<string, unknown> | null;
  }
) {
  const existingForOrder = await tx
    .select({ attemptNumber: schema.paymentIntents.attemptNumber })
    .from(schema.paymentIntents)
    .where(eq(schema.paymentIntents.orderId, params.orderId));

  const nextAttempt =
    existingForOrder.reduce((max, row) => Math.max(max, row.attemptNumber), 0) + 1;

  const provider = params.provider ?? (isProductionEnv() ? "razorpay" : "sandbox");
  const providerOrderId =
    nextAttempt === 1
      ? `gw_${params.orderNumber}`
      : `gw_${params.orderNumber}_a${nextAttempt}`;

  const [created] = await tx
    .insert(schema.paymentIntents)
    .values({
      orderId: params.orderId,
      provider,
      providerOrderId,
      attemptNumber: nextAttempt,
      amountPaise: params.amountPaise,
      currency: "INR",
      method: params.method,
      status: "created",
      idempotencyKey: params.idempotencyKey ?? null,
      expiresAt: params.expiresAt ?? null,
      metadata: params.metadata ?? null,
    })
    .returning();

  return created;
}

export async function createOrRetryPaymentIntent(params: {
  orderIdOrNumber: string;
  paymentMethod?: "upi" | "netbanking" | "card";
  idempotencyKey?: string;
  sessionCustomer: CustomerPublicUser | null;
  contact?: string;
}) {
  const db = getDb();
  const lookup = params.orderIdOrNumber.trim();
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(lookup);

  const [order] = await db
    .select()
    .from(schema.orders)
    .where(
      isUuid
        ? eq(schema.orders.id, lookup)
        : eq(schema.orders.orderNumber, lookup.toUpperCase())
    )
    .limit(1);

  if (!order) {
    throw new PaymentServiceError(404, "ORDER_NOT_FOUND", "Order not found.");
  }

  const ownsCustomer =
    params.sessionCustomer &&
    (order.customerId === params.sessionCustomer.id ||
      order.customerEmail.toLowerCase() === params.sessionCustomer.email.toLowerCase());
  const cleanContact = params.contact?.trim().toLowerCase() ?? "";
  const emailMatches = cleanContact && order.customerEmail.toLowerCase() === cleanContact;
  const phoneDigits = order.customerPhone.replace(/\D/g, "").slice(-10);
  const contactDigits = cleanContact.replace(/\D/g, "").slice(-10);
  const phoneMatches =
    contactDigits.length >= 10 && phoneDigits.length >= 10 && phoneDigits === contactDigits;

  if (!ownsCustomer && !emailMatches && !phoneMatches) {
    throw new PaymentServiceError(
      403,
      "FORBIDDEN",
      "You are not authorized to initiate payment for this order."
    );
  }

  if (order.paymentStatus === "paid") {
    throw new PaymentServiceError(409, "ALREADY_PAID", "Order has already been paid.");
  }

  if (order.status !== "pending_payment" && order.status !== "payment_failed") {
    throw new PaymentServiceError(
      409,
      "INVALID_ORDER_STATE",
      `Payment cannot be initiated while order status is "${order.status}".`
    );
  }

  if (order.paymentMethod === "cod" && !params.paymentMethod) {
    throw new PaymentServiceError(
      400,
      "COD_NO_GATEWAY_INTENT",
      "Select an online payment method (UPI, card, netbanking) to retry payment."
    );
  }

  if (isProductionEnv()) {
    throw new PaymentServiceError(
      501,
      "PAYMENT_PROVIDER_NOT_CONFIGURED",
      "Live payment gateway intent creation requires Razorpay credentials (Phase 15)."
    );
  }

  const cleanIdem = params.idempotencyKey?.trim();
  if (cleanIdem) {
    const [existingIntent] = await db
      .select()
      .from(schema.paymentIntents)
      .where(
        and(
          eq(schema.paymentIntents.orderId, order.id),
          eq(schema.paymentIntents.idempotencyKey, cleanIdem)
        )
      )
      .limit(1);
    if (existingIntent) {
      return { intent: existingIntent, order, idempotent: true };
    }
  }

  const [settings] = await db
    .select({ reservationMinutes: schema.storeSettings.reservationMinutes })
    .from(schema.storeSettings)
    .where(eq(schema.storeSettings.id, 1))
    .limit(1);
  const ttlMinutes = settings?.reservationMinutes ?? 15;
  const newReservedUntil = new Date(Date.now() + ttlMinutes * 60 * 1000);
  const nextMethod = params.paymentMethod ?? (order.paymentMethod as "upi" | "netbanking" | "card");

  try {
    const outcome = await db.transaction(async (tx) => {
      // If previous attempt failed or expired, verify and re-reserve stock before allowing payment retry
      if (order.status === "payment_failed") {
        const orderItems = await tx
          .select()
          .from(schema.orderItems)
          .where(eq(schema.orderItems.orderId, order.id));
        const variantItems = orderItems
          .filter((i): i is typeof i & { variantId: string } => Boolean(i.variantId))
          .map((i) => ({ variantId: i.variantId, quantity: i.quantity }));

        // Release any leftover expired rows cleanly or create fresh retry reservation key
        if (variantItems.length > 0) {
          await reserveStock(
            variantItems,
            {
              referenceKey: `${order.orderNumber}:retry:${Date.now()}`,
              orderId: order.id,
              ttlMinutes,
              expiresAt: newReservedUntil,
              actorUserId: params.sessionCustomer?.id ?? null,
              note: `Re-reserved stock for payment retry on ${order.orderNumber}`,
            },
            tx
          );
        }
      }

      const [updatedOrder] = await tx
        .update(schema.orders)
        .set({
          status: "pending_payment",
          paymentStatus: "pending",
          paymentMethod: nextMethod,
          reservedUntil: newReservedUntil,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.orders.id, order.id),
            eq(schema.orders.status, order.status)
          )
        )
        .returning();

      if (!updatedOrder) {
        throw new PaymentServiceError(
          409,
          "CONCURRENT_UPDATE",
          "Order state changed concurrently; please refresh."
        );
      }

      const intent = await createPaymentIntentTx(tx, {
        orderId: updatedOrder.id,
        orderNumber: updatedOrder.orderNumber,
        amountPaise: updatedOrder.totalPaise,
        method: nextMethod,
        idempotencyKey: cleanIdem || null,
        expiresAt: newReservedUntil,
        provider: "sandbox",
      });

      await recordOrderEventTx(tx, {
        orderId: updatedOrder.id,
        eventType: "payment.intent_created",
        previousStatus: order.status,
        newStatus: updatedOrder.status,
        customerVisible: true,
        actorUserId: params.sessionCustomer?.id ?? null,
        actorName: params.sessionCustomer?.name ?? order.customerName,
        note: `Payment attempt #${intent.attemptNumber} initiated (${nextMethod.toUpperCase()} · ${intent.providerOrderId})`,
        referenceId: intent.providerOrderId ?? undefined,
      });

      return { intent, order: updatedOrder };
    });

    revalidateStorefrontCatalogue();
    return { ...outcome, idempotent: false };
  } catch (err) {
    if (err instanceof PaymentServiceError) throw err;
    if (err instanceof InventoryServiceError) {
      throw new PaymentServiceError(err.status, err.code, err.message);
    }
    throw err;
  }
}

export async function processPaymentWebhook(params: {
  rawBody: string;
  signature: string | null;
  isSandboxHeader: boolean;
  payload: {
    event: "payment.captured" | "payment.failed";
    orderNumber: string;
    paymentId: string;
    amountPaise?: number;
    currency?: string;
    failureReason?: string;
  };
}) {
  const isProd = isProductionEnv();
  const allowSandbox = !isProd && params.isSandboxHeader;

  if (!allowSandbox && !sandboxProvider.verifyWebhookSignature(params.rawBody, params.signature)) {
    throw new PaymentServiceError(401, "INVALID_SIGNATURE", "Invalid webhook signature");
  }

  await getDb(); // ensure handle exists
  const db = getDb();
  const { event, orderNumber, paymentId, amountPaise, currency, failureReason } =
    params.payload;

  if (currency && currency.toUpperCase() !== "INR") {
    throw new PaymentServiceError(
      400,
      "UNSUPPORTED_CURRENCY",
      "Only INR payments are supported."
    );
  }

  const [order] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.orderNumber, orderNumber))
    .limit(1);

  if (!order) {
    throw new PaymentServiceError(404, "ORDER_NOT_FOUND", "Order not found");
  }

  const eventKey = `${allowSandbox ? "sandbox" : "webhook"}:${event}:${order.orderNumber}:${paymentId}`;
  const payloadHash = createHash("sha256").update(params.rawBody).digest("hex");

  // Persistent webhook replay check
  const [alreadyProcessed] = await db
    .select()
    .from(schema.paymentWebhookEvents)
    .where(eq(schema.paymentWebhookEvents.eventKey, eventKey))
    .limit(1);

  if (alreadyProcessed || order.paymentGatewayRef === paymentId) {
    return { ok: true as const, deduplicated: true, order };
  }

  // Amount integrity check on capture
  if (
    event === "payment.captured" &&
    amountPaise !== undefined &&
    amountPaise !== order.totalPaise
  ) {
    await db.insert(schema.paymentTransactions).values({
      orderId: order.id,
      provider: allowSandbox ? "sandbox" : "razorpay",
      providerTransactionRef: `${paymentId}:mismatch`,
      transactionType: "failure",
      paymentMethod: order.paymentMethod,
      status: "failed",
      amountPaise,
      currency: "INR",
      failureReason: `Amount mismatch: expected ${order.totalPaise}, got ${amountPaise}`,
      rawEventId: eventKey,
      processedAt: new Date(),
    }).onConflictDoNothing();

    throw new PaymentServiceError(
      400,
      "AMOUNT_MISMATCH",
      "Captured amount mismatch against server order total."
    );
  }

  const items = await db
    .select()
    .from(schema.orderItems)
    .where(eq(schema.orderItems.orderId, order.id));

  if (event === "payment.captured") {
    // Normal pending_payment -> paid capture
    if (order.paymentStatus === "paid") {
      await db
        .insert(schema.paymentWebhookEvents)
        .values({
          provider: allowSandbox ? "sandbox" : "razorpay",
          eventKey,
          eventType: event,
          payloadHash,
          orderId: order.id,
          status: "ignored_out_of_order",
        })
        .onConflictDoNothing();
      return { ok: true as const, deduplicated: true, order };
    }

    const [settings] = await db
      .select()
      .from(schema.storeSettings)
      .where(eq(schema.storeSettings.id, 1))
      .limit(1);

    const billingSyncStatus =
      settings?.billingMode === "case_b_allocated" ? "manual_pending" : "pending";

    // Handle late capture racing against cancellation or post-expiry failure
    if (order.status === "cancelled" || order.status === "payment_failed") {
      const reconOrder = await db.transaction(async (tx) => {
        const [hookInsert] = await tx
          .insert(schema.paymentWebhookEvents)
          .values({
            provider: allowSandbox ? "sandbox" : "razorpay",
            eventKey,
            eventType: event,
            payloadHash,
            orderId: order.id,
            status: "reconciliation_required",
          })
          .onConflictDoNothing()
          .returning();

        if (!hookInsert) return null;

        const [claimed] = await tx
          .update(schema.orders)
          .set({
            paymentStatus: "paid",
            paymentGatewayRef: paymentId,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.orders.id, order.id),
              eq(schema.orders.status, order.status),
              eq(schema.orders.paymentStatus, order.paymentStatus)
            )
          )
          .returning();

        if (!claimed) return null;

        await tx
          .insert(schema.paymentTransactions)
          .values({
            orderId: order.id,
            provider: allowSandbox ? "sandbox" : "razorpay",
            providerTransactionRef: paymentId,
            idempotencyKey: eventKey,
            transactionType: "reconciliation",
            paymentMethod: order.paymentMethod,
            status: "requires_action",
            amountPaise: order.totalPaise,
            currency: "INR",
            failureReason: `Late payment capture received after order became "${order.status}" — refund reconciliation queued.`,
            rawEventId: eventKey,
            processedAt: new Date(),
          })
          .onConflictDoNothing();

        await tx
          .insert(schema.refundRequests)
          .values({
            orderId: order.id,
            sourceType: "late_capture_reconciliation",
            reason: `Automatic reconciliation: payment (${paymentId}) captured after order became ${order.status}.`,
            amountPaise: order.totalPaise,
            gstPaise: order.gstPaise,
            status: "pending_refund",
            provider: allowSandbox ? "sandbox" : "razorpay",
            idempotencyKey: `recon:${order.id}:${paymentId}`,
          })
          .onConflictDoNothing();

        if (order.status === "cancelled") {
          await tx
            .update(schema.orderCancellations)
            .set({
              refundRequired: true,
              refundAmountPaise: order.totalPaise,
              refundStatus: "pending_refund",
              updatedAt: new Date(),
            })
            .where(eq(schema.orderCancellations.orderId, order.id));
        }

        await recordOrderEventTx(tx, {
          orderId: order.id,
          eventType: "payment.late_capture_reconciliation",
          previousStatus: order.status,
          newStatus: order.status,
          customerVisible: true,
          actorName: "Payment Gateway",
          note: `Late payment capture (${paymentId}) received after "${order.status}"; stock NOT re-deducted and refund queued for reconciliation.`,
          referenceId: paymentId,
        });

        return claimed;
      });

      if (!reconOrder) {
        return { ok: true as const, deduplicated: true, order };
      }

      await recordAuditLog({
        actor: null,
        action: "webhook.late_capture_reconciliation",
        entityType: "order",
        entityId: order.id,
        afterData: { orderNumber: order.orderNumber, paymentId, status: order.status },
      });

      return { ok: true as const, reconciliationRequired: true, order: reconOrder };
    }

    if (order.status !== "pending_payment") {
      throw new PaymentServiceError(
        409,
        "ORDER_NOT_AWAITING_PAYMENT",
        "Order is no longer awaiting payment."
      );
    }

    // Standard capture: commit active reservations inside the transaction
    let updatedOrder: typeof schema.orders.$inferSelect | null;
    try {
      updatedOrder = await db.transaction(async (tx) => {
        const [hookInsert] = await tx
          .insert(schema.paymentWebhookEvents)
          .values({
            provider: allowSandbox ? "sandbox" : "razorpay",
            eventKey,
            eventType: event,
            payloadHash,
            orderId: order.id,
            status: "processed",
          })
          .onConflictDoNothing()
          .returning();

        if (!hookInsert) return null;

        const [claimed] = await tx
          .update(schema.orders)
          .set({
            status: "paid",
            paymentStatus: "paid",
            paymentGatewayRef: paymentId,
            billingSyncStatus,
            reservedUntil: null,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.orders.id, order.id),
              eq(schema.orders.status, "pending_payment")
            )
          )
          .returning();

        if (!claimed) return null;

        await commitReservation(
          {
            referenceKey: order.orderNumber,
            orderId: order.id,
            legacyItems: items
              .filter((i): i is typeof i & { variantId: string } => Boolean(i.variantId))
              .map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
            note: `Payment captured (${paymentId})`,
          },
          tx
        );

        const [latestIntent] = await tx
          .select()
          .from(schema.paymentIntents)
          .where(eq(schema.paymentIntents.orderId, order.id))
          .orderBy(desc(schema.paymentIntents.attemptNumber))
          .limit(1);

        if (latestIntent) {
          await tx
            .update(schema.paymentIntents)
            .set({ status: "captured", updatedAt: new Date() })
            .where(eq(schema.paymentIntents.id, latestIntent.id));
        }

        await tx
          .insert(schema.paymentTransactions)
          .values({
            orderId: order.id,
            paymentIntentId: latestIntent?.id ?? null,
            provider: allowSandbox ? "sandbox" : "razorpay",
            providerTransactionRef: paymentId,
            idempotencyKey: eventKey,
            transactionType: "capture",
            paymentMethod: order.paymentMethod,
            status: "succeeded",
            amountPaise: order.totalPaise,
            currency: "INR",
            rawEventId: eventKey,
            processedAt: new Date(),
          })
          .onConflictDoNothing();

        await recordOrderEventTx(tx, {
          orderId: order.id,
          eventType: "payment.captured",
          previousStatus: "pending_payment",
          newStatus: "paid",
          customerVisible: true,
          actorName: "Payment Gateway",
          note: `Payment verified and captured (${paymentId})`,
          referenceId: paymentId,
        });

        return claimed;
      });
    } catch (err) {
      if (err instanceof InventoryServiceError) {
        throw new PaymentServiceError(err.status, err.code, err.message);
      }
      throw err;
    }

    if (!updatedOrder) {
      // Check if concurrently captured already
      const [latest] = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, order.id))
        .limit(1);
      if (latest?.paymentStatus === "paid") {
        return { ok: true as const, deduplicated: true, order: latest };
      }
      throw new PaymentServiceError(
        409,
        "CONCURRENT_UPDATE",
        "Order state changed concurrently."
      );
    }

    revalidateStorefrontCatalogue();

    if (updatedOrder.customerId) {
      await clearUserCartAfterPayment(updatedOrder.customerId);
    }

    await queueNotification({
      orderId: order.id,
      channel: "email",
      recipient: order.customerEmail,
      eventType: "payment_confirmed",
      subject: `Payment confirmed for ${order.orderNumber}`,
      body: `We received your payment (${paymentId}) of ₹${Math.round(
        order.totalPaise / 100
      ).toLocaleString("en-IN")}. Your gear is queued for packing.`,
      dedupeKey: `payment_confirmed:${order.id}:email`,
    });

    await queueNotification({
      orderId: order.id,
      channel: "whatsapp",
      recipient: order.customerPhone,
      eventType: "payment_confirmed",
      subject: `Feathers Badminton · Order ${order.orderNumber} Confirmed`,
      body: `Order ${order.orderNumber} confirmed! We will send tracking as soon as it dispatches.`,
      dedupeKey: `payment_confirmed:${order.id}:whatsapp`,
    });

    await recordAuditLog({
      actor: null,
      action: "webhook.payment_captured",
      entityType: "order",
      entityId: order.id,
      afterData: { orderNumber: order.orderNumber, paymentId },
    });

    return { ok: true as const, order: updatedOrder };
  }

  // payment.failed
  // Out-of-order guard: if order is already paid, NEVER downgrade!
  if (order.paymentStatus === "paid") {
    await db
      .insert(schema.paymentWebhookEvents)
      .values({
        provider: allowSandbox ? "sandbox" : "razorpay",
        eventKey,
        eventType: event,
        payloadHash,
        orderId: order.id,
        status: "ignored_out_of_order",
      })
      .onConflictDoNothing();
    return { ok: true as const, ignoredOutOfOrder: true, order };
  }

  if (order.status === "payment_failed") {
    return { ok: true as const, deduplicated: true, order };
  }

  if (order.status !== "pending_payment") {
    throw new PaymentServiceError(
      409,
      "INVALID_ORDER_STATE",
      "Cannot mark non-pending order as payment_failed."
    );
  }

  let failedOrder: typeof schema.orders.$inferSelect | null;
  try {
    failedOrder = await db.transaction(async (tx) => {
      const [hookInsert] = await tx
        .insert(schema.paymentWebhookEvents)
        .values({
          provider: allowSandbox ? "sandbox" : "razorpay",
          eventKey,
          eventType: event,
          payloadHash,
          orderId: order.id,
          status: "processed",
        })
        .onConflictDoNothing()
        .returning();

      if (!hookInsert) return null;

      const [claimed] = await tx
        .update(schema.orders)
        .set({
          status: "payment_failed",
          paymentStatus: "failed",
          paymentGatewayRef: paymentId,
          reservedUntil: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.orders.id, order.id),
            eq(schema.orders.status, "pending_payment")
          )
        )
        .returning();

      if (!claimed) return null;

      await releaseReservation(
        {
          referenceKey: order.orderNumber,
          orderId: order.id,
          legacyItems: items
            .filter((i): i is typeof i & { variantId: string } => Boolean(i.variantId))
            .map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
          targetStatus: "released",
          movementReason: "checkout_release",
          note: `Payment failed (${paymentId}) — reservation released`,
        },
        tx
      );

      await releaseOrderCouponTx(tx, order.id);

      const [latestIntent] = await tx
        .select()
        .from(schema.paymentIntents)
        .where(eq(schema.paymentIntents.orderId, order.id))
        .orderBy(desc(schema.paymentIntents.attemptNumber))
        .limit(1);

      if (latestIntent) {
        await tx
          .update(schema.paymentIntents)
          .set({ status: "failed", updatedAt: new Date() })
          .where(eq(schema.paymentIntents.id, latestIntent.id));
      }

      await tx
        .insert(schema.paymentTransactions)
        .values({
          orderId: order.id,
          paymentIntentId: latestIntent?.id ?? null,
          provider: allowSandbox ? "sandbox" : "razorpay",
          providerTransactionRef: paymentId,
          idempotencyKey: eventKey,
          transactionType: "failure",
          paymentMethod: order.paymentMethod,
          status: "failed",
          amountPaise: order.totalPaise,
          currency: "INR",
          failureReason: failureReason?.trim() || "Payment failed or declined by issuer",
          rawEventId: eventKey,
          processedAt: new Date(),
        })
        .onConflictDoNothing();

      await recordOrderEventTx(tx, {
        orderId: order.id,
        eventType: "payment.failed",
        previousStatus: "pending_payment",
        newStatus: "payment_failed",
        customerVisible: true,
        actorName: "Payment Gateway",
        note: `Payment failed (${paymentId}) — stock reservation released`,
        referenceId: paymentId,
      });

      return claimed;
    });
  } catch (err) {
    if (err instanceof InventoryServiceError) {
      throw new PaymentServiceError(err.status, err.code, err.message);
    }
    throw err;
  }

  if (!failedOrder) {
    return { ok: true as const, deduplicated: true, order };
  }

  revalidateStorefrontCatalogue();

  await queueNotification({
    orderId: order.id,
    channel: "email",
    recipient: order.customerEmail,
    eventType: "payment_failed",
    subject: `Payment failed for ${order.orderNumber}`,
    body: `Your payment attempt for order ${order.orderNumber} did not complete. Your stock reservation has been released; retry payment from your account or checkout.`,
    dedupeKey: `payment_failed:${order.id}:email`,
  });

  await recordAuditLog({
    actor: null,
    action: "webhook.payment_failed",
    entityType: "order",
    entityId: order.id,
    afterData: { orderNumber: order.orderNumber, paymentId },
  });

  return { ok: true as const, order: failedOrder };
}

export async function recordCodCollectionTransactionTx(
  tx: DbExecutor,
  params: {
    orderId: string;
    amountPaise: number;
    reference: string;
    actorUserId: string;
  }
) {
  await tx
    .insert(schema.paymentTransactions)
    .values({
      orderId: params.orderId,
      provider: "cod",
      providerTransactionRef: params.reference,
      idempotencyKey: `cod:${params.orderId}`,
      transactionType: "cod_collection",
      paymentMethod: "cod",
      status: "succeeded",
      amountPaise: params.amountPaise,
      currency: "INR",
      actorUserId: params.actorUserId,
      processedAt: new Date(),
    })
    .onConflictDoNothing();
}

export async function authorizeAndExecuteRefund(params: {
  actor: Pick<AuthUser, "id" | "name" | "email" | "role">;
  orderId: string;
  refundRequestId?: string;
  returnRequestId?: string;
  cancellationId?: string;
  sourceType?:
    | "cancellation"
    | "return"
    | "late_capture_reconciliation"
    | "manual_adjustment";
  amountPaise: number;
  reason: string;
  idempotencyKey?: string;
  sandboxApprove?: boolean;
  simulateFailure?: boolean;
  externalTx?: DbExecutor;
}) {
  const role = params.actor.role as AdminRole;
  const perms = ROLE_PERMISSIONS[role];
  if (!perms?.canRefund) {
    throw new PaymentServiceError(
      403,
      "FORBIDDEN",
      `Role "${perms?.label ?? params.actor.role}" is not permitted to authorize refunds.`
    );
  }
  if (perms.maxRefundPaise !== null && params.amountPaise > perms.maxRefundPaise) {
    throw new PaymentServiceError(
      403,
      "REFUND_LIMIT_EXCEEDED",
      `Refund amount exceeds role limit of ₹${Math.round(perms.maxRefundPaise / 100)}.`
    );
  }

  const cleanReason = params.reason.trim();
  if (cleanReason.length < 2) {
    throw new PaymentServiceError(400, "INVALID_REASON", "Refund reason is required.");
  }

  const isProd = isProductionEnv();
  if (isProd) {
    throw new PaymentServiceError(
      501,
      "ACTUAL_REFUND_DISABLED_UNTIL_PHASE_15",
      "Actual financial refund processing is disabled until Phase 15 Razorpay provider integration."
    );
  }
  if (!params.sandboxApprove) {
    throw new PaymentServiceError(
      501,
      "PROVIDER_CONFIRMATION_REQUIRED",
      "Refunds require verified payment provider confirmation (use sandboxApprove in local non-production testing)."
    );
  }

  const db = getDb();
  const runTx = async <T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> =>
    params.externalTx ? fn(params.externalTx) : db.transaction(fn);

  const outcome = await runTx(async (tx) => {
    const [order] = await tx
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, params.orderId))
      .limit(1);

    if (!order) {
      throw new PaymentServiceError(404, "ORDER_NOT_FOUND", "Order not found.");
    }

    if (
      order.paymentStatus !== "paid" &&
      order.paymentStatus !== "partially_refunded"
    ) {
      throw new PaymentServiceError(
        409,
        "ORDER_NOT_REFUNDABLE",
        `Order payment status is "${order.paymentStatus}" and cannot be refunded.`
      );
    }

    const capturedRows = await tx
      .select({
        amountPaise: schema.paymentTransactions.amountPaise,
        status: schema.paymentTransactions.status,
        transactionType: schema.paymentTransactions.transactionType,
      })
      .from(schema.paymentTransactions)
      .where(eq(schema.paymentTransactions.orderId, order.id));

    const ledgerCapturedPaise = capturedRows
      .filter(
        (t) =>
          (t.transactionType === "capture" ||
            t.transactionType === "cod_collection" ||
            t.transactionType === "reconciliation") &&
          (t.status === "succeeded" || t.status === "requires_action")
      )
      .reduce((sum, t) => sum + t.amountPaise, 0);

    const maxRefundableBasePaise =
      ledgerCapturedPaise > 0
        ? Math.min(order.totalPaise, ledgerCapturedPaise)
        : order.totalPaise;

    try {
      assertRefundAllowed(
        role,
        params.amountPaise,
        maxRefundableBasePaise,
        order.refundedPaise
      );
    } catch (err) {
      throw new PaymentServiceError(
        409,
        "REFUND_LIMIT_EXCEEDED",
        (err as Error).message
      );
    }

    // Idempotency guard
    const idemKey = params.idempotencyKey?.trim() || null;
    if (idemKey) {
      const [existingReq] = await tx
        .select()
        .from(schema.refundRequests)
        .where(eq(schema.refundRequests.idempotencyKey, idemKey))
        .limit(1);
      if (existingReq && existingReq.status === "refunded") {
        return {
          deduplicated: true,
          refundRequest: existingReq,
          order,
        };
      }
    }

    // Find or create linked refund_requests row
    let refundReqRow: typeof schema.refundRequests.$inferSelect | undefined;
    if (params.refundRequestId) {
      const [r] = await tx
        .select()
        .from(schema.refundRequests)
        .where(eq(schema.refundRequests.id, params.refundRequestId))
        .limit(1);
      refundReqRow = r;
    }

    if (!refundReqRow) {
      const ratioGst =
        order.totalPaise > 0
          ? Math.round((order.gstPaise * params.amountPaise) / order.totalPaise)
          : 0;
      const [insertedReq] = await tx
        .insert(schema.refundRequests)
        .values({
          orderId: order.id,
          returnRequestId: params.returnRequestId ?? null,
          cancellationId: params.cancellationId ?? null,
          sourceType: params.sourceType ?? "manual_adjustment",
          reason: cleanReason,
          amountPaise: params.amountPaise,
          gstPaise: ratioGst,
          status: "processing",
          provider: "sandbox",
          idempotencyKey: idemKey,
          requestedByUserId: params.actor.id,
          authorizedByUserId: params.actor.id,
        })
        .returning();
      refundReqRow = insertedReq;
    }

    if (refundReqRow.status === "refunded") {
      return { deduplicated: true, refundRequest: refundReqRow, order };
    }

    // Execute via provider adapter
    const providerRes: {
      ok: boolean;
      providerRefundRef?: string;
      failureReason?: string;
    } = params.simulateFailure
      ? { ok: false, failureReason: "Simulated provider refund gateway failure" }
      : await sandboxProvider.executeRefund({
          providerTransactionRef: order.paymentGatewayRef ?? order.orderNumber,
          amountPaise: params.amountPaise,
          reason: cleanReason,
          idempotencyKey: idemKey ?? refundReqRow.id,
        });

    const now = new Date();
    if (!providerRes.ok || !providerRes.providerRefundRef) {
      const [failedReq] = await tx
        .update(schema.refundRequests)
        .set({
          status: "failed",
          failureReason: providerRes.failureReason ?? "Provider refund failed",
          authorizedByUserId: params.actor.id,
          updatedAt: now,
        })
        .where(eq(schema.refundRequests.id, refundReqRow.id))
        .returning();

      await tx.insert(schema.paymentTransactions).values({
        orderId: order.id,
        provider: "sandbox",
        providerTransactionRef: `rfnd_fail_${randomBytes(5).toString("hex")}`,
        transactionType: "refund",
        paymentMethod: order.paymentMethod,
        status: "failed",
        amountPaise: params.amountPaise,
        refundAmountPaise: 0,
        currency: "INR",
        failureReason: providerRes.failureReason ?? "Refund failed",
        actorUserId: params.actor.id,
        processedAt: now,
      });

      await recordOrderEventTx(tx, {
        orderId: order.id,
        eventType: "refund.failed",
        previousStatus: order.status,
        newStatus: order.status,
        customerVisible: false,
        actorUserId: params.actor.id,
        actorName: params.actor.name,
        note: `Refund attempt failed (${params.amountPaise} paise): ${providerRes.failureReason}`,
        referenceId: failedReq.id,
      });

      return { deduplicated: false, failed: true, refundRequest: failedReq, order };
    }

    // Atomic over-refund guard at DB row level: prevents parallel refunds from exceeding captured total
    const [updatedOrder] = await tx
      .update(schema.orders)
      .set({
        refundedPaise: sql`${schema.orders.refundedPaise} + ${params.amountPaise}`,
        paymentStatus: sql`CASE WHEN ${schema.orders.refundedPaise} + ${params.amountPaise} >= ${maxRefundableBasePaise} THEN 'refunded'::payment_status ELSE 'partially_refunded'::payment_status END`,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.orders.id, order.id),
          sql`${schema.orders.paymentStatus} IN ('paid', 'partially_refunded')`,
          sql`${schema.orders.refundedPaise} + ${params.amountPaise} <= ${maxRefundableBasePaise}`
        )
      )
      .returning();

    if (!updatedOrder) {
      throw new PaymentServiceError(
        409,
        "CONCURRENT_REFUND_LIMIT_EXCEEDED",
        "Cumulative refund limit exceeded or order updated concurrently."
      );
    }

    const [succeededReq] = await tx
      .update(schema.refundRequests)
      .set({
        status: "refunded",
        providerRefundRef: providerRes.providerRefundRef,
        failureReason: null,
        authorizedByUserId: params.actor.id,
        processedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.refundRequests.id, refundReqRow.id))
      .returning();

    await tx.insert(schema.paymentTransactions).values({
      orderId: order.id,
      provider: "sandbox",
      providerTransactionRef: providerRes.providerRefundRef,
      idempotencyKey: idemKey ? `tx:${idemKey}` : null,
      transactionType: "refund",
      paymentMethod: order.paymentMethod,
      status: "succeeded",
      amountPaise: params.amountPaise,
      refundAmountPaise: params.amountPaise,
      currency: "INR",
      actorUserId: params.actor.id,
      processedAt: now,
    });

    if (params.cancellationId || succeededReq.cancellationId) {
      const cId = params.cancellationId ?? succeededReq.cancellationId!;
      await tx
        .update(schema.orderCancellations)
        .set({
          refundStatus: updatedOrder.paymentStatus === "refunded" ? "refunded" : "partially_refunded",
          updatedAt: now,
        })
        .where(eq(schema.orderCancellations.id, cId));
    }

    if (params.returnRequestId || succeededReq.returnRequestId) {
      const rId = params.returnRequestId ?? succeededReq.returnRequestId!;
      await tx
        .update(schema.returnRequests)
        .set({
          refundedPaise: sql`${schema.returnRequests.refundedPaise} + ${params.amountPaise}`,
          refundStatus: "refunded",
          updatedAt: now,
        })
        .where(eq(schema.returnRequests.id, rId));
    }

    await recordOrderEventTx(tx, {
      orderId: order.id,
      eventType: "refund.succeeded",
      previousStatus: order.status,
      newStatus: order.status,
      customerVisible: true,
      actorUserId: params.actor.id,
      actorName: params.actor.name,
      note: `Refund processed (${providerRes.providerRefundRef}) for ₹${(params.amountPaise / 100).toFixed(2)}: ${cleanReason}`,
      referenceId: providerRes.providerRefundRef,
    });

    return {
      deduplicated: false,
      failed: false,
      refundRequest: succeededReq,
      order: updatedOrder,
    };
  });

  if (!outcome.deduplicated && !outcome.failed) {
    await recordAuditLog({
      actor: params.actor,
      action: "payment.refund_processed",
      entityType: "order",
      entityId: params.orderId,
      afterData: {
        amountPaise: params.amountPaise,
        refundRequestId: outcome.refundRequest.id,
        providerRefundRef: outcome.refundRequest.providerRefundRef,
        paymentStatus: outcome.order.paymentStatus,
      },
      tx: params.externalTx,
    });
  }

  return outcome;
}

export async function listAdminPaymentTransactions(
  query: PaginatedQuery
): Promise<{
  transactions: PaginatedResult<PaymentTransactionRecord>;
  refundRequests: RefundRequestRecord[];
  summary: {
    capturedCount: number;
    capturedPaise: number;
    pendingCount: number;
    failedCount: number;
    refundRequiredCount: number;
    refundRequiredPaise: number;
    refundedPaise: number;
    reconciliationCount: number;
    codPendingCount: number;
  };
}> {
  const db = getDb();
  const [txRows, orderRows, refundReqRows] = await Promise.all([
    db
      .select()
      .from(schema.paymentTransactions)
      .orderBy(desc(schema.paymentTransactions.createdAt)),
    db.select().from(schema.orders).orderBy(desc(schema.orders.createdAt)),
    db
      .select()
      .from(schema.refundRequests)
      .orderBy(desc(schema.refundRequests.createdAt)),
  ]);

  const orderMap = new Map(orderRows.map((o) => [o.id, o]));

  const dtos: PaymentTransactionRecord[] = txRows.map((t) => {
    const ord = orderMap.get(t.orderId);
    return {
      id: t.id,
      orderId: t.orderId,
      orderNumber: ord?.orderNumber ?? "UNKNOWN",
      customerName: ord?.customerName ?? "Customer",
      customerEmail: ord?.customerEmail ?? "",
      orderStatus: (ord?.status ?? "pending_payment") as OrderStatus,
      orderPaymentStatus: (ord?.paymentStatus ?? "pending") as PaymentStatus,
      paymentIntentId: t.paymentIntentId,
      provider: t.provider,
      providerTransactionRef: t.providerTransactionRef,
      transactionType: t.transactionType,
      paymentMethod: t.paymentMethod,
      status: t.status,
      amountPaise: t.amountPaise,
      refundAmountPaise: t.refundAmountPaise,
      currency: t.currency,
      failureReason: t.failureReason,
      processedAt: t.processedAt?.toISOString() ?? null,
      createdAt: t.createdAt.toISOString(),
    };
  });

  const q = query.search?.trim().toLowerCase() ?? "";
  const f = query.filters ?? {};
  const filtered = dtos.filter((item) => {
    if (f.status && f.status !== "all" && item.status !== f.status) return false;
    if (
      f.transactionType &&
      f.transactionType !== "all" &&
      item.transactionType !== f.transactionType
    ) {
      return false;
    }
    if (
      f.paymentMethod &&
      f.paymentMethod !== "all" &&
      item.paymentMethod !== f.paymentMethod
    ) {
      return false;
    }
    if (f.view === "reconciliation" && item.transactionType !== "reconciliation") {
      return false;
    }
    if (f.view === "failed" && item.status !== "failed") return false;
    if (f.view === "successful" && item.status !== "succeeded") return false;
    if (f.view === "cod" && item.paymentMethod !== "cod") return false;
    if (!q) return true;
    return (
      item.orderNumber.toLowerCase().includes(q) ||
      item.customerName.toLowerCase().includes(q) ||
      item.customerEmail.toLowerCase().includes(q) ||
      (item.providerTransactionRef?.toLowerCase().includes(q) ?? false)
    );
  });

  const page = Math.max(1, query.page || 1);
  const pageSize = Math.min(150, Math.max(1, query.pageSize || 20));
  const offset = (page - 1) * pageSize;
  const pageItems = filtered.slice(offset, offset + pageSize);

  const refundRequests: RefundRequestRecord[] = refundReqRows.map((r) => ({
    id: r.id,
    orderId: r.orderId,
    orderNumber: orderMap.get(r.orderId)?.orderNumber ?? "UNKNOWN",
    returnRequestId: r.returnRequestId,
    cancellationId: r.cancellationId,
    sourceType: r.sourceType,
    reason: r.reason,
    amountPaise: r.amountPaise,
    gstPaise: r.gstPaise,
    status: r.status,
    provider: r.provider,
    providerRefundRef: r.providerRefundRef,
    failureReason: r.failureReason,
    processedAt: r.processedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  }));

  const capturedRows = dtos.filter(
    (t) =>
      (t.transactionType === "capture" || t.transactionType === "cod_collection") &&
      t.status === "succeeded"
  );
  const pendingRefunds = refundRequests.filter(
    (r) => r.status === "pending_refund" || r.status === "approved" || r.status === "processing"
  );

  return {
    transactions: {
      items: pageItems,
      total: filtered.length,
      nextCursor: offset + pageItems.length < filtered.length ? page + 1 : null,
    },
    refundRequests,
    summary: {
      capturedCount: capturedRows.length,
      capturedPaise: capturedRows.reduce((s, r) => s + r.amountPaise, 0),
      pendingCount: orderRows.filter((o) => o.paymentStatus === "pending").length,
      failedCount: dtos.filter((t) => t.status === "failed").length,
      refundRequiredCount: pendingRefunds.length,
      refundRequiredPaise: pendingRefunds.reduce((s, r) => s + r.amountPaise, 0),
      refundedPaise: dtos
        .filter((t) => t.transactionType === "refund" && t.status === "succeeded")
        .reduce((s, r) => s + r.refundAmountPaise, 0),
      reconciliationCount: dtos.filter(
        (t) => t.transactionType === "reconciliation" && t.status === "requires_action"
      ).length,
      codPendingCount: orderRows.filter(
        (o) =>
          o.paymentMethod === "cod" &&
          o.paymentStatus === "pending" &&
          o.status !== "cancelled" &&
          o.status !== "payment_failed"
      ).length,
    },
  };
}

export async function getAdminOrderPaymentDetail(orderId: string) {
  const db = getDb();
  const [order] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.id, orderId))
    .limit(1);
  if (!order) return null;

  const [intents, transactions, refunds] = await Promise.all([
    db
      .select()
      .from(schema.paymentIntents)
      .where(eq(schema.paymentIntents.orderId, orderId))
      .orderBy(desc(schema.paymentIntents.attemptNumber)),
    db
      .select()
      .from(schema.paymentTransactions)
      .where(eq(schema.paymentTransactions.orderId, orderId))
      .orderBy(desc(schema.paymentTransactions.createdAt)),
    db
      .select()
      .from(schema.refundRequests)
      .where(eq(schema.refundRequests.orderId, orderId))
      .orderBy(desc(schema.refundRequests.createdAt)),
  ]);

  return { order, intents, transactions, refunds };
}
