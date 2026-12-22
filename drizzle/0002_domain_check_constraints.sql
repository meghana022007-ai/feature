-- Phase 2: Database-level domain invariant CHECK constraints (idempotent)
-- Enforces non-negative stock/prices and online allocation <= physical stock invariants inside PostgreSQL.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_variants_physical_stock_nonneg') THEN
    ALTER TABLE "product_variants"
      ADD CONSTRAINT "product_variants_physical_stock_nonneg" CHECK ("physical_stock" >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_variants_online_alloc_nonneg') THEN
    ALTER TABLE "product_variants"
      ADD CONSTRAINT "product_variants_online_alloc_nonneg" CHECK ("online_allocation" >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_variants_reserved_stock_nonneg') THEN
    ALTER TABLE "product_variants"
      ADD CONSTRAINT "product_variants_reserved_stock_nonneg" CHECK ("reserved_stock" >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_variants_safety_buffer_nonneg') THEN
    ALTER TABLE "product_variants"
      ADD CONSTRAINT "product_variants_safety_buffer_nonneg" CHECK ("safety_buffer" >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_variants_alloc_lte_physical') THEN
    ALTER TABLE "product_variants"
      ADD CONSTRAINT "product_variants_alloc_lte_physical" CHECK ("online_allocation" <= "physical_stock");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_variants_reserved_lte_alloc') THEN
    ALTER TABLE "product_variants"
      ADD CONSTRAINT "product_variants_reserved_lte_alloc" CHECK ("reserved_stock" <= "online_allocation");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_variants_price_nonneg') THEN
    ALTER TABLE "product_variants"
      ADD CONSTRAINT "product_variants_price_nonneg" CHECK ("price_paise" >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_price_nonneg') THEN
    ALTER TABLE "products"
      ADD CONSTRAINT "products_price_nonneg" CHECK ("price_paise" >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_total_nonneg') THEN
    ALTER TABLE "orders"
      ADD CONSTRAINT "orders_total_nonneg" CHECK ("total_paise" >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_subtotal_nonneg') THEN
    ALTER TABLE "orders"
      ADD CONSTRAINT "orders_subtotal_nonneg" CHECK ("subtotal_paise" >= 0);
  END IF;
END $$;
