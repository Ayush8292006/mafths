CREATE TABLE `addresses` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`label` varchar(40) NOT NULL DEFAULT 'Home',
	`name` varchar(150) NOT NULL,
	`phone` varchar(20) NOT NULL,
	`line1` varchar(255) NOT NULL,
	`city` varchar(80) NOT NULL,
	`state` varchar(80) NOT NULL,
	`pincode` varchar(10) NOT NULL,
	`is_default` boolean NOT NULL DEFAULT false,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	`deleted_at` timestamp,
	CONSTRAINT `addresses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`actor_user_id` bigint unsigned,
	`actor_role` varchar(20),
	`action` varchar(80) NOT NULL,
	`entity` varchar(60),
	`entity_id` varchar(60),
	`detail` json,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `cart_items` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`cart_id` bigint unsigned NOT NULL,
	`product_id` bigint unsigned NOT NULL,
	`size` varchar(40) NOT NULL DEFAULT 'Standard',
	`color` varchar(60) NOT NULL DEFAULT 'Default',
	`quantity` int NOT NULL DEFAULT 1,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `cart_items_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_cart_line` UNIQUE(`cart_id`,`product_id`,`size`,`color`)
);
--> statement-breakpoint
CREATE TABLE `carts` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`coupon_code` varchar(40),
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `carts_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_cart_user` UNIQUE(`user_id`)
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`department_id` bigint unsigned NOT NULL,
	`slug` varchar(120) NOT NULL,
	`name` varchar(120) NOT NULL,
	`enabled` boolean NOT NULL DEFAULT true,
	`sort` int NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_cat` UNIQUE(`department_id`,`slug`)
);
--> statement-breakpoint
CREATE TABLE `coin_ledger` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`type` enum('EARN','REDEEM','REFUND_CREDIT','REVERSE','EXPIRE','ADMIN_ADJUST','BONUS') NOT NULL,
	`amount` int NOT NULL,
	`order_id` bigint unsigned,
	`balance_after` int NOT NULL,
	`reason` varchar(255),
	`expires_at` timestamp,
	`ref_key` varchar(120),
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `coin_ledger_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_coin_ref` UNIQUE(`ref_key`)
);
--> statement-breakpoint
CREATE TABLE `customers` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`coin_balance` int NOT NULL DEFAULT 0,
	`consecutive_cancellations` int NOT NULL DEFAULT 0,
	`blocked_reason` varchar(255),
	`blocked_at` timestamp,
	`auto_blocked` boolean NOT NULL DEFAULT false,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `customers_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_customers_user` UNIQUE(`user_id`)
);
--> statement-breakpoint
CREATE TABLE `departments` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`slug` varchar(100) NOT NULL,
	`name` varchar(120) NOT NULL,
	`icon` varchar(40),
	`image` varchar(500),
	`description` varchar(500),
	`enabled` boolean NOT NULL DEFAULT true,
	`sort` int NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `departments_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_dept_slug` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `email_outbox` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`to_email` varchar(190) NOT NULL,
	`subject` varchar(255) NOT NULL,
	`body` text NOT NULL,
	`template` varchar(60),
	`status` enum('QUEUED','SENT','FAILED','PREVIEW') NOT NULL DEFAULT 'QUEUED',
	`error` varchar(500),
	`sent_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `email_outbox_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `keywords` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`term` varchar(120) NOT NULL,
	`pinned` boolean NOT NULL DEFAULT false,
	`hidden` boolean NOT NULL DEFAULT false,
	CONSTRAINT `keywords_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_kw` UNIQUE(`term`)
);
--> statement-breakpoint
CREATE TABLE `order_items` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`order_id` bigint unsigned NOT NULL,
	`sub_order_id` bigint unsigned,
	`product_id` bigint unsigned NOT NULL,
	`vendor_id` bigint unsigned NOT NULL,
	`title` varchar(255) NOT NULL,
	`image` varchar(500),
	`size` varchar(40),
	`color` varchar(60),
	`unit_price_paise` int NOT NULL DEFAULT 0,
	`quantity` int NOT NULL,
	`line_total_paise` int NOT NULL DEFAULT 0,
	`discount_share_paise` int NOT NULL DEFAULT 0,
	`refunded_qty` int NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `order_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `order_status_history` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`order_id` bigint unsigned NOT NULL,
	`sub_order_id` bigint unsigned,
	`status` varchar(40) NOT NULL,
	`note` varchar(500),
	`actor_user_id` bigint unsigned,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `order_status_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`order_no` varchar(30) NOT NULL,
	`customer_user_id` bigint unsigned NOT NULL,
	`address` json NOT NULL,
	`subtotal_paise` int NOT NULL DEFAULT 0,
	`discount_paise` int NOT NULL DEFAULT 0,
	`shipping_paise` int NOT NULL DEFAULT 0,
	`platform_fee_paise` int NOT NULL DEFAULT 0,
	`offer_fee_paise` int NOT NULL DEFAULT 0,
	`gst_paise` int NOT NULL DEFAULT 0,
	`coins_redeemed` int NOT NULL DEFAULT 0,
	`total_paid_paise` int NOT NULL DEFAULT 0,
	`payment_method` enum('ONLINE','COD') NOT NULL DEFAULT 'ONLINE',
	`payment_status` enum('PENDING','PAID','FAILED','COD_PENDING','COD_COLLECTED','REFUNDED','PARTIALLY_REFUNDED') NOT NULL DEFAULT 'PENDING',
	`status` enum('PENDING_PAYMENT','PLACED','CANCELLED','COMPLETED') NOT NULL DEFAULT 'PENDING_PAYMENT',
	`razorpay_order_id` varchar(60),
	`reserved_until` timestamp,
	`coins_earned` int NOT NULL DEFAULT 0,
	`coins_earned_credited` boolean NOT NULL DEFAULT false,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_order_no` UNIQUE(`order_no`)
);
--> statement-breakpoint
CREATE TABLE `password_resets` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`expires_at` timestamp NOT NULL,
	`used_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `password_resets_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_pr_hash` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`order_id` bigint unsigned NOT NULL,
	`razorpay_order_id` varchar(60),
	`razorpay_payment_id` varchar(60),
	`signature_verified` boolean NOT NULL DEFAULT false,
	`method` varchar(30),
	`amount_paise` int NOT NULL DEFAULT 0,
	`status` enum('CREATED','AUTHORIZED','CAPTURED','FAILED','REFUNDED') NOT NULL DEFAULT 'CREATED',
	`raw` json,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `payments_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_pay_rzp` UNIQUE(`razorpay_payment_id`)
);
--> statement-breakpoint
CREATE TABLE `payouts` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`vendor_id` bigint unsigned NOT NULL,
	`amount_paise` int NOT NULL DEFAULT 0,
	`status` enum('PENDING','PAID') NOT NULL DEFAULT 'PENDING',
	`period_start` timestamp,
	`period_end` timestamp,
	`paid_at` timestamp,
	`reference` varchar(80),
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `payouts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `product_reviews` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`product_id` bigint unsigned NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`rating` int NOT NULL,
	`body` text,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `product_reviews_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`vendor_id` bigint unsigned NOT NULL,
	`department_id` bigint unsigned NOT NULL,
	`subcategory_id` bigint unsigned,
	`legacy_id` varchar(40),
	`slug` varchar(190) NOT NULL,
	`title` varchar(255) NOT NULL,
	`brand` varchar(120),
	`description` text,
	`price_paise` int NOT NULL DEFAULT 0,
	`mrp_paise` int NOT NULL DEFAULT 0,
	`stock` int NOT NULL DEFAULT 0,
	`reserved_stock` int NOT NULL DEFAULT 0,
	`variants` json,
	`images` json,
	`specs` json,
	`rating_x100` int NOT NULL DEFAULT 0,
	`reviews_count` int NOT NULL DEFAULT 0,
	`is_deal` boolean NOT NULL DEFAULT false,
	`is_featured` boolean NOT NULL DEFAULT false,
	`is_best_seller` boolean NOT NULL DEFAULT false,
	`is_new` boolean NOT NULL DEFAULT false,
	`delivery_estimate` varchar(80),
	`status` enum('PENDING','APPROVED','REJECTED','DISABLED') NOT NULL DEFAULT 'PENDING',
	`rejection_note` varchar(500),
	`seo_title` varchar(200),
	`seo_description` varchar(400),
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	`deleted_at` timestamp,
	CONSTRAINT `products_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_prod_slug` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `refresh_tokens` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`expires_at` timestamp NOT NULL,
	`revoked_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `refresh_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_rt_hash` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `refunds` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`order_id` bigint unsigned NOT NULL,
	`sub_order_id` bigint unsigned,
	`order_item_id` bigint unsigned,
	`return_id` bigint unsigned,
	`amount_paise` int NOT NULL DEFAULT 0,
	`destination` enum('SOURCE','COINS') NOT NULL,
	`status` enum('PENDING','PROCESSED','FAILED') NOT NULL DEFAULT 'PENDING',
	`razorpay_refund_id` varchar(60),
	`idempotency_key` varchar(120) NOT NULL,
	`reason` varchar(500),
	`breakdown` json,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `refunds_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_refund_idem` UNIQUE(`idempotency_key`)
);
--> statement-breakpoint
CREATE TABLE `returns` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`order_id` bigint unsigned NOT NULL,
	`sub_order_id` bigint unsigned NOT NULL,
	`order_item_id` bigint unsigned NOT NULL,
	`quantity` int NOT NULL DEFAULT 1,
	`reason` varchar(500) NOT NULL,
	`images` json,
	`status` enum('REQUESTED','APPROVED','REJECTED','PICKUP_SCHEDULED','RECEIVED','REFUNDED') NOT NULL DEFAULT 'REQUESTED',
	`decision_note` varchar(500),
	`decided_by` bigint unsigned,
	`pickup_at` timestamp,
	`received_at` timestamp,
	`refund_destination` enum('SOURCE','COINS'),
	`resellable` boolean NOT NULL DEFAULT true,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `returns_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `role_permissions` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`role` enum('SUPER_ADMIN','ADMIN','VENDOR','CUSTOMER') NOT NULL,
	`module` varchar(40) NOT NULL,
	`can_view` boolean NOT NULL DEFAULT false,
	`can_create` boolean NOT NULL DEFAULT false,
	`can_edit` boolean NOT NULL DEFAULT false,
	`can_delete` boolean NOT NULL DEFAULT false,
	`can_approve` boolean NOT NULL DEFAULT false,
	CONSTRAINT `role_permissions_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_role_module` UNIQUE(`role`,`module`)
);
--> statement-breakpoint
CREATE TABLE `search_logs` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned,
	`term` varchar(160) NOT NULL,
	`result_count` int NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `search_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` varchar(80) NOT NULL,
	`value` json NOT NULL,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `settings_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `sub_orders` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`order_id` bigint unsigned NOT NULL,
	`vendor_id` bigint unsigned NOT NULL,
	`sub_no` varchar(40) NOT NULL,
	`status` enum('PLACED','PACKED','SHIPPED','DELIVERED','CANCELLED','RETURN_REQUESTED','RETURNED') NOT NULL DEFAULT 'PLACED',
	`items_total_paise` int NOT NULL DEFAULT 0,
	`shipping_paise` int NOT NULL DEFAULT 0,
	`commission_paise` int NOT NULL DEFAULT 0,
	`vendor_payout_paise` int NOT NULL DEFAULT 0,
	`delivered_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `sub_orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_sub_no` UNIQUE(`sub_no`)
);
--> statement-breakpoint
CREATE TABLE `subcategories` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`category_id` bigint unsigned NOT NULL,
	`slug` varchar(120) NOT NULL,
	`name` varchar(120) NOT NULL,
	`enabled` boolean NOT NULL DEFAULT true,
	`sort` int NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `subcategories_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_sub` UNIQUE(`category_id`,`slug`)
);
--> statement-breakpoint
CREATE TABLE `support_tickets` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`ticket_no` varchar(30) NOT NULL,
	`order_id` bigint unsigned,
	`customer_user_id` bigint unsigned NOT NULL,
	`email` varchar(190) NOT NULL,
	`issue_type` enum('DELIVERY','PRODUCT_ISSUE','PAYMENT','REFUND','RETURN','OTHER') NOT NULL,
	`subject` varchar(200) NOT NULL,
	`status` enum('OPEN','IN_PROGRESS','RESOLVED','CLOSED') NOT NULL DEFAULT 'OPEN',
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `support_tickets_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_ticket_no` UNIQUE(`ticket_no`)
);
--> statement-breakpoint
CREATE TABLE `ticket_attachments` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`ticket_id` bigint unsigned NOT NULL,
	`message_id` bigint unsigned,
	`original_name` varchar(255) NOT NULL,
	`stored_name` varchar(120) NOT NULL,
	`mime` varchar(80) NOT NULL,
	`size_bytes` int NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `ticket_attachments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ticket_messages` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`ticket_id` bigint unsigned NOT NULL,
	`author_user_id` bigint unsigned NOT NULL,
	`author_role` enum('SUPER_ADMIN','ADMIN','VENDOR','CUSTOMER') NOT NULL,
	`body` text NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `ticket_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`role` enum('SUPER_ADMIN','ADMIN','VENDOR','CUSTOMER') NOT NULL,
	`status` enum('ACTIVE','SUSPENDED','BLOCKED') NOT NULL DEFAULT 'ACTIVE',
	`name` varchar(150) NOT NULL,
	`email` varchar(190) NOT NULL,
	`phone` varchar(20),
	`password_hash` varchar(100) NOT NULL,
	`last_login_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	`deleted_at` timestamp,
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_users_email` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `vendor_applications` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`business_name` varchar(150) NOT NULL,
	`owner_name` varchar(150) NOT NULL,
	`email` varchar(190) NOT NULL,
	`phone` varchar(20),
	`city` varchar(80),
	`categories` json NOT NULL,
	`origin_story` text,
	`password_hash` varchar(100) NOT NULL,
	`status` enum('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
	`decision_note` varchar(500),
	`decided_by` bigint unsigned,
	`vendor_id` bigint unsigned,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `vendor_applications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `vendors` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned,
	`slug` varchar(120) NOT NULL,
	`legacy_id` varchar(60),
	`name` varchar(150) NOT NULL,
	`status` enum('PENDING','ACTIVE','SUSPENDED','REJECTED') NOT NULL DEFAULT 'PENDING',
	`commission_bps` int NOT NULL DEFAULT 1200,
	`allowed_categories` json NOT NULL,
	`location` varchar(150),
	`tagline` varchar(255),
	`origin_story` text,
	`description` text,
	`logo` varchar(500),
	`banner` varchar(500),
	`badges` json,
	`verified` boolean NOT NULL DEFAULT false,
	`rating_x100` int NOT NULL DEFAULT 0,
	`reviews_count` int NOT NULL DEFAULT 0,
	`metrics` json,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	`deleted_at` timestamp,
	CONSTRAINT `vendors_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_vendors_slug` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `webhook_events` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`event_id` varchar(120) NOT NULL,
	`type` varchar(60) NOT NULL,
	`payload` json,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `webhook_events_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_webhook_event` UNIQUE(`event_id`)
);
--> statement-breakpoint
CREATE TABLE `wishlists` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`product_id` bigint unsigned NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `wishlists_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_wish` UNIQUE(`user_id`,`product_id`)
);
--> statement-breakpoint
ALTER TABLE `addresses` ADD CONSTRAINT `addresses_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cart_items` ADD CONSTRAINT `cart_items_cart_id_carts_id_fk` FOREIGN KEY (`cart_id`) REFERENCES `carts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cart_items` ADD CONSTRAINT `cart_items_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `carts` ADD CONSTRAINT `carts_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `categories` ADD CONSTRAINT `categories_department_id_departments_id_fk` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `coin_ledger` ADD CONSTRAINT `coin_ledger_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `customers` ADD CONSTRAINT `customers_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_sub_order_id_sub_orders_id_fk` FOREIGN KEY (`sub_order_id`) REFERENCES `sub_orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_vendor_id_vendors_id_fk` FOREIGN KEY (`vendor_id`) REFERENCES `vendors`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_status_history` ADD CONSTRAINT `order_status_history_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_customer_user_id_users_id_fk` FOREIGN KEY (`customer_user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `password_resets` ADD CONSTRAINT `password_resets_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `payments_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payouts` ADD CONSTRAINT `payouts_vendor_id_vendors_id_fk` FOREIGN KEY (`vendor_id`) REFERENCES `vendors`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `product_reviews` ADD CONSTRAINT `product_reviews_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `product_reviews` ADD CONSTRAINT `product_reviews_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_vendor_id_vendors_id_fk` FOREIGN KEY (`vendor_id`) REFERENCES `vendors`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_department_id_departments_id_fk` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_subcategory_id_subcategories_id_fk` FOREIGN KEY (`subcategory_id`) REFERENCES `subcategories`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `refresh_tokens` ADD CONSTRAINT `refresh_tokens_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `returns` ADD CONSTRAINT `returns_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sub_orders` ADD CONSTRAINT `sub_orders_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sub_orders` ADD CONSTRAINT `sub_orders_vendor_id_vendors_id_fk` FOREIGN KEY (`vendor_id`) REFERENCES `vendors`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subcategories` ADD CONSTRAINT `subcategories_category_id_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ticket_attachments` ADD CONSTRAINT `ticket_attachments_ticket_id_support_tickets_id_fk` FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ticket_messages` ADD CONSTRAINT `ticket_messages_ticket_id_support_tickets_id_fk` FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vendor_applications` ADD CONSTRAINT `vendor_applications_decided_by_users_id_fk` FOREIGN KEY (`decided_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vendor_applications` ADD CONSTRAINT `vendor_applications_vendor_id_vendors_id_fk` FOREIGN KEY (`vendor_id`) REFERENCES `vendors`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vendors` ADD CONSTRAINT `vendors_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `wishlists` ADD CONSTRAINT `wishlists_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `wishlists` ADD CONSTRAINT `wishlists_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `ix_addr_user` ON `addresses` (`user_id`);--> statement-breakpoint
CREATE INDEX `ix_audit_action` ON `audit_logs` (`action`);--> statement-breakpoint
CREATE INDEX `ix_cat_dept` ON `categories` (`department_id`);--> statement-breakpoint
CREATE INDEX `ix_coin_user` ON `coin_ledger` (`user_id`);--> statement-breakpoint
CREATE INDEX `ix_mail_status` ON `email_outbox` (`status`);--> statement-breakpoint
CREATE INDEX `ix_oi_order` ON `order_items` (`order_id`);--> statement-breakpoint
CREATE INDEX `ix_oi_sub` ON `order_items` (`sub_order_id`);--> statement-breakpoint
CREATE INDEX `ix_osh_order` ON `order_status_history` (`order_id`);--> statement-breakpoint
CREATE INDEX `ix_order_cust` ON `orders` (`customer_user_id`);--> statement-breakpoint
CREATE INDEX `ix_order_rzp` ON `orders` (`razorpay_order_id`);--> statement-breakpoint
CREATE INDEX `ix_order_status` ON `orders` (`status`,`reserved_until`);--> statement-breakpoint
CREATE INDEX `ix_pay_order` ON `payments` (`order_id`);--> statement-breakpoint
CREATE INDEX `ix_payout_vendor` ON `payouts` (`vendor_id`);--> statement-breakpoint
CREATE INDEX `ix_rev_prod` ON `product_reviews` (`product_id`);--> statement-breakpoint
CREATE INDEX `ix_prod_vendor` ON `products` (`vendor_id`);--> statement-breakpoint
CREATE INDEX `ix_prod_dept` ON `products` (`department_id`);--> statement-breakpoint
CREATE INDEX `ix_prod_status` ON `products` (`status`);--> statement-breakpoint
CREATE INDEX `ix_ref_order` ON `refunds` (`order_id`);--> statement-breakpoint
CREATE INDEX `ix_ret_order` ON `returns` (`order_id`);--> statement-breakpoint
CREATE INDEX `ix_sl_term` ON `search_logs` (`term`);--> statement-breakpoint
CREATE INDEX `ix_sub_order` ON `sub_orders` (`order_id`);--> statement-breakpoint
CREATE INDEX `ix_sub_vendor` ON `sub_orders` (`vendor_id`);--> statement-breakpoint
CREATE INDEX `ix_sub_cat` ON `subcategories` (`category_id`);--> statement-breakpoint
CREATE INDEX `ix_ticket_order` ON `support_tickets` (`order_id`);--> statement-breakpoint
CREATE INDEX `ix_ta_ticket` ON `ticket_attachments` (`ticket_id`);--> statement-breakpoint
CREATE INDEX `ix_tm_ticket` ON `ticket_messages` (`ticket_id`);--> statement-breakpoint
CREATE INDEX `ix_users_role` ON `users` (`role`);--> statement-breakpoint
CREATE INDEX `ix_vapp_status` ON `vendor_applications` (`status`);--> statement-breakpoint
CREATE INDEX `ix_vendors_user` ON `vendors` (`user_id`);