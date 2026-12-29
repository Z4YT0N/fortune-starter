CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rate_counters" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rate_counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limits_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "rate_limits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" text NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"active_org_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "two_factors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"secret" text NOT NULL,
	"backup_codes" text NOT NULL,
	"verified" boolean DEFAULT true,
	"failed_verification_count" integer DEFAULT 0,
	"locked_until" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "two_factors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"two_factor_enabled" boolean DEFAULT false NOT NULL,
	"locale" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "verifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"role_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"invited_by" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_org_user_key" UNIQUE("org_id","user_id"),
	CONSTRAINT "members_status_check" CHECK (status in ('active', 'disabled'))
);
--> statement-breakpoint
ALTER TABLE "members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "organisations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"name_en" text,
	"vat_number" text,
	"cr_number" text,
	"building_no" text,
	"street" text,
	"district" text,
	"city" text,
	"postal_code" text,
	"country" char(2) DEFAULT 'SA' NOT NULL,
	"phone" text,
	"email" text,
	"website" text,
	"logo_file_id" uuid,
	"base_currency" char(3) DEFAULT 'SAR' NOT NULL,
	"timezone" text DEFAULT 'Asia/Riyadh' NOT NULL,
	"default_locale" text DEFAULT 'ar' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organisations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "role_permissions" (
	"org_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"permission" text NOT NULL,
	CONSTRAINT "role_permissions_role_id_permission_pk" PRIMARY KEY("role_id","permission")
);
--> statement-breakpoint
ALTER TABLE "role_permissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"name_en" text,
	"is_owner" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_org_id_key" UNIQUE("org_id","id"),
	CONSTRAINT "roles_org_name_key" UNIQUE("org_id","name")
);
--> statement-breakpoint
ALTER TABLE "roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"org_id" uuid NOT NULL,
	"actor_id" uuid,
	"actor_name" text NOT NULL,
	"actor_email" text,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"entity_label" text,
	"changes" jsonb,
	"ip_address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "document_counters" (
	"org_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"prefix" text NOT NULL,
	"with_year" boolean DEFAULT true NOT NULL,
	"padding" smallint DEFAULT 5 NOT NULL,
	"last_number" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "document_counters_org_id_kind_pk" PRIMARY KEY("org_id","kind"),
	CONSTRAINT "document_counters_format" CHECK (padding between 1 and 10 and prefix ~ '^[A-Za-z0-9-]{0,10}$')
);
--> statement-breakpoint
ALTER TABLE "document_counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "settings" (
	"org_id" uuid NOT NULL,
	"key" text NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "settings_org_id_key_pk" PRIMARY KEY("org_id","key")
);
--> statement-breakpoint
ALTER TABLE "settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tax_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"name_en" text,
	"rate" numeric(5, 2) NOT NULL,
	"category" text NOT NULL,
	"reason_code" text,
	"reason" text,
	"reason_en" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tax_rates_org_id_key" UNIQUE("org_id","id"),
	CONSTRAINT "tax_rates_rate_range" CHECK (rate >= 0 and rate <= 100),
	CONSTRAINT "tax_rates_category_check" CHECK (category in ('S', 'Z', 'E', 'O')),
	CONSTRAINT "tax_rates_zero_when_not_standard" CHECK (category = 'S' or (rate = 0 and reason is not null))
);
--> statement-breakpoint
ALTER TABLE "tax_rates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"storage_version" text,
	"storage_key" text NOT NULL,
	"name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size" bigint NOT NULL,
	"ready_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "files_storage_key_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
ALTER TABLE "files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 8 NOT NULL,
	"claim_token" uuid,
	"locked_until" timestamp with time zone,
	"last_error" text,
	"idempotency_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "jobs_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"href" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_internal_href" CHECK (href is null or href ~ '^/([^/\\]|$)')
);
--> statement-breakpoint
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "saved_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"list" text NOT NULL,
	"name" text NOT NULL,
	"query" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_views_name_key" UNIQUE("org_id","user_id","list","name")
);
--> statement-breakpoint
ALTER TABLE "saved_views" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"type" text NOT NULL,
	"name" text NOT NULL,
	"name_en" text,
	"email" text,
	"phone" text,
	"vat_number" text,
	"id_scheme" text,
	"id_number" text,
	"building_no" text,
	"street" text,
	"district" text,
	"city" text,
	"postal_code" text,
	"country" char(2) DEFAULT 'SA' NOT NULL,
	"notes" text,
	"archived_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"search_text" text GENERATED ALWAYS AS (app.normalize_text(name || ' ' || coalesce(name_en, '') || ' ' || coalesce(phone, '') || ' ' || coalesce(email, '') || ' ' || coalesce(vat_number, '') || ' ' || coalesce(id_number, ''))) STORED,
	CONSTRAINT "customers_org_id_key" UNIQUE("org_id","id"),
	CONSTRAINT "customers_type_check" CHECK (type in ('business', 'individual'))
);
--> statement-breakpoint
ALTER TABLE "customers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"name_en" text,
	"sku" text,
	"description" text,
	"unit" text NOT NULL,
	"unit_price" numeric(18, 4) NOT NULL,
	"tax_rate_id" uuid NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"search_text" text GENERATED ALWAYS AS (app.normalize_text(name || ' ' || coalesce(name_en, '') || ' ' || coalesce(sku, ''))) STORED,
	CONSTRAINT "products_org_id_key" UNIQUE("org_id","id"),
	CONSTRAINT "products_org_sku_key" UNIQUE("org_id","sku"),
	CONSTRAINT "products_kind_check" CHECK (kind in ('product', 'service')),
	CONSTRAINT "products_price_check" CHECK (unit_price >= 0)
);
--> statement-breakpoint
ALTER TABLE "products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "gateway_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"link_id" uuid NOT NULL,
	"gateway" text NOT NULL,
	"gateway_ref" text NOT NULL,
	"amount" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"payment_id" uuid,
	"handled_at" timestamp with time zone,
	"handled_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gateway_receipts_ref_key" UNIQUE("org_id","gateway","gateway_ref")
);
--> statement-breakpoint
ALTER TABLE "gateway_receipts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoice_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"product_id" uuid,
	"name" text NOT NULL,
	"name_en" text,
	"description" text,
	"quantity" numeric(18, 4) NOT NULL,
	"unit" text NOT NULL,
	"unit_price" numeric(18, 4) NOT NULL,
	"discount_percent" numeric(5, 2) DEFAULT '0' NOT NULL,
	"discount_amount" bigint NOT NULL,
	"net" bigint NOT NULL,
	"tax_rate" numeric(5, 2) NOT NULL,
	"tax_category" text NOT NULL,
	"tax_reason_code" text,
	"tax_reason" text,
	"tax_amount" bigint NOT NULL,
	"tax_rate_id" uuid NOT NULL,
	"original_line_id" uuid,
	CONSTRAINT "invoice_lines_position_key" UNIQUE("invoice_id","position"),
	CONSTRAINT "invoice_lines_check" CHECK (quantity > 0 and unit_price >= 0 and discount_percent between 0 and 100 and net >= 0)
);
--> statement-breakpoint
ALTER TABLE "invoice_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoice_taxes" (
	"org_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"category" text NOT NULL,
	"rate" numeric(5, 2) NOT NULL,
	"reason_code" text DEFAULT '' NOT NULL,
	"reason" text,
	"taxable" bigint NOT NULL,
	"tax" bigint NOT NULL,
	"taxable_base" bigint NOT NULL,
	"tax_base" bigint NOT NULL,
	CONSTRAINT "invoice_taxes_invoice_id_category_rate_reason_code_pk" PRIMARY KEY("invoice_id","category","rate","reason_code")
);
--> statement-breakpoint
ALTER TABLE "invoice_taxes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"kind" text DEFAULT 'invoice' NOT NULL,
	"tax_type" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"customer_id" uuid NOT NULL,
	"buyer" jsonb NOT NULL,
	"currency" char(3) NOT NULL,
	"discount_type" text DEFAULT 'percent' NOT NULL,
	"discount_value" numeric(18, 4) DEFAULT '0' NOT NULL,
	"subtotal" bigint NOT NULL,
	"discount_total" bigint NOT NULL,
	"taxable_total" bigint NOT NULL,
	"tax_total" bigint NOT NULL,
	"total" bigint NOT NULL,
	"notes" text,
	"terms" text,
	"seq" bigint,
	"number" text,
	"issue_seq" bigint,
	"issued_at" timestamp with time zone,
	"issue_date" date,
	"issued_by" uuid,
	"seller" jsonb,
	"bank" jsonb,
	"qr" text,
	"supply_date" date,
	"due_date" date,
	"base_currency" char(3) NOT NULL,
	"exchange_rate" numeric(18, 8) DEFAULT '1' NOT NULL,
	"tax_total_base" bigint NOT NULL,
	"total_base" bigint NOT NULL,
	"reference" text,
	"original_invoice_id" uuid,
	"credit_reason_code" text,
	"credit_reason" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"search_text" text GENERATED ALWAYS AS (app.normalize_text(coalesce(number, '') || ' ' || coalesce(reference, '') || ' ' || coalesce(buyer ->> 'name', '') || ' ' || coalesce(buyer ->> 'nameEn', ''))) STORED,
	CONSTRAINT "invoices_org_id_key" UNIQUE("org_id","id"),
	CONSTRAINT "invoices_number_key" UNIQUE("org_id","kind","seq"),
	CONSTRAINT "invoices_number_text_key" UNIQUE("org_id","number"),
	CONSTRAINT "invoices_issue_seq_key" UNIQUE("org_id","issue_seq"),
	CONSTRAINT "invoices_kind_check" CHECK (kind in ('invoice', 'credit_note') and tax_type in ('standard', 'simplified') and status in ('draft', 'issued')),
	CONSTRAINT "invoices_credit_check" CHECK ((kind = 'credit_note') = (original_invoice_id is not null)),
	CONSTRAINT "invoices_amounts_check" CHECK (subtotal >= 0 and discount_total >= 0 and discount_total <= subtotal and tax_total >= 0 and total < 9007199254740991),
	CONSTRAINT "invoices_rate_check" CHECK (exchange_rate > 0 and (currency = base_currency) = (exchange_rate = 1))
);
--> statement-breakpoint
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "payment_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"gateway" text NOT NULL,
	"gateway_ref" text,
	"url" text,
	"amount" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"status" text DEFAULT 'creating' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_links_ref_key" UNIQUE("gateway","gateway_ref"),
	CONSTRAINT "payment_links_ref_check" CHECK (status in ('creating', 'closed') or (gateway_ref is not null and url is not null))
);
--> statement-breakpoint
ALTER TABLE "payment_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"kind" text DEFAULT 'payment' NOT NULL,
	"amount" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"method" text NOT NULL,
	"paid_on" date NOT NULL,
	"reference" text,
	"note" text,
	"seq" bigint,
	"number" text,
	"gateway" text,
	"gateway_ref" text,
	"voided_at" timestamp with time zone,
	"voided_by" uuid,
	"void_reason" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_number_key" UNIQUE("org_id","seq"),
	CONSTRAINT "payments_gateway_key" UNIQUE("org_id","gateway","gateway_ref"),
	CONSTRAINT "payments_amount_check" CHECK (amount > 0),
	CONSTRAINT "payments_kind_check" CHECK (kind in ('payment', 'refund'))
);
--> statement-breakpoint
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "quotation_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"quotation_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"product_id" uuid,
	"name" text NOT NULL,
	"name_en" text,
	"description" text,
	"quantity" numeric(18, 4) NOT NULL,
	"unit" text NOT NULL,
	"unit_price" numeric(18, 4) NOT NULL,
	"discount_percent" numeric(5, 2) DEFAULT '0' NOT NULL,
	"discount_amount" bigint NOT NULL,
	"net" bigint NOT NULL,
	"tax_rate" numeric(5, 2) NOT NULL,
	"tax_category" text NOT NULL,
	"tax_reason_code" text,
	"tax_reason" text,
	"tax_amount" bigint NOT NULL,
	"tax_rate_id" uuid NOT NULL,
	CONSTRAINT "quotation_lines_position_key" UNIQUE("quotation_id","position"),
	CONSTRAINT "quotation_lines_check" CHECK (quantity > 0 and unit_price >= 0 and discount_percent between 0 and 100 and net >= 0)
);
--> statement-breakpoint
ALTER TABLE "quotation_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "quotations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"seq" bigint,
	"number" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"customer_id" uuid NOT NULL,
	"buyer" jsonb NOT NULL,
	"currency" char(3) NOT NULL,
	"discount_type" text DEFAULT 'percent' NOT NULL,
	"discount_value" numeric(18, 4) DEFAULT '0' NOT NULL,
	"subtotal" bigint NOT NULL,
	"discount_total" bigint NOT NULL,
	"taxable_total" bigint NOT NULL,
	"tax_total" bigint NOT NULL,
	"total" bigint NOT NULL,
	"notes" text,
	"terms" text,
	"issue_date" date NOT NULL,
	"valid_until" date NOT NULL,
	"reference" text,
	"converted_invoice_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"search_text" text GENERATED ALWAYS AS (app.normalize_text(coalesce(number, '') || ' ' || coalesce(reference, '') || ' ' || coalesce(buyer ->> 'name', '') || ' ' || coalesce(buyer ->> 'nameEn', ''))) STORED,
	CONSTRAINT "quotations_org_id_key" UNIQUE("org_id","id"),
	CONSTRAINT "quotations_number_key" UNIQUE("org_id","seq"),
	CONSTRAINT "quotations_status_check" CHECK (status in ('draft', 'sent', 'accepted', 'rejected')),
	CONSTRAINT "quotations_dates_check" CHECK (valid_until >= issue_date)
);
--> statement-breakpoint
ALTER TABLE "quotations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "two_factors" ADD CONSTRAINT "two_factors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_org_id_role_id_roles_org_id_id_fk" FOREIGN KEY ("org_id","role_id") REFERENCES "public"."roles"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_org_id_role_id_roles_org_id_id_fk" FOREIGN KEY ("org_id","role_id") REFERENCES "public"."roles"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_org_id_role_id_roles_org_id_id_fk" FOREIGN KEY ("org_id","role_id") REFERENCES "public"."roles"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_counters" ADD CONSTRAINT "document_counters_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_rates" ADD CONSTRAINT "tax_rates_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_org_id_tax_rate_id_tax_rates_org_id_id_fk" FOREIGN KEY ("org_id","tax_rate_id") REFERENCES "public"."tax_rates"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gateway_receipts" ADD CONSTRAINT "gateway_receipts_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gateway_receipts" ADD CONSTRAINT "gateway_receipts_org_id_invoice_id_invoices_org_id_id_fk" FOREIGN KEY ("org_id","invoice_id") REFERENCES "public"."invoices"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_org_id_invoice_id_invoices_org_id_id_fk" FOREIGN KEY ("org_id","invoice_id") REFERENCES "public"."invoices"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_org_id_product_id_products_org_id_id_fk" FOREIGN KEY ("org_id","product_id") REFERENCES "public"."products"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_org_id_tax_rate_id_tax_rates_org_id_id_fk" FOREIGN KEY ("org_id","tax_rate_id") REFERENCES "public"."tax_rates"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_taxes" ADD CONSTRAINT "invoice_taxes_org_id_invoice_id_invoices_org_id_id_fk" FOREIGN KEY ("org_id","invoice_id") REFERENCES "public"."invoices"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_org_id_customer_id_customers_org_id_id_fk" FOREIGN KEY ("org_id","customer_id") REFERENCES "public"."customers"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_org_id_original_invoice_id_invoices_org_id_id_fk" FOREIGN KEY ("org_id","original_invoice_id") REFERENCES "public"."invoices"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_links" ADD CONSTRAINT "payment_links_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_links" ADD CONSTRAINT "payment_links_org_id_invoice_id_invoices_org_id_id_fk" FOREIGN KEY ("org_id","invoice_id") REFERENCES "public"."invoices"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_org_id_invoice_id_invoices_org_id_id_fk" FOREIGN KEY ("org_id","invoice_id") REFERENCES "public"."invoices"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_lines" ADD CONSTRAINT "quotation_lines_org_id_quotation_id_quotations_org_id_id_fk" FOREIGN KEY ("org_id","quotation_id") REFERENCES "public"."quotations"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_lines" ADD CONSTRAINT "quotation_lines_org_id_product_id_products_org_id_id_fk" FOREIGN KEY ("org_id","product_id") REFERENCES "public"."products"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_lines" ADD CONSTRAINT "quotation_lines_org_id_tax_rate_id_tax_rates_org_id_id_fk" FOREIGN KEY ("org_id","tax_rate_id") REFERENCES "public"."tax_rates"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_org_id_customer_id_customers_org_id_id_fk" FOREIGN KEY ("org_id","customer_id") REFERENCES "public"."customers"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounts_user_idx" ON "accounts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "two_factors_user_idx" ON "two_factors" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verifications_identifier_idx" ON "verifications" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "invitations_org_idx" ON "invitations" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_one_open" ON "invitations" USING btree ("org_id","email") WHERE accepted_at is null and revoked_at is null;--> statement-breakpoint
CREATE INDEX "members_user_idx" ON "members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "audit_log_org_time_idx" ON "audit_log" USING btree ("org_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("org_id","entity_type","entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tax_rates_one_default" ON "tax_rates" USING btree ("org_id") WHERE is_default;--> statement-breakpoint
CREATE INDEX "files_entity_idx" ON "files" USING btree ("org_id","scope","entity_id");--> statement-breakpoint
CREATE INDEX "jobs_ready_idx" ON "jobs" USING btree ("run_at") WHERE status in ('queued', 'running');--> statement-breakpoint
CREATE INDEX "jobs_org_idx" ON "jobs" USING btree ("org_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("org_id","user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "customers_org_created_idx" ON "customers" USING btree ("org_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "customers_search_idx" ON "customers" USING gin (search_text gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "products_org_created_idx" ON "products" USING btree ("org_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "products_search_idx" ON "products" USING gin (search_text gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "gateway_receipts_invoice_idx" ON "gateway_receipts" USING btree ("org_id","invoice_id");--> statement-breakpoint
CREATE INDEX "invoice_lines_product_idx" ON "invoice_lines" USING btree ("org_id","product_id");--> statement-breakpoint
CREATE INDEX "invoices_org_created_idx" ON "invoices" USING btree ("org_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "invoices_org_issue_date_idx" ON "invoices" USING btree ("org_id","issue_date");--> statement-breakpoint
CREATE INDEX "invoices_customer_idx" ON "invoices" USING btree ("org_id","customer_id");--> statement-breakpoint
CREATE INDEX "invoices_original_idx" ON "invoices" USING btree ("org_id","original_invoice_id");--> statement-breakpoint
CREATE INDEX "invoices_search_idx" ON "invoices" USING gin (search_text gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "payment_links_one_open" ON "payment_links" USING btree ("org_id","invoice_id","gateway","amount") WHERE status in ('creating', 'open');--> statement-breakpoint
CREATE INDEX "payment_links_invoice_idx" ON "payment_links" USING btree ("org_id","invoice_id");--> statement-breakpoint
CREATE INDEX "payments_invoice_idx" ON "payments" USING btree ("org_id","invoice_id");--> statement-breakpoint
CREATE INDEX "payments_date_idx" ON "payments" USING btree ("org_id","paid_on");--> statement-breakpoint
CREATE INDEX "quotations_org_created_idx" ON "quotations" USING btree ("org_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "quotations_customer_idx" ON "quotations" USING btree ("org_id","customer_id");--> statement-breakpoint
CREATE INDEX "quotations_search_idx" ON "quotations" USING gin (search_text gin_trgm_ops);--> statement-breakpoint
CREATE VIEW "public"."invoice_balances" WITH (security_invoker = true) AS (
    select i.id as invoice_id, i.org_id, p.paid, c.credited, i.total - c.credited - p.paid as balance,
      case
        when i.total - c.credited - p.paid < 0 then 'overpaid'
        when c.credited = i.total and p.paid = 0 and i.total > 0 then 'credited'
        when i.total - c.credited - p.paid = 0 then 'paid'
        when p.paid > 0 then 'partial'
        else 'unpaid'
      end as payment_status
    from invoices i
    cross join lateral (
      select coalesce(sum(case when kind = 'refund' then -amount else amount end), 0)::bigint as paid
      from payments where org_id = i.org_id and invoice_id = i.id and voided_at is null
    ) p
    cross join lateral (
      select coalesce(sum(total), 0)::bigint as credited
      from invoices n where n.org_id = i.org_id and n.original_invoice_id = i.id and n.status = 'issued'
    ) c
    where i.kind = 'invoice' and i.status = 'issued'
  );--> statement-breakpoint
CREATE POLICY "accounts_app" ON "accounts" AS PERMISSIVE FOR ALL TO "app_user" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "rate_counters_app" ON "rate_counters" AS PERMISSIVE FOR ALL TO "app_user" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "rate_limits_app" ON "rate_limits" AS PERMISSIVE FOR ALL TO "app_user" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "sessions_app" ON "sessions" AS PERMISSIVE FOR ALL TO "app_user" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "two_factors_app" ON "two_factors" AS PERMISSIVE FOR ALL TO "app_user" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "users_app" ON "users" AS PERMISSIVE FOR ALL TO "app_user" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "verifications_app" ON "verifications" AS PERMISSIVE FOR ALL TO "app_user" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "invitations_read" ON "invitations" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('members.manage')));--> statement-breakpoint
CREATE POLICY "invitations_insert" ON "invitations" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('members.manage')) and app.covers_role(role_id) and invited_by = (select app.user_id()) and accepted_at is null);--> statement-breakpoint
CREATE POLICY "invitations_update" ON "invitations" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('members.manage')) and app.covers_role(role_id)) WITH CHECK (org_id = (select app.org_id()) and (select app.can('members.manage')) and app.covers_role(role_id));--> statement-breakpoint
CREATE POLICY "members_read" ON "members" AS PERMISSIVE FOR SELECT TO "app_user" USING (user_id = (select app.user_id()) or (org_id = (select app.org_id()) and (select app.can('members.read'))));--> statement-breakpoint
CREATE POLICY "members_update" ON "members" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('members.manage')) and app.covers_role(role_id)) WITH CHECK (org_id = (select app.org_id()) and (select app.can('members.manage')) and app.covers_role(role_id));--> statement-breakpoint
CREATE POLICY "organisations_read" ON "organisations" AS PERMISSIVE FOR SELECT TO "app_user" USING ((select app.is_system()) or id in (select app.my_org_ids()));--> statement-breakpoint
CREATE POLICY "organisations_update" ON "organisations" AS PERMISSIVE FOR UPDATE TO "app_user" USING (id = (select app.org_id()) and (select app.can('settings.manage'))) WITH CHECK (id = (select app.org_id()) and (select app.can('settings.manage')));--> statement-breakpoint
CREATE POLICY "role_permissions_read" ON "role_permissions" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.is_member()));--> statement-breakpoint
CREATE POLICY "role_permissions_insert" ON "role_permissions" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('roles.manage')) and app.can(permission) and app.covers_role(role_id));--> statement-breakpoint
CREATE POLICY "role_permissions_delete" ON "role_permissions" AS PERMISSIVE FOR DELETE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('roles.manage')) and app.can(permission) and app.covers_role(role_id));--> statement-breakpoint
CREATE POLICY "roles_read" ON "roles" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.is_member()));--> statement-breakpoint
CREATE POLICY "roles_insert" ON "roles" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('roles.manage')) and not is_owner);--> statement-breakpoint
CREATE POLICY "roles_update" ON "roles" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('roles.manage')) and not is_owner and app.covers_role(id)) WITH CHECK (org_id = (select app.org_id()) and (select app.can('roles.manage')) and not is_owner and app.covers_role(id));--> statement-breakpoint
CREATE POLICY "roles_delete" ON "roles" AS PERMISSIVE FOR DELETE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('roles.manage')) and not is_owner and app.covers_role(id));--> statement-breakpoint
CREATE POLICY "audit_log_read" ON "audit_log" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('audit.read')));--> statement-breakpoint
CREATE POLICY "audit_log_insert" ON "audit_log" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.is_member()) and (actor_id = (select app.user_id()) or (select app.is_system())));--> statement-breakpoint
CREATE POLICY "document_counters_read" ON "document_counters" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.is_member()));--> statement-breakpoint
CREATE POLICY "document_counters_insert" ON "document_counters" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('settings.manage')));--> statement-breakpoint
CREATE POLICY "document_counters_update" ON "document_counters" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('settings.manage'))) WITH CHECK (org_id = (select app.org_id()) and (select app.can('settings.manage')));--> statement-breakpoint
CREATE POLICY "settings_read" ON "settings" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.is_member()));--> statement-breakpoint
CREATE POLICY "settings_insert" ON "settings" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('settings.manage')));--> statement-breakpoint
CREATE POLICY "settings_update" ON "settings" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('settings.manage'))) WITH CHECK (org_id = (select app.org_id()) and (select app.can('settings.manage')));--> statement-breakpoint
CREATE POLICY "tax_rates_read" ON "tax_rates" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.is_member()));--> statement-breakpoint
CREATE POLICY "tax_rates_insert" ON "tax_rates" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('settings.manage')));--> statement-breakpoint
CREATE POLICY "tax_rates_update" ON "tax_rates" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('settings.manage'))) WITH CHECK (org_id = (select app.org_id()) and (select app.can('settings.manage')));--> statement-breakpoint
CREATE POLICY "files_read" ON "files" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and case when scope = 'organisation' then app.is_member() else app.can(scope || '.read') end);--> statement-breakpoint
CREATE POLICY "files_insert" ON "files" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and case when scope = 'organisation' then app.can('settings.manage') else app.can(scope || '.write') end);--> statement-breakpoint
CREATE POLICY "files_update" ON "files" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and case when scope = 'organisation' then app.can('settings.manage') else app.can(scope || '.write') end) WITH CHECK (org_id = (select app.org_id()) and case when scope = 'organisation' then app.can('settings.manage') else app.can(scope || '.write') end);--> statement-breakpoint
CREATE POLICY "files_delete" ON "files" AS PERMISSIVE FOR DELETE TO "app_user" USING (org_id = (select app.org_id()) and case when scope = 'organisation' then app.can('settings.manage') else app.can(scope || '.write') end);--> statement-breakpoint
CREATE POLICY "jobs_read" ON "jobs" AS PERMISSIVE FOR SELECT TO "app_user" USING ((select app.is_system()) or (org_id = (select app.org_id()) and (select app.can('jobs.manage'))));--> statement-breakpoint
CREATE POLICY "jobs_insert" ON "jobs" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK ((select app.is_system()) or (org_id = (select app.org_id()) and (select app.is_member())));--> statement-breakpoint
CREATE POLICY "jobs_update" ON "jobs" AS PERMISSIVE FOR UPDATE TO "app_user" USING ((select app.is_system()) or (org_id = (select app.org_id()) and (select app.can('jobs.manage')))) WITH CHECK ((select app.is_system()) or (org_id = (select app.org_id()) and (select app.can('jobs.manage'))));--> statement-breakpoint
CREATE POLICY "jobs_delete" ON "jobs" AS PERMISSIVE FOR DELETE TO "app_user" USING ((select app.is_system()));--> statement-breakpoint
CREATE POLICY "notifications_read" ON "notifications" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.is_member()) and (user_id = (select app.user_id()) or (select app.is_system())));--> statement-breakpoint
CREATE POLICY "notifications_insert" ON "notifications" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.is_member()));--> statement-breakpoint
CREATE POLICY "notifications_update" ON "notifications" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.is_member()) and user_id = (select app.user_id())) WITH CHECK (org_id = (select app.org_id()) and (select app.is_member()) and user_id = (select app.user_id()));--> statement-breakpoint
CREATE POLICY "notifications_delete" ON "notifications" AS PERMISSIVE FOR DELETE TO "app_user" USING (org_id = (select app.org_id()) and (select app.is_system()));--> statement-breakpoint
CREATE POLICY "saved_views_read" ON "saved_views" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.is_member()) and user_id = (select app.user_id()));--> statement-breakpoint
CREATE POLICY "saved_views_insert" ON "saved_views" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.is_member()) and user_id = (select app.user_id()));--> statement-breakpoint
CREATE POLICY "saved_views_update" ON "saved_views" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.is_member()) and user_id = (select app.user_id())) WITH CHECK (org_id = (select app.org_id()) and (select app.is_member()) and user_id = (select app.user_id()));--> statement-breakpoint
CREATE POLICY "saved_views_delete" ON "saved_views" AS PERMISSIVE FOR DELETE TO "app_user" USING (org_id = (select app.org_id()) and (select app.is_member()) and user_id = (select app.user_id()));--> statement-breakpoint
CREATE POLICY "customers_read" ON "customers" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('customers.read')));--> statement-breakpoint
CREATE POLICY "customers_insert" ON "customers" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('customers.write')));--> statement-breakpoint
CREATE POLICY "customers_update" ON "customers" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('customers.write'))) WITH CHECK (org_id = (select app.org_id()) and (select app.can('customers.write')));--> statement-breakpoint
CREATE POLICY "products_read" ON "products" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('products.read')));--> statement-breakpoint
CREATE POLICY "products_insert" ON "products" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('products.write')));--> statement-breakpoint
CREATE POLICY "products_update" ON "products" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('products.write'))) WITH CHECK (org_id = (select app.org_id()) and (select app.can('products.write')));--> statement-breakpoint
CREATE POLICY "gateway_receipts_read" ON "gateway_receipts" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('invoices.read')));--> statement-breakpoint
CREATE POLICY "gateway_receipts_insert" ON "gateway_receipts" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.is_system()));--> statement-breakpoint
CREATE POLICY "gateway_receipts_update" ON "gateway_receipts" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('payments.record'))) WITH CHECK (org_id = (select app.org_id()) and (select app.can('payments.record')));--> statement-breakpoint
CREATE POLICY "invoice_lines_read" ON "invoice_lines" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('invoices.read')));--> statement-breakpoint
CREATE POLICY "invoice_lines_insert" ON "invoice_lines" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('invoices.write')));--> statement-breakpoint
CREATE POLICY "invoice_lines_update" ON "invoice_lines" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('invoices.write'))) WITH CHECK (org_id = (select app.org_id()) and (select app.can('invoices.write')));--> statement-breakpoint
CREATE POLICY "invoice_lines_delete" ON "invoice_lines" AS PERMISSIVE FOR DELETE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('invoices.write')));--> statement-breakpoint
CREATE POLICY "invoice_taxes_read" ON "invoice_taxes" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('invoices.read')));--> statement-breakpoint
CREATE POLICY "invoice_taxes_insert" ON "invoice_taxes" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('invoices.write')));--> statement-breakpoint
CREATE POLICY "invoice_taxes_update" ON "invoice_taxes" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('invoices.write'))) WITH CHECK (org_id = (select app.org_id()) and (select app.can('invoices.write')));--> statement-breakpoint
CREATE POLICY "invoice_taxes_delete" ON "invoice_taxes" AS PERMISSIVE FOR DELETE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('invoices.write')));--> statement-breakpoint
CREATE POLICY "invoices_read" ON "invoices" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('invoices.read')));--> statement-breakpoint
CREATE POLICY "invoices_insert" ON "invoices" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('invoices.write')));--> statement-breakpoint
CREATE POLICY "invoices_update" ON "invoices" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('invoices.write'))) WITH CHECK (org_id = (select app.org_id()) and (select app.can('invoices.write')));--> statement-breakpoint
CREATE POLICY "invoices_delete" ON "invoices" AS PERMISSIVE FOR DELETE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('invoices.write')));--> statement-breakpoint
CREATE POLICY "payment_links_read" ON "payment_links" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('invoices.read')));--> statement-breakpoint
CREATE POLICY "payment_links_insert" ON "payment_links" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('payments.record')));--> statement-breakpoint
CREATE POLICY "payment_links_update" ON "payment_links" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('payments.record'))) WITH CHECK (org_id = (select app.org_id()) and (select app.can('payments.record')));--> statement-breakpoint
CREATE POLICY "payments_read" ON "payments" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('invoices.read')));--> statement-breakpoint
CREATE POLICY "payments_insert" ON "payments" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('payments.record')));--> statement-breakpoint
CREATE POLICY "payments_update" ON "payments" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('payments.void'))) WITH CHECK (org_id = (select app.org_id()) and (select app.can('payments.void')));--> statement-breakpoint
CREATE POLICY "quotation_lines_read" ON "quotation_lines" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('quotations.read')));--> statement-breakpoint
CREATE POLICY "quotation_lines_insert" ON "quotation_lines" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('quotations.write')));--> statement-breakpoint
CREATE POLICY "quotation_lines_update" ON "quotation_lines" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('quotations.write'))) WITH CHECK (org_id = (select app.org_id()) and (select app.can('quotations.write')));--> statement-breakpoint
CREATE POLICY "quotation_lines_delete" ON "quotation_lines" AS PERMISSIVE FOR DELETE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('quotations.write')));--> statement-breakpoint
CREATE POLICY "quotations_read" ON "quotations" AS PERMISSIVE FOR SELECT TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('quotations.read')));--> statement-breakpoint
CREATE POLICY "quotations_insert" ON "quotations" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK (org_id = (select app.org_id()) and (select app.can('quotations.write')));--> statement-breakpoint
CREATE POLICY "quotations_update" ON "quotations" AS PERMISSIVE FOR UPDATE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('quotations.write'))) WITH CHECK (org_id = (select app.org_id()) and (select app.can('quotations.write')));--> statement-breakpoint
CREATE POLICY "quotations_delete" ON "quotations" AS PERMISSIVE FOR DELETE TO "app_user" USING (org_id = (select app.org_id()) and (select app.can('quotations.write')));