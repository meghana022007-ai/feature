import { and, count, eq, isNull } from "drizzle-orm";
import { PRODUCTS } from "@/data/products";
import { hashPassword } from "@/lib/password";
import { getDbDriver, getDbState, resetCorruptedPgliteState, schema } from "./index";

const BOOTSTRAP_SQL = `
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('owner', 'manager', 'staff', 'viewer', 'customer');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE product_status AS ENUM ('draft', 'published', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE order_status AS ENUM (
    'pending_payment', 'payment_failed', 'placed', 'paid', 'confirmed',
    'processing', 'invoiced', 'packed', 'ready_for_dispatch',
    'shipped', 'out_for_delivery', 'delivered', 'cancelled',
    'return_requested', 'returned'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'placed';
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'confirmed';
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'processing';
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'ready_for_dispatch';
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'out_for_delivery';
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'returned';

DO $$ BEGIN
  CREATE TYPE payment_method AS ENUM ('upi', 'netbanking', 'card', 'cod');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE payment_status AS ENUM ('pending', 'paid', 'failed', 'partially_refunded', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE payment_status ADD VALUE IF NOT EXISTS 'partially_refunded';

DO $$ BEGIN
  CREATE TYPE billing_mode AS ENUM (
    'case_a_api', 'case_a_file', 'case_b_allocated', 'case_c_builtin'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE billing_sync_status AS ENUM (
    'not_applicable', 'pending', 'synced', 'failed', 'manual_pending'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE stock_movement_reason AS ENUM (
    'initial_seed', 'admin_adjustment', 'stock_received', 'count_correction',
    'allocation_change', 'damage', 'loss', 'supplier_return', 'safety_buffer_change',
    'checkout_reserve', 'checkout_release', 'order_commit', 'order_cancellation',
    'return_restock', 'billing_sync'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE stock_movement_reason ADD VALUE IF NOT EXISTS 'stock_received';
ALTER TYPE stock_movement_reason ADD VALUE IF NOT EXISTS 'count_correction';
ALTER TYPE stock_movement_reason ADD VALUE IF NOT EXISTS 'allocation_change';
ALTER TYPE stock_movement_reason ADD VALUE IF NOT EXISTS 'damage';
ALTER TYPE stock_movement_reason ADD VALUE IF NOT EXISTS 'loss';
ALTER TYPE stock_movement_reason ADD VALUE IF NOT EXISTS 'supplier_return';
ALTER TYPE stock_movement_reason ADD VALUE IF NOT EXISTS 'safety_buffer_change';
ALTER TYPE stock_movement_reason ADD VALUE IF NOT EXISTS 'order_cancellation';

DO $$ BEGIN
  CREATE TYPE reservation_status AS ENUM (
    'active', 'committed', 'released', 'expired'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE discount_type AS ENUM ('percent', 'flat', 'free_shipping');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE discount_type ADD VALUE IF NOT EXISTS 'free_shipping';

DO $$ BEGIN
  CREATE TYPE return_status AS ENUM (
    'requested', 'approved', 'pickup_scheduled', 'received', 'inspected', 'completed', 'rejected', 'refunded_restocked'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE return_status ADD VALUE IF NOT EXISTS 'pickup_scheduled';
ALTER TYPE return_status ADD VALUE IF NOT EXISTS 'received';
ALTER TYPE return_status ADD VALUE IF NOT EXISTS 'inspected';
ALTER TYPE return_status ADD VALUE IF NOT EXISTS 'completed';

DO $$ BEGIN
  CREATE TYPE notification_channel AS ENUM ('email', 'sms', 'whatsapp');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE notification_status AS ENUM ('queued', 'sent', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE review_status AS ENUM ('pending', 'approved', 'rejected', 'hidden');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE auth_token_purpose AS ENUM ('password_reset', 'email_verification');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  phone text,
  password_hash text NOT NULL,
  role user_role NOT NULL DEFAULT 'customer',
  is_active boolean NOT NULL DEFAULT true,
  two_factor_enabled boolean NOT NULL DEFAULT false,
  two_factor_secret text,
  failed_login_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  email_verified_at timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auth_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose auth_token_purpose NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  brand text NOT NULL,
  series text NOT NULL,
  category text NOT NULL,
  subcategory text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  highlights jsonb NOT NULL DEFAULT '[]'::jsonb,
  price_paise integer NOT NULL,
  compare_at_price_paise integer,
  hsn_code text NOT NULL DEFAULT '9506',
  gst_rate_bps integer NOT NULL DEFAULT 1800,
  theme text NOT NULL DEFAULT 'light',
  badges jsonb NOT NULL DEFAULT '[]'::jsonb,
  specs jsonb NOT NULL,
  images jsonb NOT NULL DEFAULT '[]'::jsonb,
  model_3d_url text,
  seo_title text,
  seo_description text,
  status product_status NOT NULL DEFAULT 'published',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku text NOT NULL UNIQUE,
  barcode text,
  billing_code text,
  title text NOT NULL,
  colour_name text NOT NULL DEFAULT 'Standard',
  colour_hex text NOT NULL DEFAULT '#000000',
  size_label text NOT NULL DEFAULT 'Standard',
  price_paise integer NOT NULL,
  compare_at_price_paise integer,
  cost_price_paise integer NOT NULL DEFAULT 0,
  physical_stock integer NOT NULL DEFAULT 0,
  online_allocation integer NOT NULL DEFAULT 0,
  safety_buffer integer NOT NULL DEFAULT 1,
  reserved_stock integer NOT NULL DEFAULT 0,
  low_stock_threshold integer NOT NULL DEFAULT 3,
  in_stock boolean NOT NULL DEFAULT true,
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  delta integer NOT NULL,
  previous_qty integer,
  new_qty integer,
  field_affected text NOT NULL DEFAULT 'online_allocation',
  reason stock_movement_reason NOT NULL,
  reference_id text,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS previous_qty integer;
ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS new_qty integer;
ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS field_affected text NOT NULL DEFAULT 'online_allocation';

CREATE INDEX IF NOT EXISTS stock_movements_variant_idx
  ON stock_movements(variant_id, created_at);

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  idempotency_key text UNIQUE,
  customer_id uuid REFERENCES users(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_email text NOT NULL,
  customer_phone text NOT NULL,
  shipping_address jsonb NOT NULL,
  billing_address jsonb,
  status order_status NOT NULL DEFAULT 'pending_payment',
  payment_method payment_method NOT NULL,
  payment_status payment_status NOT NULL DEFAULT 'pending',
  payment_gateway_ref text,
  subtotal_paise integer NOT NULL,
  gst_paise integer NOT NULL DEFAULT 0,
  shipping_paise integer NOT NULL DEFAULT 0,
  discount_paise integer NOT NULL DEFAULT 0,
  total_paise integer NOT NULL,
  refunded_paise integer NOT NULL DEFAULT 0,
  billing_sync_status billing_sync_status NOT NULL DEFAULT 'manual_pending',
  billing_invoice_number text,
  billing_invoice_url text,
  courier_name text,
  tracking_number text,
  notes text,
  reserved_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS stock_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_key text NOT NULL,
  order_id uuid REFERENCES orders(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  quantity integer NOT NULL,
  status reservation_status NOT NULL DEFAULT 'active',
  expires_at timestamptz NOT NULL,
  released_at timestamptz,
  committed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS stock_reservations_ref_variant_uidx
  ON stock_reservations(reference_key, variant_id);
CREATE INDEX IF NOT EXISTS stock_reservations_status_expires_idx
  ON stock_reservations(status, expires_at);
CREATE INDEX IF NOT EXISTS stock_reservations_variant_idx
  ON stock_reservations(variant_id);

CREATE TABLE IF NOT EXISTS order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  variant_id uuid REFERENCES product_variants(id) ON DELETE SET NULL,
  sku text NOT NULL,
  product_name text NOT NULL,
  variant_label text NOT NULL,
  hsn_code text NOT NULL DEFAULT '9506',
  gst_rate_bps integer NOT NULL DEFAULT 1800,
  quantity integer NOT NULL,
  unit_price_paise integer NOT NULL,
  gst_paise integer NOT NULL DEFAULT 0,
  total_paise integer NOT NULL,
  customization_json jsonb
);

CREATE TABLE IF NOT EXISTS store_settings (
  id integer PRIMARY KEY DEFAULT 1,
  cod_enabled boolean NOT NULL DEFAULT true,
  cod_max_order_paise integer NOT NULL DEFAULT 1500000,
  cod_allowed_pincodes jsonb NOT NULL DEFAULT '[]'::jsonb,
  free_shipping_threshold_paise integer NOT NULL DEFAULT 499900,
  default_shipping_paise integer NOT NULL DEFAULT 14900,
  custom_stringing_enabled boolean NOT NULL DEFAULT false,
  custom_stringing_charge_paise integer,
  default_safety_buffer integer NOT NULL DEFAULT 1,
  reservation_minutes integer NOT NULL DEFAULT 15,
  billing_mode billing_mode NOT NULL DEFAULT 'case_b_allocated',
  seller_name text NOT NULL DEFAULT 'Feathers Badminton Pvt. Ltd.',
  seller_gstin text NOT NULL DEFAULT '29AAACF1234K1Z9',
  seller_state text NOT NULL DEFAULT 'Karnataka',
  seller_address text NOT NULL DEFAULT '100ft Road, Indiranagar, Bengaluru 560038',
  invoice_prefix text NOT NULL DEFAULT 'FB/26-27/',
  next_invoice_seq integer NOT NULL DEFAULT 105,
  billing_sync_last_success_at timestamptz,
  billing_sync_last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_secret text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_activity_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS revoked_at timestamptz;
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS auth_tokens_user_purpose_idx ON auth_tokens(user_id, purpose);
ALTER TABLE products ADD COLUMN IF NOT EXISTS subcategory text NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN IF NOT EXISTS highlights jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE products ADD COLUMN IF NOT EXISTS model_3d_url text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS catalogue_visible boolean NOT NULL DEFAULT false;
ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS compare_at_price_paise integer;
ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS products_status_category_idx ON products(status, category);
CREATE INDEX IF NOT EXISTS product_variants_product_idx ON product_variants(product_id);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS refunded_paise integer NOT NULL DEFAULT 0;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS cost_price_paise integer;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS customization_json jsonb;
CREATE INDEX IF NOT EXISTS orders_created_idx ON orders(created_at);
CREATE INDEX IF NOT EXISTS orders_status_payment_idx ON orders(status, payment_status);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items(order_id);
CREATE INDEX IF NOT EXISTS order_items_variant_idx ON order_items(variant_id);
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS custom_stringing_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS custom_stringing_charge_paise integer;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS seller_name text NOT NULL DEFAULT 'Feathers Badminton Pvt. Ltd.';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS seller_gstin text NOT NULL DEFAULT '29AAACF1234K1Z9';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS seller_state text NOT NULL DEFAULT 'Karnataka';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS seller_address text NOT NULL DEFAULT '100ft Road, Indiranagar, Bengaluru 560038';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS invoice_prefix text NOT NULL DEFAULT 'FB/26-27/';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS next_invoice_seq integer NOT NULL DEFAULT 105;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS store_name text NOT NULL DEFAULT 'FEATHERS BADMINTON';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS support_phone text NOT NULL DEFAULT '+91 80 4123 9988';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS support_email text NOT NULL DEFAULT 'support@feathers.in';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS cod_allowed_pin_prefixes text NOT NULL DEFAULT '560,400,110,500,600';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS local_delivery_pincodes text NOT NULL DEFAULT '560038,560008,560001';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS return_window_days integer NOT NULL DEFAULT 14;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS allow_promotion_coupon_stacking boolean NOT NULL DEFAULT false;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS upi_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS netbanking_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS card_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS hsn_rates_json jsonb NOT NULL DEFAULT '[{"hsnCode":"9506","description":"Badminton racquets, shuttles, grips","gstRateBps":1200},{"hsnCode":"6404","description":"Non-marking indoor footwear","gstRateBps":1200},{"hsnCode":"4202","description":"Badminton kit bags & covers","gstRateBps":1800},{"hsnCode":"6109","description":"Tournament court apparel","gstRateBps":500}]'::jsonb;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS sms_template text NOT NULL DEFAULT 'Hi {{name}}, Feathers order {{order}} of {{total}} is confirmed.';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS whatsapp_template text NOT NULL DEFAULT 'Your Feathers gear {{order}} shipped via {{courier}} ({{tracking}}).';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS invoice_email_subject text NOT NULL DEFAULT 'Feathers Tax Invoice {{invoice}} for {{order}}';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS gateway_provider text NOT NULL DEFAULT 'Razorpay';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS courier_provider text NOT NULL DEFAULT 'Delhivery';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS operating_hours text NOT NULL DEFAULT 'Mon-Sat 09:30-20:30 IST';

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  actor_email text NOT NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  discount_type discount_type NOT NULL DEFAULT 'percent',
  discount_value integer NOT NULL,
  min_order_paise integer NOT NULL DEFAULT 0,
  max_discount_paise integer,
  category_filter text,
  brand_filter text,
  product_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  customer_emails jsonb NOT NULL DEFAULT '[]'::jsonb,
  first_order_only boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  usage_count integer NOT NULL DEFAULT 0,
  max_usage_count integer,
  per_customer_limit integer,
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE coupons ADD COLUMN IF NOT EXISTS brand_filter text;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS product_ids jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS customer_emails jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS first_order_only boolean NOT NULL DEFAULT false;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS per_customer_limit integer;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS starts_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES users(id) ON DELETE SET NULL,
  customer_email text NOT NULL,
  discount_paise integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'applied',
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS coupon_redemptions_coupon_order_uidx ON coupon_redemptions(coupon_id, order_id);
CREATE INDEX IF NOT EXISTS coupon_redemptions_email_idx ON coupon_redemptions(coupon_id, customer_email);

CREATE TABLE IF NOT EXISTS promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  scope_type text NOT NULL DEFAULT 'storewide',
  scope_values jsonb NOT NULL DEFAULT '[]'::jsonb,
  discount_type discount_type NOT NULL DEFAULT 'percent',
  discount_value integer NOT NULL,
  max_discount_paise integer,
  stackable_with_coupons boolean NOT NULL DEFAULT false,
  priority integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  is_visible boolean NOT NULL DEFAULT true,
  badge_text text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS promotions_active_dates_idx ON promotions(is_active, starts_at, ends_at);

CREATE TABLE IF NOT EXISTS return_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_number text NOT NULL,
  customer_email text NOT NULL,
  reason text NOT NULL,
  status return_status NOT NULL DEFAULT 'requested',
  refund_amount_paise integer NOT NULL DEFAULT 0,
  restocked boolean NOT NULL DEFAULT false,
  admin_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  channel notification_channel NOT NULL DEFAULT 'email',
  recipient text NOT NULL,
  event_type text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  dedupe_key text,
  status notification_status NOT NULL DEFAULT 'queued',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dedupe_key text;
CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe_uidx
  ON notifications(dedupe_key)
  WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS notifications_order_idx
  ON notifications(order_id);

CREATE TABLE IF NOT EXISTS order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  previous_status text,
  new_status text,
  customer_visible boolean NOT NULL DEFAULT true,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  actor_name text NOT NULL DEFAULT 'System',
  note text NOT NULL,
  reference_id text,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS order_events_order_created_idx
  ON order_events(order_id, created_at);

CREATE TABLE IF NOT EXISTS order_shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'manual',
  courier text,
  tracking_number text,
  tracking_url text,
  label_url text,
  shipment_status text NOT NULL DEFAULT 'pending',
  events jsonb NOT NULL DEFAULT '[]'::jsonb,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_cancellations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  requested_by text NOT NULL DEFAULT 'customer',
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'approved',
  refund_required boolean NOT NULL DEFAULT false,
  refund_amount_paise integer NOT NULL DEFAULT 0,
  refund_status text NOT NULL DEFAULT 'not_applicable',
  inventory_action text NOT NULL DEFAULT 'none',
  approved_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS return_number text UNIQUE;
ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS evidence_keys jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS pickup_courier text;
ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS pickup_tracking_number text;
ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS received_at timestamptz;
ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS inspected_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS inspected_at timestamptz;
ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS inspection_outcome text;
ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS inspection_note text;
ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS approved_restock_qty integer NOT NULL DEFAULT 0;
ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS restocked_at timestamptz;
ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS refunded_paise integer NOT NULL DEFAULT 0;
ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS refund_status text NOT NULL DEFAULT 'not_applicable';
ALTER TABLE return_requests ADD COLUMN IF NOT EXISTS completed_at timestamptz;

CREATE TABLE IF NOT EXISTS return_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  return_request_id uuid NOT NULL REFERENCES return_requests(id) ON DELETE CASCADE,
  order_item_id uuid NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  variant_id uuid REFERENCES product_variants(id) ON DELETE SET NULL,
  sku text NOT NULL,
  product_name text NOT NULL,
  variant_label text NOT NULL,
  quantity integer NOT NULL,
  unit_price_paise integer NOT NULL,
  gst_paise integer NOT NULL DEFAULT 0,
  total_paise integer NOT NULL,
  inspection_outcome text,
  resellable_qty integer NOT NULL DEFAULT 0,
  damaged_qty integer NOT NULL DEFAULT 0,
  restocked_qty integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS return_items_request_idx ON return_items(return_request_id);
CREATE INDEX IF NOT EXISTS return_items_order_item_idx ON return_items(order_item_id);

CREATE TABLE IF NOT EXISTS payment_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'sandbox',
  provider_order_id text UNIQUE,
  attempt_number integer NOT NULL DEFAULT 1,
  amount_paise integer NOT NULL,
  currency text NOT NULL DEFAULT 'INR',
  method payment_method NOT NULL,
  status text NOT NULL DEFAULT 'created',
  idempotency_key text UNIQUE,
  expires_at timestamptz,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_intents_order_idx ON payment_intents(order_id, attempt_number);
CREATE INDEX IF NOT EXISTS payment_intents_status_idx ON payment_intents(status);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  payment_intent_id uuid REFERENCES payment_intents(id) ON DELETE SET NULL,
  provider text NOT NULL DEFAULT 'sandbox',
  provider_transaction_ref text UNIQUE,
  idempotency_key text UNIQUE,
  transaction_type text NOT NULL,
  payment_method text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  amount_paise integer NOT NULL,
  refund_amount_paise integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'INR',
  failure_reason text,
  raw_event_id text,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_transactions_order_idx ON payment_transactions(order_id, created_at);
CREATE INDEX IF NOT EXISTS payment_transactions_status_idx ON payment_transactions(status, transaction_type);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'sandbox',
  event_key text NOT NULL UNIQUE,
  event_type text NOT NULL,
  payload_hash text NOT NULL,
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'processed',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_webhook_events_order_idx ON payment_webhook_events(order_id);

CREATE TABLE IF NOT EXISTS refund_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  return_request_id uuid REFERENCES return_requests(id) ON DELETE SET NULL,
  cancellation_id uuid REFERENCES order_cancellations(id) ON DELETE SET NULL,
  source_type text NOT NULL,
  reason text NOT NULL,
  amount_paise integer NOT NULL,
  gst_paise integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending_refund',
  provider text NOT NULL DEFAULT 'sandbox',
  provider_refund_ref text UNIQUE,
  failure_reason text,
  idempotency_key text UNIQUE,
  requested_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  authorized_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS refund_requests_order_idx ON refund_requests(order_id, status);
CREATE INDEX IF NOT EXISTS refund_requests_return_idx ON refund_requests(return_request_id);

CREATE TABLE IF NOT EXISTS document_sequences (
  key text PRIMARY KEY,
  last_seq integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL UNIQUE,
  financial_year text NOT NULL,
  order_id uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  order_number text NOT NULL,
  seller_name text NOT NULL,
  seller_gstin text NOT NULL,
  seller_state text NOT NULL,
  seller_address text NOT NULL,
  customer_name text NOT NULL,
  customer_email text NOT NULL,
  customer_gstin text,
  billing_address jsonb NOT NULL,
  shipping_address jsonb NOT NULL,
  line_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  taxable_paise integer NOT NULL,
  discount_paise integer NOT NULL DEFAULT 0,
  shipping_paise integer NOT NULL DEFAULT 0,
  cgst_paise integer NOT NULL DEFAULT 0,
  sgst_paise integer NOT NULL DEFAULT 0,
  igst_paise integer NOT NULL DEFAULT 0,
  total_paise integer NOT NULL,
  status text NOT NULL DEFAULT 'issued',
  storage_key text,
  issued_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS invoices_fy_idx ON invoices(financial_year, issued_at);
CREATE INDEX IF NOT EXISTS invoices_order_number_idx ON invoices(order_number);

CREATE TABLE IF NOT EXISTS credit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_number text NOT NULL UNIQUE,
  financial_year text NOT NULL,
  invoice_id uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  invoice_number text NOT NULL,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_number text NOT NULL,
  refund_request_id uuid REFERENCES refund_requests(id) ON DELETE SET NULL,
  reason text NOT NULL,
  taxable_paise integer NOT NULL DEFAULT 0,
  cgst_paise integer NOT NULL DEFAULT 0,
  sgst_paise integer NOT NULL DEFAULT 0,
  igst_paise integer NOT NULL DEFAULT 0,
  gst_paise integer NOT NULL DEFAULT 0,
  amount_paise integer NOT NULL,
  issued_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS credit_notes_invoice_idx ON credit_notes(invoice_id);
CREATE INDEX IF NOT EXISTS credit_notes_order_idx ON credit_notes(order_id);

CREATE TABLE IF NOT EXISTS debit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  debit_note_number text NOT NULL UNIQUE,
  financial_year text NOT NULL,
  invoice_id uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  invoice_number text NOT NULL,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_number text NOT NULL,
  reason text NOT NULL,
  gst_paise integer NOT NULL DEFAULT 0,
  amount_paise integer NOT NULL,
  issued_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS debit_notes_invoice_idx ON debit_notes(invoice_id);

CREATE TABLE IF NOT EXISTS customer_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  default_city text NOT NULL DEFAULT '',
  default_state text NOT NULL DEFAULT '',
  default_pincode text NOT NULL DEFAULT '',
  gstin text,
  admin_notes text,
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing_sync_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode billing_mode NOT NULL,
  job_type text NOT NULL DEFAULT 'billing_invoice_push',
  reference text NOT NULL DEFAULT '',
  direction text NOT NULL,
  status text NOT NULL,
  attempts integer NOT NULL DEFAULT 1,
  last_error text,
  items_processed integer NOT NULL DEFAULT 0,
  summary text NOT NULL DEFAULT '',
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE billing_sync_jobs ADD COLUMN IF NOT EXISTS job_type text NOT NULL DEFAULT 'billing_invoice_push';
ALTER TABLE billing_sync_jobs ADD COLUMN IF NOT EXISTS reference text NOT NULL DEFAULT '';
ALTER TABLE billing_sync_jobs ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 1;
ALTER TABLE billing_sync_jobs ADD COLUMN IF NOT EXISTS last_error text;
ALTER TABLE billing_sync_jobs ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS tournaments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  city text NOT NULL,
  venue text NOT NULL,
  start_date text NOT NULL,
  end_date text,
  registration_open_at text,
  registration_close_at text,
  category text NOT NULL,
  categories_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  rules text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open',
  draws jsonb NOT NULL DEFAULT '[]'::jsonb,
  gallery_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  entry_fee_paise integer NOT NULL DEFAULT 0,
  max_slots integer NOT NULL DEFAULT 64,
  registered_count integer NOT NULL DEFAULT 0,
  is_open boolean NOT NULL DEFAULT true,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS end_date text;
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS registration_open_at text;
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS registration_close_at text;
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS categories_json jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS rules text NOT NULL DEFAULT '';
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'open';
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS draws jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS gallery_urls jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS is_published boolean NOT NULL DEFAULT true;
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS tournament_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  player_name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL,
  division text NOT NULL,
  club_name text NOT NULL DEFAULT '',
  payment_status text NOT NULL DEFAULT 'pending',
  payment_method text NOT NULL DEFAULT 'offline',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE tournament_registrations ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'pending';
ALTER TABLE tournament_registrations ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'offline';
ALTER TABLE tournament_registrations ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  gstin text NOT NULL UNIQUE,
  phone text NOT NULL,
  email text NOT NULL,
  city text NOT NULL,
  address text NOT NULL DEFAULT '',
  contact_person text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS suppliers_status_idx ON suppliers(status);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number text NOT NULL UNIQUE,
  supplier_id uuid NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'draft',
  subtotal_paise integer NOT NULL DEFAULT 0,
  tax_paise integer NOT NULL DEFAULT 0,
  total_paise integer NOT NULL DEFAULT 0,
  expected_delivery_date text,
  notes text NOT NULL DEFAULT '',
  supplier_invoice_no text,
  supplier_gstin text,
  approved_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  received_at timestamptz,
  cancelled_at timestamptz,
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS purchase_orders_supplier_idx ON purchase_orders(supplier_id, status);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  sku text NOT NULL,
  product_name text NOT NULL,
  variant_label text NOT NULL,
  ordered_qty integer NOT NULL,
  received_qty integer NOT NULL DEFAULT 0,
  damaged_qty integer NOT NULL DEFAULT 0,
  unit_cost_paise integer NOT NULL,
  gst_rate_bps integer NOT NULL DEFAULT 1200,
  gst_paise integer NOT NULL DEFAULT 0,
  line_total_paise integer NOT NULL
);
CREATE INDEX IF NOT EXISTS po_items_po_idx ON purchase_order_items(purchase_order_id);

CREATE TABLE IF NOT EXISTS goods_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number text NOT NULL UNIQUE,
  purchase_order_id uuid NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  supplier_invoice_no text NOT NULL,
  supplier_gstin text NOT NULL,
  idempotency_key text UNIQUE,
  note text NOT NULL DEFAULT '',
  received_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS goods_receipts_po_idx ON goods_receipts(purchase_order_id);

CREATE TABLE IF NOT EXISTS goods_receipt_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  goods_receipt_id uuid NOT NULL REFERENCES goods_receipts(id) ON DELETE CASCADE,
  purchase_order_item_id uuid NOT NULL REFERENCES purchase_order_items(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  accepted_qty integer NOT NULL DEFAULT 0,
  damaged_qty integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS goods_receipt_items_gr_idx ON goods_receipt_items(goods_receipt_id);

CREATE TABLE IF NOT EXISTS catalog_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  parent_slug text,
  description text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  display_order integer NOT NULL DEFAULT 0,
  is_visible boolean NOT NULL DEFAULT true,
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS catalog_brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  logo_url text NOT NULL DEFAULT '',
  display_order integer NOT NULL DEFAULT 0,
  is_visible boolean NOT NULL DEFAULT true,
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS store_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  external_key text UNIQUE,
  title text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  cta_label text NOT NULL DEFAULT 'Shop Now',
  cta_href text NOT NULL DEFAULT '/collections/racquets',
  image_url text NOT NULL DEFAULT '/hero/scene-1.jpg',
  placement text NOT NULL DEFAULT 'hero',
  seo_title text,
  seo_description text,
  scheduled_publish_at timestamptz NOT NULL DEFAULT now(),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS store_curated_rails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rail_key text NOT NULL UNIQUE,
  title text NOT NULL,
  scheduled_publish_at timestamptz NOT NULL DEFAULT now(),
  product_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cms_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  body_text text NOT NULL DEFAULT '',
  seo_title text,
  seo_description text,
  is_published boolean NOT NULL DEFAULT true,
  scheduled_publish_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pos_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_number text NOT NULL UNIQUE,
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  invoice_id uuid REFERENCES invoices(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES users(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  customer_gstin text,
  customer_state text NOT NULL DEFAULT 'Karnataka',
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  subtotal_paise integer NOT NULL,
  discount_paise integer NOT NULL DEFAULT 0,
  gst_paise integer NOT NULL DEFAULT 0,
  total_paise integer NOT NULL,
  payments jsonb NOT NULL DEFAULT '[]'::jsonb,
  payment_evidence text,
  status text NOT NULL DEFAULT 'completed',
  cashier_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pos_bills_created_idx ON pos_bills(created_at);

CREATE TABLE IF NOT EXISTS wishlist_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  share_token text UNIQUE,
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customer_wishlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  collection_id uuid REFERENCES wishlist_collections(id) ON DELETE CASCADE,
  product_slug text NOT NULL,
  saved_price_paise integer,
  preferred_colour text,
  preferred_size text,
  alert_back_in_stock boolean NOT NULL DEFAULT false,
  alert_price_drop boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE customer_wishlists ADD COLUMN IF NOT EXISTS collection_id uuid REFERENCES wishlist_collections(id) ON DELETE CASCADE;
ALTER TABLE customer_wishlists ADD COLUMN IF NOT EXISTS saved_price_paise integer;
ALTER TABLE customer_wishlists ADD COLUMN IF NOT EXISTS preferred_colour text;
ALTER TABLE customer_wishlists ADD COLUMN IF NOT EXISTS preferred_size text;
ALTER TABLE customer_wishlists ADD COLUMN IF NOT EXISTS alert_back_in_stock boolean NOT NULL DEFAULT false;
ALTER TABLE customer_wishlists ADD COLUMN IF NOT EXISTS alert_price_drop boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS customer_cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  signature text NOT NULL,
  slug text NOT NULL,
  variant_id text,
  sku text,
  colour text NOT NULL DEFAULT 'Standard',
  size text NOT NULL DEFAULT 'Standard',
  quantity integer NOT NULL DEFAULT 1,
  stringing_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS customer_cart_user_sig_idx ON customer_cart_items(user_id, signature);

CREATE UNIQUE INDEX IF NOT EXISTS customer_wishlists_user_slug_idx
  ON customer_wishlists(user_id, product_slug);

CREATE TABLE IF NOT EXISTS customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT 'Home',
  full_name text NOT NULL,
  phone text NOT NULL,
  line1 text NOT NULL,
  line2 text NOT NULL DEFAULT '',
  city text NOT NULL,
  state text NOT NULL,
  pincode text NOT NULL,
  gstin text NOT NULL DEFAULT '',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE customer_addresses ADD COLUMN IF NOT EXISTS is_default_billing boolean NOT NULL DEFAULT false;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS checkout_ref text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS session_scope text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS applied_coupon_id uuid;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_code text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_released boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  guest_token_hash text UNIQUE,
  coupon_code text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS carts_expires_idx ON carts(expires_at);

CREATE TABLE IF NOT EXISTS cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id uuid NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  quantity integer NOT NULL,
  signature text NOT NULL,
  stringing_config jsonb,
  kit_context jsonb,
  unit_price_snapshot_paise integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS cart_items_cart_signature_uidx
  ON cart_items(cart_id, signature);
CREATE INDEX IF NOT EXISTS cart_items_cart_idx
  ON cart_items(cart_id);

CREATE TABLE IF NOT EXISTS customer_notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  order_status_updates boolean NOT NULL DEFAULT true,
  back_in_stock_alerts boolean NOT NULL DEFAULT false,
  wishlist_availability_alerts boolean NOT NULL DEFAULT false,
  price_drop_alerts boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customer_equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category text NOT NULL,
  product_slug text,
  order_number text,
  model_name text NOT NULL,
  variant_label text NOT NULL DEFAULT 'Standard',
  purchase_date text NOT NULL,
  purchased_from_feathers boolean NOT NULL DEFAULT false,
  warranty_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS racket_maintenance_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  equipment_id uuid REFERENCES customer_equipment(id) ON DELETE SET NULL,
  racket_name text NOT NULL,
  string_type text NOT NULL,
  tension_lbs integer NOT NULL,
  restring_date text NOT NULL,
  reminder_interval_days integer,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customer_gear_preferences (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  playing_level text,
  playing_style text,
  preferred_brand text,
  budget_max_inr integer,
  shoe_size_uk text,
  racket_balance text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customer_support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  customer_email text NOT NULL,
  order_number text,
  topic text NOT NULL,
  subject text NOT NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customer_kits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  mode text NOT NULL DEFAULT 'custom',
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  coupon_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS product_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating >= 1 AND rating <= 5),
  title text NOT NULL,
  review_text text NOT NULL,
  status review_status NOT NULL DEFAULT 'pending',
  verified_purchase boolean NOT NULL DEFAULT false,
  moderation_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS product_reviews_product_customer_uidx
  ON product_reviews(product_id, customer_id);
CREATE INDEX IF NOT EXISTS product_reviews_product_status_idx
  ON product_reviews(product_id, status);

CREATE TABLE IF NOT EXISTS review_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS review_votes_review_customer_uidx
  ON review_votes(review_id, customer_id);

CREATE TABLE IF NOT EXISTS review_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
  image_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS review_images_review_idx
  ON review_images(review_id);

CREATE TABLE IF NOT EXISTS review_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason text NOT NULL,
  resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS review_reports_review_reporter_uidx
  ON review_reports(review_id, reporter_id);
`;

function skuSegment(input: string, maxLen = 6): string {
  return (
    input
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, maxLen) || "STD"
  );
}

function defaultTaxForCategory(category: string): {
  hsnCode: string;
  gstRateBps: number;
} {
  if (category === "shoes") return { hsnCode: "6404", gstRateBps: 1800 };
  if (category === "apparel") return { hsnCode: "6109", gstRateBps: 1200 };
  return { hsnCode: "9506", gstRateBps: 1800 };
}

async function seedDatabaseIfEmpty() {
  const state = getDbState();
  const db = state.db;

  // 1. Store settings singleton
  const [{ value: settingsCount }] = await db
    .select({ value: count() })
    .from(schema.storeSettings);

  if (settingsCount === 0) {
    await db.insert(schema.storeSettings).values({
      id: 1,
      codEnabled: true,
      codMaxOrderPaise: 1500000,
      codAllowedPincodes: [],
      freeShippingThresholdPaise: 499900,
      defaultShippingPaise: 14900,
      customStringingEnabled: true,
      customStringingChargePaise: 20000,
      defaultSafetyBuffer: 1,
      reservationMinutes: 15,
      billingMode: "case_b_allocated",
    });
  } else {
    // Initialize default ₹200 stringing fee only if the singleton has never been configured
    await db
      .update(schema.storeSettings)
      .set({
        customStringingEnabled: true,
        customStringingChargePaise: 20000,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.storeSettings.id, 1),
          eq(schema.storeSettings.customStringingEnabled, false),
          isNull(schema.storeSettings.customStringingChargePaise)
        )
      );
  }

  const isProd = process.env.NODE_ENV === "production";

  // 2. Initial owner provisioning (production) & dev/test account seeding (non-production only)
  const [{ value: ownerCount }] = await db
    .select({ value: count() })
    .from(schema.users)
    .where(eq(schema.users.role, "owner"));

  const [{ value: usersCount }] = await db
    .select({ value: count() })
    .from(schema.users);

  let ownerId: string | null = null;
  if (ownerCount === 0) {
    const explicitOwnerPw = process.env.SEED_OWNER_PASSWORD?.trim();
    const ownerEmail = (
      process.env.SEED_OWNER_EMAIL?.trim() || "owner@feathersbadminton.in"
    ).toLowerCase();

    if (isProd) {
      // Production: only provision an initial owner when explicitly configured with a strong password.
      if (explicitOwnerPw) {
        if (explicitOwnerPw.length < 12) {
          throw new Error(
            "CRITICAL: SEED_OWNER_PASSWORD must be at least 12 characters in production."
          );
        }
        const [insertedOwner] = await db
          .insert(schema.users)
          .values({
            name: process.env.SEED_OWNER_NAME?.trim() || "Store Owner",
            email: ownerEmail,
            phone: process.env.SEED_OWNER_PHONE?.trim() || null,
            passwordHash: hashPassword(explicitOwnerPw),
            role: "owner",
            isActive: true,
            twoFactorEnabled: false,
            emailVerifiedAt: new Date(),
          })
          .onConflictDoNothing()
          .returning({ id: schema.users.id });
        ownerId = insertedOwner?.id ?? null;
      }
    } else if (usersCount === 0) {
      const usersToSeed: Array<{
        name: string;
        email: string;
        phone: string;
        passwordHash: string;
        role: "owner" | "manager" | "staff" | "viewer";
        twoFactorEnabled: boolean;
        emailVerifiedAt: Date;
      }> = [
        {
          name: "Store Owner",
          email: ownerEmail,
          phone: "+91 98000 10001",
          passwordHash: hashPassword(explicitOwnerPw || "FeathersOwner!2026"),
          role: "owner",
          twoFactorEnabled: false,
          emailVerifiedAt: new Date(),
        },
        {
          name: "Catalogue Manager",
          email: "manager@feathersbadminton.in",
          phone: "+91 98000 10002",
          passwordHash: hashPassword(
            process.env.SEED_MANAGER_PASSWORD || "FeathersManager!2026"
          ),
          role: "manager",
          twoFactorEnabled: false,
          emailVerifiedAt: new Date(),
        },
        {
          name: "Dispatch Staff",
          email: "staff@feathersbadminton.in",
          phone: "+91 98000 10003",
          passwordHash: hashPassword(
            process.env.SEED_STAFF_PASSWORD || "FeathersStaff!2026"
          ),
          role: "staff",
          twoFactorEnabled: false,
          emailVerifiedAt: new Date(),
        },
        {
          name: "Audit Viewer",
          email: "viewer@feathersbadminton.in",
          phone: "+91 98000 10004",
          passwordHash: hashPassword(
            process.env.SEED_VIEWER_PASSWORD || "FeathersViewer!2026"
          ),
          role: "viewer",
          twoFactorEnabled: false,
          emailVerifiedAt: new Date(),
        },
      ];

      const insertedUsers = await db
        .insert(schema.users)
        .values(usersToSeed)
        .onConflictDoNothing()
        .returning({ id: schema.users.id, role: schema.users.role });
      ownerId = insertedUsers.find((u) => u.role === "owner")?.id ?? null;
    }
  }

  if (!isProd) {
    const devCustomerEmail = (
      process.env.SEED_CUSTOMER_EMAIL?.trim() || "customer@feathersbadminton.in"
    ).toLowerCase();
    const devCustomerPassword =
      process.env.SEED_CUSTOMER_PASSWORD?.trim() || "FeathersCustomer!2026";
    const [existingDevCustomer] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, devCustomerEmail))
      .limit(1);
    if (!existingDevCustomer) {
      await db
        .insert(schema.users)
        .values({
          name: "Aarav Sharma",
          email: devCustomerEmail,
          phone: "+91 98450 22310",
          passwordHash: hashPassword(devCustomerPassword),
          role: "customer",
          isActive: true,
          twoFactorEnabled: false,
          emailVerifiedAt: new Date(),
        })
        .onConflictDoNothing();
    }
  }

  // 3. Idempotent seed for demo products and variants from storefront catalog.
  // Never seed demo products into production, Vercel, when SKIP_DEMO_SEED=true,
  // or into any PostgreSQL/Neon database unless ALLOW_DEMO_SEED=true is explicitly set.
  const shouldSeedDemoData =
    !isProd &&
    !process.env.VERCEL &&
    process.env.SKIP_DEMO_SEED !== "true" &&
    (getDbDriver() === "pglite" || process.env.ALLOW_DEMO_SEED === "true");
  if (shouldSeedDemoData) {
  const existingProducts = await db
    .select({
      slug: schema.products.slug,
      description: schema.products.description,
    })
    .from(schema.products);
  const existingSlugs = new Set(existingProducts.map((p) => p.slug));

  const existingVariants = await db
    .select({ sku: schema.productVariants.sku })
    .from(schema.productVariants);
  const globalUsedSkus = new Set(existingVariants.map((v) => v.sku));

  let barcodeCounter = 8904100001 + existingVariants.length;

  for (const p of PRODUCTS) {
    if (existingSlugs.has(p.slug)) {
      const existingRow = existingProducts.find((ep) => ep.slug === p.slug);
      if (
        existingRow &&
        (!existingRow.description ||
          existingRow.description.startsWith(`${p.brand} ${p.series} ·`))
      ) {
        await db
          .update(schema.products)
          .set({ description: p.description })
          .where(eq(schema.products.slug, p.slug));
      }
      continue;
    }

    const tax = defaultTaxForCategory(p.category);
    const imageList = Array.from(
      new Set([p.front, p.back, ...p.gallery].filter(Boolean))
    ).slice(0, 10);

    const [insertedProduct] = await db
      .insert(schema.products)
      .values({
        slug: p.slug,
        name: p.name,
        brand: p.brand,
        series: p.series,
        category: p.category,
        description: p.description,
        pricePaise: p.price * 100,
        compareAtPricePaise: p.compareAtPrice ? p.compareAtPrice * 100 : null,
        hsnCode: tax.hsnCode,
        gstRateBps: tax.gstRateBps,
        theme: p.theme,
        badges: p.badges,
        specs: p.specs,
        images: imageList,
        seoTitle: `${p.name} | Feathers Badminton`,
        seoDescription: `${p.brand} ${p.name} (${p.specs.level}) — precision badminton gear.`,
        status: "published",
      })
      .returning({ id: schema.products.id });

    const colours = p.colours.length
      ? p.colours
      : [{ name: "Standard", hex: "#000000" }];
    const sizes = p.sizes.length
      ? p.sizes
      : [{ label: "Standard", inStock: p.inStock }];

    for (let ci = 0; ci < colours.length; ci++) {
      for (let si = 0; si < sizes.length; si++) {
        const colour = colours[ci];
        const size = sizes[si];
        const baseSku = `FB-${skuSegment(p.slug, 14)}-${skuSegment(
          colour.name,
          4
        )}-${skuSegment(size.label, 5)}`;

        let sku = baseSku;
        let suffix = 1;
        while (globalUsedSkus.has(sku)) {
          sku = `${baseSku}-${suffix++}`;
        }
        globalUsedSkus.add(sku);

        const initialQty = size.inStock ? (si === 0 ? 12 : 6) : 0;
        const barcode = String(barcodeCounter++);

        const [insertedVariant] = await db
          .insert(schema.productVariants)
          .values({
            productId: insertedProduct.id,
            sku,
            barcode,
            billingCode: sku,
            title: `${colour.name} · ${size.label}`,
            colourName: colour.name,
            colourHex: colour.hex,
            sizeLabel: size.label,
            pricePaise: p.price * 100,
            costPricePaise: Math.round(p.price * 100 * 0.68),
            physicalStock: initialQty,
            onlineAllocation: initialQty,
            safetyBuffer: 1,
            reservedStock: 0,
            lowStockThreshold: 3,
            inStock: size.inStock,
          })
          .returning({ id: schema.productVariants.id });

        if (initialQty > 0) {
          await db.insert(schema.stockMovements).values({
            variantId: insertedVariant.id,
            delta: initialQty,
            previousQty: 0,
            newQty: initialQty,
            fieldAffected: "online_allocation",
            reason: "initial_seed",
            actorUserId: ownerId,
            note: "Initial catalogue seed",
          });
        }
      }
    }
  }
  }

  // 4. Seed realistic sample orders only when demo seeding is explicitly enabled
  if (shouldSeedDemoData) {
    const [{ value: ordersCount }] = await db
      .select({ value: count() })
      .from(schema.orders);

    if (ordersCount === 0) {
    const dbVariants = await db
      .select({
        id: schema.productVariants.id,
        sku: schema.productVariants.sku,
        variantLabel: schema.productVariants.title,
        unitPricePaise: schema.productVariants.pricePaise,
        productName: schema.products.name,
        hsnCode: schema.products.hsnCode,
        gstRateBps: schema.products.gstRateBps,
      })
      .from(schema.productVariants)
      .innerJoin(
        schema.products,
        eq(schema.productVariants.productId, schema.products.id)
      )
      .where(eq(schema.productVariants.inStock, true))
      .limit(4);

    if (dbVariants.length >= 2) {
      const v1 = dbVariants[0];
      const v2 = dbVariants[1];
      const sampleOrders = [
        {
          orderNumber: "FB-2026-1001",
          idempotencyKey: "seed-order-1001",
          customerName: "Aarav Mehta",
          customerEmail: "aarav.mehta@example.in",
          customerPhone: "+91 98450 22110",
          shippingAddress: {
            fullName: "Aarav Mehta",
            phone: "+91 98450 22110",
            line1: "42 Indiranagar 100ft Road",
            city: "Bengaluru",
            state: "Karnataka",
            pincode: "560038",
          },
          status: "paid" as const,
          paymentMethod: "upi" as const,
          paymentStatus: "paid" as const,
          paymentGatewayRef: "pay_seed_upi_1001",
          billingSyncStatus: "manual_pending" as const,
          billingInvoiceNumber: null,
          courierName: null,
          trackingNumber: null,
          variant: v1,
          qty: 1,
        },
        {
          orderNumber: "FB-2026-1002",
          idempotencyKey: "seed-order-1002",
          customerName: "Rohan Kulkarni",
          customerEmail: "rohan.k@example.in",
          customerPhone: "+91 98201 44512",
          shippingAddress: {
            fullName: "Rohan Kulkarni",
            phone: "+91 98201 44512",
            line1: "18 Koregaon Park Lane 6",
            city: "Pune",
            state: "Maharashtra",
            pincode: "411001",
            gstin: "27AAACP1234F1Z5",
          },
          status: "shipped" as const,
          paymentMethod: "netbanking" as const,
          paymentStatus: "paid" as const,
          paymentGatewayRef: "pay_seed_nb_1002",
          billingSyncStatus: "synced" as const,
          billingInvoiceNumber: "FB/26-27/00104",
          courierName: "Delhivery Surface",
          trackingNumber: "DLV884102994IN",
          variant: v2,
          qty: 1,
        },
        {
          orderNumber: "FB-2026-1003",
          idempotencyKey: "seed-order-1003",
          customerName: "Neha Iyer",
          customerEmail: "neha.iyer@example.in",
          customerPhone: "+91 98401 77890",
          shippingAddress: {
            fullName: "Neha Iyer",
            phone: "+91 98401 77890",
            line1: "7 Boat Club Road",
            city: "Chennai",
            state: "Tamil Nadu",
            pincode: "600028",
          },
          status: "pending_payment" as const,
          paymentMethod: "cod" as const,
          paymentStatus: "pending" as const,
          paymentGatewayRef: null,
          billingSyncStatus: "manual_pending" as const,
          billingInvoiceNumber: null,
          courierName: null,
          trackingNumber: null,
          variant: v1,
          qty: 1,
        },
      ];

      for (const s of sampleOrders) {
        const lineTotal = s.variant.unitPricePaise * s.qty;
        const gstPart = Math.round(
          (lineTotal * s.variant.gstRateBps) / (10000 + s.variant.gstRateBps)
        );
        const subtotal = lineTotal - gstPart;
        const [ord] = await db
          .insert(schema.orders)
          .values({
            orderNumber: s.orderNumber,
            idempotencyKey: s.idempotencyKey,
            customerName: s.customerName,
            customerEmail: s.customerEmail,
            customerPhone: s.customerPhone,
            shippingAddress: s.shippingAddress,
            billingAddress: s.shippingAddress,
            status: s.status,
            paymentMethod: s.paymentMethod,
            paymentStatus: s.paymentStatus,
            paymentGatewayRef: s.paymentGatewayRef,
            subtotalPaise: subtotal,
            gstPaise: gstPart,
            shippingPaise: 0,
            discountPaise: 0,
            totalPaise: lineTotal,
            billingSyncStatus: s.billingSyncStatus,
            billingInvoiceNumber: s.billingInvoiceNumber,
            courierName: s.courierName,
            trackingNumber: s.trackingNumber,
          })
          .returning({ id: schema.orders.id });

        await db.insert(schema.orderItems).values({
          orderId: ord.id,
          variantId: s.variant.id,
          sku: s.variant.sku,
          productName: s.variant.productName,
          variantLabel: s.variant.variantLabel,
          hsnCode: s.variant.hsnCode,
          gstRateBps: s.variant.gstRateBps,
          quantity: s.qty,
          unitPricePaise: s.variant.unitPricePaise,
          gstPaise: gstPart,
          totalPaise: lineTotal,
        });
      }
    }
  }
  }

  // 5. Seed initial coupons in non-production only if coupons table is empty
  if (!isProd) {
    const [{ value: couponsCount }] = await db
      .select({ value: count() })
      .from(schema.coupons);

    if (couponsCount === 0) {
      await db.insert(schema.coupons).values([
        {
          code: "WELCOME10",
          description: "10% off your first court kit (max ₹1,500)",
          discountType: "percent",
          discountValue: 10,
          minOrderPaise: 199900,
          maxDiscountPaise: 150000,
          isActive: true,
        },
        {
          code: "COURT500",
          description: "Flat ₹500 off orders ₹4,999+",
          discountType: "flat",
          discountValue: 50000,
          minOrderPaise: 499900,
          isActive: true,
        },
      ]);
    }

    // 6. Seed initial tournaments in non-production only if empty
    const [{ value: tournamentsCount }] = await db
      .select({ value: count() })
      .from(schema.tournaments);

    if (tournamentsCount === 0) {
      await db.insert(schema.tournaments).values([
        {
          slug: "feathers-bengaluru-open-2027",
          title: "Feathers Bengaluru Open",
          city: "Bengaluru",
          venue: "Padukone–Dravid Centre for Sports Excellence",
          startDate: "2027-01-18",
          category: "Senior & U-19 Singles / Doubles",
          entryFeePaise: 120000,
          maxSlots: 128,
          registeredCount: 42,
          isOpen: true,
        },
        {
          slug: "western-india-carbon-classic",
          title: "Western India Carbon Classic",
          city: "Pune",
          venue: "Balewadi Badminton Arena",
          startDate: "2027-02-09",
          category: "Open Men's & Women's Doubles",
          entryFeePaise: 150000,
          maxSlots: 96,
          registeredCount: 28,
          isOpen: true,
        },
        {
          slug: "chennai-feather-masters",
          title: "Chennai Feather Masters",
          city: "Chennai",
          venue: "Nehru Indoor Badminton Courts",
          startDate: "2027-03-04",
          category: "Masters 35+ & Corporate Cup",
          entryFeePaise: 100000,
          maxSlots: 64,
          registeredCount: 19,
          isOpen: true,
        },
      ]);
    }
  }

  // 7. Seed core catalog categories & brands idempotently when empty (authoritative taxonomy)
  const [{ value: catCount }] = await db
    .select({ value: count() })
    .from(schema.catalogCategories);
  if (catCount === 0) {
    await db
      .insert(schema.catalogCategories)
      .values([
        { slug: "racquets", name: "Badminton Rackets", displayOrder: 1, isVisible: true },
        { slug: "shoes", name: "Court Shoes", displayOrder: 2, isVisible: true },
        { slug: "bags", name: "Kit Bags", displayOrder: 3, isVisible: true },
        { slug: "apparel", name: "Apparel", displayOrder: 4, isVisible: true },
        {
          slug: "grips",
          name: "Grips & Strings",
          parentSlug: "accessories",
          displayOrder: 5,
          isVisible: true,
        },
        { slug: "accessories", name: "Court Accessories", displayOrder: 6, isVisible: true },
      ])
      .onConflictDoNothing();
  }

  const [{ value: brandCount }] = await db
    .select({ value: count() })
    .from(schema.catalogBrands);
  if (brandCount === 0) {
    await db
      .insert(schema.catalogBrands)
      .values([
        { slug: "yonex", name: "Yonex", displayOrder: 1, isVisible: true },
        { slug: "li-ning", name: "Li-Ning", displayOrder: 2, isVisible: true },
        { slug: "victor", name: "Victor", displayOrder: 3, isVisible: true },
        { slug: "carlton", name: "Carlton", displayOrder: 4, isVisible: true },
      ])
      .onConflictDoNothing();
  }

  // 8. Ensure default curated storefront rails & hero banners exist when empty
  const [{ value: bannerCount }] = await db
    .select({ value: count() })
    .from(schema.storeBanners);
  if (bannerCount === 0) {
    await db
      .insert(schema.storeBanners)
      .values([
        {
          externalKey: "banner-hero-default",
          title: "Precision Engineered For Tournament Play",
          subtitle:
            "Pro-spec carbon frames, non-marking court shoes, and tournament shuttles.",
          ctaLabel: "Shop Pro Racquets",
          ctaHref: "/collections/racquets",
          imageUrl: "/hero/scene-1.jpg",
          placement: "hero",
          isActive: true,
          sortOrder: 0,
        },
      ])
      .onConflictDoNothing();
  }

  const [{ value: railCount }] = await db
    .select({ value: count() })
    .from(schema.storeCuratedRails);
  if (railCount === 0) {
    await db
      .insert(schema.storeCuratedRails)
      .values([
        { railKey: "new_arrivals", title: "New Arrivals", productIds: [] },
        { railKey: "best_sellers", title: "Court Best Sellers", productIds: [] },
      ])
      .onConflictDoNothing();
  }
}

async function syncVerifiedRacketSpecs() {
  const { db } = getDbState();
  const racketSeeds = new Map(
    PRODUCTS.filter((p) => p.category === "racquets").map((p) => [p.slug, p.specs])
  );
  const rows = await db
    .select({
      id: schema.products.id,
      slug: schema.products.slug,
      specs: schema.products.specs,
    })
    .from(schema.products)
    .where(eq(schema.products.category, "racquets"));

  for (const row of rows) {
    const seedSpecs = racketSeeds.get(row.slug);
    if (!seedSpecs) continue;
    const needsFactory =
      !row.specs.factoryStringing && Boolean(seedSpecs.factoryStringing);
    const needsTensionMap =
      !row.specs.variantTensionLimits && Boolean(seedSpecs.variantTensionLimits);
    if (!needsFactory && !needsTensionMap) continue;

    await db
      .update(schema.products)
      .set({
        specs: {
          ...row.specs,
          ...(needsFactory
            ? { factoryStringing: seedSpecs.factoryStringing }
            : {}),
          ...(needsTensionMap
            ? { variantTensionLimits: seedSpecs.variantTensionLimits }
            : {}),
        },
        updatedAt: new Date(),
      })
      .where(eq(schema.products.id, row.id));
  }
}

export async function ensureDbReady(): Promise<void> {
  const state = getDbState();
  if (!state.readyPromise) {
    state.readyPromise = (async () => {
      try {
        await state.execSql(BOOTSTRAP_SQL);
      } catch (err) {
        // Recover automatically when an interrupted local PGlite WAL blocks startup
        if (state.driver === "pglite") {
          console.warn(
            "[db] PGlite startup failed, reinitializing fresh local store:",
            err instanceof Error ? err.message : err
          );
          await state.close().catch(() => {});
          const fresh = resetCorruptedPgliteState();
          await fresh.execSql(BOOTSTRAP_SQL);
        } else {
          throw err;
        }
      }
      await seedDatabaseIfEmpty();
      await syncVerifiedRacketSpecs();
    })().catch((err) => {
      getDbState().readyPromise = null;
      throw err;
    });
  }
  await state.readyPromise;
}
