CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_user` ON `account` (`user_id`);--> statement-breakpoint
CREATE INDEX `account_provider` ON `account` (`provider_id`,`account_id`);--> statement-breakpoint
CREATE TABLE `agent_action` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`source` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`detail` text NOT NULL,
	`status` text DEFAULT 'suggested' NOT NULL,
	`target_type` text,
	`target_id` text,
	`payload` text DEFAULT '{}' NOT NULL,
	`undo` text,
	`impact` integer,
	`run_id` text,
	`applied_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `agent_action_program` ON `agent_action` (`program_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `agent_action_program_status` ON `agent_action` (`program_id`,`status`);--> statement-breakpoint
CREATE TABLE `api_key` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`prefix` text NOT NULL,
	`hash` text NOT NULL,
	`scopes` text NOT NULL,
	`created_by` text,
	`last_used_at` integer,
	`revoked_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `api_key_hash_unique` ON `api_key` (`hash`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`actor_type` text NOT NULL,
	`actor_id` text,
	`action` text NOT NULL,
	`target_type` text,
	`target_id` text,
	`data` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `audit_ws_created` ON `audit_log` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `audit_created` ON `audit_log` (`created_at`);--> statement-breakpoint
CREATE TABLE `billing_connection` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`provider` text NOT NULL,
	`mode` text NOT NULL,
	`account_id` text,
	`secret_enc` text,
	`webhook_secret_enc` text,
	`webhook_endpoint_id` text,
	`livemode` integer DEFAULT false NOT NULL,
	`last_event_at` integer,
	`imported_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_conn_ws_provider` ON `billing_connection` (`workspace_id`,`provider`);--> statement-breakpoint
CREATE TABLE `billing_customer` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`provider` text NOT NULL,
	`external_id` text NOT NULL,
	`email` text,
	`name` text,
	`lifetime_value` integer DEFAULT 0 NOT NULL,
	`currency` text DEFAULT 'usd' NOT NULL,
	`active_subscription` integer DEFAULT false NOT NULL,
	`customer_since` integer,
	`metadata` text,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_customer_ext` ON `billing_customer` (`workspace_id`,`external_id`);--> statement-breakpoint
CREATE TABLE `billing_price` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`provider` text NOT NULL,
	`external_id` text NOT NULL,
	`product_name` text NOT NULL,
	`unit_amount` integer,
	`currency` text NOT NULL,
	`interval` text,
	`active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_price_ext` ON `billing_price` (`workspace_id`,`external_id`);--> statement-breakpoint
CREATE TABLE `bounty_submission` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`partner_id` text NOT NULL,
	`url` text NOT NULL,
	`note` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaign`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`partner_id`) REFERENCES `partner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `campaign` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`rule` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer,
	`prompt` text,
	`settled_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `charge_link` (
	`workspace_id` text NOT NULL,
	`provider` text NOT NULL,
	`payment_id` text NOT NULL,
	`charge_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`workspace_id`, `provider`, `charge_id`)
);
--> statement-breakpoint
CREATE INDEX `charge_link_payment` ON `charge_link` (`payment_id`);--> statement-breakpoint
CREATE TABLE `click` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`partner_id` text NOT NULL,
	`link_id` text,
	`visitor_id` text NOT NULL,
	`ip_hash` text,
	`user_agent` text,
	`referrer` text,
	`landing_url` text,
	`country` text,
	`sub_id` text,
	`utm` text,
	`is_bot` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`partner_id`) REFERENCES `partner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `click_program_created_cov` ON `click` (`program_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `click_partner_created_cov` ON `click` (`partner_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `click_visitor_created` ON `click` (`visitor_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `click_link_created` ON `click` (`link_id`,`created_at`) WHERE link_id is not null;--> statement-breakpoint
CREATE TABLE `click_daily` (
	`program_id` text NOT NULL,
	`partner_id` text NOT NULL,
	`day` text NOT NULL,
	`clicks` integer DEFAULT 0 NOT NULL,
	`bots` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`program_id`, `day`, `partner_id`),
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`partner_id`) REFERENCES `partner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `click_daily_partner` ON `click_daily` (`partner_id`,`day`);--> statement-breakpoint
CREATE TABLE `commission` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`partner_id` text NOT NULL,
	`referral_id` text,
	`kind` text NOT NULL,
	`parent_id` text,
	`source_key` text NOT NULL,
	`sale_amount` integer DEFAULT 0 NOT NULL,
	`amount` integer NOT NULL,
	`currency` text NOT NULL,
	`fx_rate` real,
	`charged_amount` integer,
	`status` text DEFAULT 'pending' NOT NULL,
	`hold_until` integer,
	`held_reason` text,
	`campaign_id` text,
	`payout_id` text,
	`external_charge_id` text,
	`description` text,
	`test` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`partner_id`) REFERENCES `partner`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`referral_id`) REFERENCES `referral`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `commission_program_source_key` ON `commission` (`program_id`,`source_key`);--> statement-breakpoint
CREATE INDEX `commission_program_created_cov` ON `commission` (`program_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `commission_ws_created` ON `commission` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `commission_partner_created` ON `commission` (`partner_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `commission_program_status` ON `commission` (`program_id`,`status`);--> statement-breakpoint
CREATE INDEX `commission_charge` ON `commission` (`external_charge_id`);--> statement-breakpoint
CREATE INDEX `commission_pending_hold` ON `commission` (`hold_until`) WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX `commission_payout` ON `commission` (`payout_id`) WHERE payout_id is not null;--> statement-breakpoint
CREATE INDEX `commission_parent` ON `commission` (`parent_id`) WHERE parent_id is not null;--> statement-breakpoint
CREATE INDEX `commission_fx_unknown` ON `commission` (`created_at`) WHERE fx_rate is null;--> statement-breakpoint
CREATE TABLE `content_asset` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`meta` text,
	`generated_by` text DEFAULT 'template' NOT NULL,
	`source_hash` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `email_log` (
	`id` text PRIMARY KEY NOT NULL,
	`to` text NOT NULL,
	`subject` text NOT NULL,
	`program_id` text,
	`message_id` text,
	`status` text NOT NULL,
	`detail` text,
	`preview` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `email_log_created` ON `email_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `email_log_to_created` ON `email_log` (`to`,`created_at`);--> statement-breakpoint
CREATE INDEX `email_log_message` ON `email_log` (`message_id`) WHERE message_id is not null;--> statement-breakpoint
CREATE TABLE `event_log` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`type` text NOT NULL,
	`data` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `event_log_ws` ON `event_log` (`workspace_id`,`id`);--> statement-breakpoint
CREATE TABLE `fraud_flag` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`partner_id` text NOT NULL,
	`referral_id` text,
	`signal` text NOT NULL,
	`score` integer NOT NULL,
	`detail` text NOT NULL,
	`resolution` text DEFAULT 'open' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`partner_id`) REFERENCES `partner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fraud_flag_unique` ON `fraud_flag` (`partner_id`,`signal`,`referral_id`);--> statement-breakpoint
CREATE INDEX `fraud_flag_program_resolution` ON `fraud_flag` (`program_id`,`resolution`);--> statement-breakpoint
CREATE TABLE `invitation` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`email` text NOT NULL,
	`role` text NOT NULL,
	`token_hash` text NOT NULL,
	`invited_by` text,
	`accepted_at` integer,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`invited_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invitation_token_hash_unique` ON `invitation` (`token_hash`);--> statement-breakpoint
CREATE TABLE `job` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`payload` text DEFAULT '{}' NOT NULL,
	`run_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer DEFAULT 8 NOT NULL,
	`locked_at` integer,
	`done_at` integer,
	`failed_at` integer,
	`last_error` text,
	`dedupe_key` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `job_dedupe_key_unique` ON `job` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `job_due` ON `job` (`run_at`) WHERE done_at is null and failed_at is null;--> statement-breakpoint
CREATE INDEX `job_done` ON `job` (`done_at`) WHERE done_at is not null;--> statement-breakpoint
CREATE INDEX `job_failed` ON `job` (`failed_at`) WHERE failed_at is not null;--> statement-breakpoint
CREATE TABLE `kv` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `link` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`partner_id` text NOT NULL,
	`key` text NOT NULL,
	`destination` text NOT NULL,
	`sub_id` text,
	`label` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`partner_id`) REFERENCES `partner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `link_partner` ON `link` (`partner_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `link_program_key` ON `link` (`program_id`,`key`);--> statement-breakpoint
CREATE TABLE `member` (
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`workspace_id`, `user_id`),
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `member_user` ON `member` (`user_id`);--> statement-breakpoint
CREATE TABLE `message` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`partner_id` text,
	`from_partner` integer DEFAULT false NOT NULL,
	`author_id` text,
	`subject` text,
	`body` text NOT NULL,
	`read_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`partner_id`) REFERENCES `partner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `message_program_partner` ON `message` (`program_id`,`partner_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `parked_payment` (
	`workspace_id` text NOT NULL,
	`provider` text NOT NULL,
	`payment_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`event` text NOT NULL,
	`test` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`workspace_id`, `provider`, `payment_id`)
);
--> statement-breakpoint
CREATE INDEX `parked_payment_customer` ON `parked_payment` (`workspace_id`,`customer_id`);--> statement-breakpoint
CREATE TABLE `partner` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`user_id` text,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`website` text,
	`avatar_url` text,
	`country` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`group_id` text,
	`code` text NOT NULL,
	`external_id` text,
	`answers` text DEFAULT '{}' NOT NULL,
	`source` text DEFAULT 'application' NOT NULL,
	`payout_method` text,
	`paypal_email` text,
	`email_commissions` integer DEFAULT true NOT NULL,
	`email_messages` integer DEFAULT true NOT NULL,
	`wise_email` text,
	`stripe_account_id` text,
	`stripe_payouts_enabled` integer DEFAULT false NOT NULL,
	`tax_form_type` text,
	`tax_form_status` text DEFAULT 'missing' NOT NULL,
	`tax_id_enc` text,
	`tax_legal_name` text,
	`tax_address` text,
	`vat_id` text,
	`risk_score` integer DEFAULT 0 NOT NULL,
	`commission_override` integer,
	`recruited_by` text,
	`vat_valid` integer,
	`vat_checked_at` integer,
	`signup_ip_hash` text,
	`notes` text,
	`last_active_at` integer,
	`approved_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`group_id`) REFERENCES `partner_group`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`recruited_by`) REFERENCES `partner`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `partner_program_email` ON `partner` (`program_id`,`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `partner_program_code` ON `partner` (`program_id`,`code`);--> statement-breakpoint
CREATE INDEX `partner_ws` ON `partner` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `partner_email` ON `partner` (`email`);--> statement-breakpoint
CREATE INDEX `partner_user` ON `partner` (`user_id`);--> statement-breakpoint
CREATE INDEX `partner_program_lower_code` ON `partner` (`program_id`,lower("code"));--> statement-breakpoint
CREATE INDEX `partner_program_status` ON `partner` (`program_id`,`status`);--> statement-breakpoint
CREATE INDEX `partner_program_external` ON `partner` (`program_id`,`external_id`) WHERE external_id is not null;--> statement-breakpoint
CREATE INDEX `partner_recruited_by` ON `partner` (`recruited_by`) WHERE recruited_by is not null;--> statement-breakpoint
CREATE UNIQUE INDEX `partner_id_program` ON `partner` (`id`,`program_id`);--> statement-breakpoint
CREATE TABLE `partner_group` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`name` text NOT NULL,
	`rank` integer DEFAULT 0 NOT NULL,
	`commission_type` text,
	`commission_value` integer,
	`promote_at_revenue` integer,
	`is_default` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `partner_group_id_program` ON `partner_group` (`id`,`program_id`);--> statement-breakpoint
CREATE TABLE `payout` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`partner_id` text NOT NULL,
	`amount` integer NOT NULL,
	`currency` text NOT NULL,
	`method` text NOT NULL,
	`status` text DEFAULT 'awaiting_approval' NOT NULL,
	`external_id` text,
	`failure_reason` text,
	`requested_by` text,
	`approved_by` text,
	`approved_at` integer,
	`paid_at` integer,
	`period_start` integer,
	`period_end` integer,
	`invoice_number` text,
	`test` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`partner_id`) REFERENCES `partner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `payout_program_status_paid` ON `payout` (`program_id`,`status`,`paid_at`);--> statement-breakpoint
CREATE INDEX `payout_partner` ON `payout` (`partner_id`);--> statement-breakpoint
CREATE TABLE `processed_event` (
	`provider` text NOT NULL,
	`event_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`type` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`workspace_id`, `provider`, `event_id`)
);
--> statement-breakpoint
CREATE TABLE `program` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`website_url` text NOT NULL,
	`currency` text DEFAULT 'usd' NOT NULL,
	`commission_type` text DEFAULT 'percent' NOT NULL,
	`commission_value` integer DEFAULT 3000 NOT NULL,
	`commission_duration` text DEFAULT 'months' NOT NULL,
	`commission_months` integer DEFAULT 12 NOT NULL,
	`commission_after_value` integer,
	`product_rates` text DEFAULT '[]' NOT NULL,
	`cookie_days` integer DEFAULT 60 NOT NULL,
	`attribution_model` text DEFAULT 'last_click' NOT NULL,
	`hold_days` integer DEFAULT 30 NOT NULL,
	`min_payout` integer DEFAULT 5000 NOT NULL,
	`payout_schedule` text DEFAULT 'monthly' NOT NULL,
	`payout_methods` text DEFAULT '["stripe","paypal","wise"]' NOT NULL,
	`lead_commission` integer DEFAULT 0 NOT NULL,
	`referral_param` text DEFAULT 'via' NOT NULL,
	`visibility` text DEFAULT 'public' NOT NULL,
	`custom_domain` text,
	`custom_domain_verified_at` integer,
	`brand` text NOT NULL,
	`application_questions` text DEFAULT '[]' NOT NULL,
	`auto_approve` text NOT NULL,
	`double_sided` text NOT NULL,
	`fraud_hold_score` integer DEFAULT 70 NOT NULL,
	`hold_browser_leads` integer DEFAULT false NOT NULL,
	`terms` text,
	`reply_to` text,
	`design_rationale` text,
	`install_verified_at` integer,
	`autopilot_enabled` integer DEFAULT true NOT NULL,
	`autopilot_mode` text DEFAULT 'suggest' NOT NULL,
	`listed_in_network` integer DEFAULT false NOT NULL,
	`category` text,
	`override_rate` integer DEFAULT 0 NOT NULL,
	`payout_two_factor_above` integer DEFAULT 100000 NOT NULL,
	`payout_seq` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `program_slug_unique` ON `program` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `program_custom_domain_verified` ON `program` (`custom_domain`) WHERE custom_domain_verified_at is not null;--> statement-breakpoint
CREATE TABLE `promo_code` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`partner_id` text NOT NULL,
	`code` text NOT NULL,
	`external_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`partner_id`) REFERENCES `partner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `promo_program_code` ON `promo_code` (`program_id`,`code`);--> statement-breakpoint
CREATE INDEX `promo_program_lower_code` ON `promo_code` (`program_id`,lower("code"));--> statement-breakpoint
CREATE TABLE `prospect` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`source` text NOT NULL,
	`name` text NOT NULL,
	`email` text,
	`url` text,
	`reason` text NOT NULL,
	`score` integer DEFAULT 50 NOT NULL,
	`invite_subject` text,
	`invite_body` text,
	`status` text DEFAULT 'new' NOT NULL,
	`sent_at` integer,
	`follow_up_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `prospect_program_email` ON `prospect` (`program_id`,`email`);--> statement-breakpoint
CREATE TABLE `rate_limit` (
	`key` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`reset_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `rate_limit_reset` ON `rate_limit` (`reset_at`);--> statement-breakpoint
CREATE TABLE `referral` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`partner_id` text NOT NULL,
	`click_id` text,
	`visitor_id` text,
	`email` text,
	`name` text,
	`external_customer_id` text,
	`external_subscription_id` text,
	`via` text DEFAULT 'link' NOT NULL,
	`status` text DEFAULT 'lead' NOT NULL,
	`browser_lead` integer DEFAULT false NOT NULL,
	`browser_confirmed_at` integer,
	`ip_hash` text,
	`mrr` integer DEFAULT 0 NOT NULL,
	`revenue` integer DEFAULT 0 NOT NULL,
	`paid_invoices` integer DEFAULT 0 NOT NULL,
	`test` integer DEFAULT false NOT NULL,
	`converted_at` integer,
	`canceled_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`partner_id`) REFERENCES `partner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `referral_program_created` ON `referral` (`program_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `referral_partner_converted` ON `referral` (`partner_id`,`converted_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `referral_program_customer` ON `referral` (`program_id`,`external_customer_id`);--> statement-breakpoint
CREATE INDEX `referral_program_converted` ON `referral` (`program_id`,`converted_at`) WHERE converted_at is not null;--> statement-breakpoint
CREATE INDEX `referral_program_status` ON `referral` (`program_id`,`status`);--> statement-breakpoint
CREATE INDEX `referral_program_lower_email` ON `referral` (`program_id`,lower("email"));--> statement-breakpoint
CREATE INDEX `referral_click` ON `referral` (`click_id`) WHERE click_id is not null;--> statement-breakpoint
CREATE TABLE `report_subscription` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`email` text NOT NULL,
	`frequency` text DEFAULT 'weekly' NOT NULL,
	`last_sent_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `resource` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`title` text NOT NULL,
	`url` text NOT NULL,
	`description` text,
	`file_name` text,
	`file_type` text,
	`file_key` text,
	`file_size` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `saved_view` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`user_id` text NOT NULL,
	`table` text NOT NULL,
	`name` text NOT NULL,
	`query` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `program`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_user` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `two_factor` (
	`id` text PRIMARY KEY NOT NULL,
	`secret` text NOT NULL,
	`backup_codes` text NOT NULL,
	`user_id` text NOT NULL,
	`verified` integer DEFAULT true,
	`failed_verification_count` integer DEFAULT 0,
	`locked_until` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`two_factor_enabled` integer DEFAULT false,
	`address_proven_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier` ON `verification` (`identifier`);--> statement-breakpoint
CREATE TABLE `webhook_delivery` (
	`id` text PRIMARY KEY NOT NULL,
	`endpoint_id` text NOT NULL,
	`event` text NOT NULL,
	`payload` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`response_status` integer,
	`last_error` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`endpoint_id`) REFERENCES `webhook_endpoint`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `delivery_endpoint` ON `webhook_delivery` (`endpoint_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `delivery_failed` ON `webhook_delivery` (`created_at`) WHERE status = 'failed';--> statement-breakpoint
CREATE TABLE `webhook_endpoint` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`url` text NOT NULL,
	`kind` text DEFAULT 'webhook' NOT NULL,
	`secret` text NOT NULL,
	`events` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `workspace` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`plan` text DEFAULT 'free' NOT NULL,
	`billing_customer_id` text,
	`billing_subscription_id` text,
	`billing_status` text,
	`billing_cancel_at` integer,
	`billing_interval` text,
	`billing_region` text,
	`trial_ends_at` integer,
	`ai_month` text,
	`ai_spent_micros` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_slug_unique` ON `workspace` (`slug`);