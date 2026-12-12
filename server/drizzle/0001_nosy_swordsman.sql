CREATE TABLE `cancel_reasons` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`code` varchar(50) NOT NULL,
	`label` varchar(200) NOT NULL,
	`requires_note` boolean NOT NULL DEFAULT false,
	`enabled` boolean NOT NULL DEFAULT true,
	`sort` int NOT NULL DEFAULT 0,
	CONSTRAINT `cancel_reasons_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_cr_code` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `customer_bank_accounts` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`type` enum('BANK','UPI') NOT NULL,
	`holder_name` varchar(150) NOT NULL,
	`bank_name` varchar(120),
	`account_number_enc` text,
	`account_last4` varchar(8),
	`ifsc` varchar(20),
	`upi_id_enc` text,
	`is_default` boolean NOT NULL DEFAULT false,
	`verified_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`deleted_at` timestamp,
	CONSTRAINT `customer_bank_accounts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `return_reasons` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`code` varchar(50) NOT NULL,
	`label` varchar(200) NOT NULL,
	`requires_photo` boolean NOT NULL DEFAULT false,
	`requires_note` boolean NOT NULL DEFAULT false,
	`enabled` boolean NOT NULL DEFAULT true,
	`sort` int NOT NULL DEFAULT 0,
	CONSTRAINT `return_reasons_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_rr_code` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `vendor_ledger` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`vendor_id` bigint unsigned NOT NULL,
	`sub_order_id` bigint unsigned,
	`type` enum('SALE','COMMISSION','REFUND_CLAWBACK','PAYOUT') NOT NULL,
	`amount_paise` int NOT NULL,
	`ref_key` varchar(120) NOT NULL,
	`note` varchar(255),
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `vendor_ledger_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_vl_ref` UNIQUE(`ref_key`)
);
--> statement-breakpoint
CREATE TABLE `wallet_transactions` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`type` enum('REFUND_CREDIT','ORDER_PAYMENT','ORDER_PAYMENT_REVERSAL','ADMIN_ADJUST') NOT NULL,
	`amount_paise` int NOT NULL,
	`balance_after_paise` int NOT NULL,
	`order_id` bigint unsigned,
	`refund_id` bigint unsigned,
	`ref_key` varchar(120) NOT NULL,
	`reason` varchar(255),
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `wallet_transactions_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_wtx_ref` UNIQUE(`ref_key`)
);
--> statement-breakpoint
CREATE TABLE `wallets` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`balance_paise` int NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `wallets_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_wallet_user` UNIQUE(`user_id`)
);
--> statement-breakpoint
ALTER TABLE `refunds` MODIFY COLUMN `destination` enum('SOURCE','WALLET','BANK','COINS') NOT NULL;--> statement-breakpoint
ALTER TABLE `refunds` MODIFY COLUMN `status` enum('INITIATED','PENDING','PROCESSED','FAILED') NOT NULL DEFAULT 'INITIATED';--> statement-breakpoint
ALTER TABLE `returns` MODIFY COLUMN `status` enum('REQUESTED','APPROVED','REJECTED','PICKUP_SCHEDULED','RECEIVED','REFUNDED','CANCELLED') NOT NULL DEFAULT 'REQUESTED';--> statement-breakpoint
ALTER TABLE `returns` MODIFY COLUMN `refund_destination` enum('SOURCE','WALLET','BANK','COINS');--> statement-breakpoint
ALTER TABLE `orders` ADD `wallet_paid_paise` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `cancel_reason_code` varchar(50);--> statement-breakpoint
ALTER TABLE `orders` ADD `cancel_reason_text` varchar(500);--> statement-breakpoint
ALTER TABLE `orders` ADD `cancelled_by` enum('CUSTOMER','ADMIN','VENDOR','SYSTEM');--> statement-breakpoint
ALTER TABLE `orders` ADD `cancelled_at` timestamp;--> statement-breakpoint
ALTER TABLE `orders` ADD `refund_status` enum('NONE','PENDING','PARTIAL','COMPLETE','FAILED') DEFAULT 'NONE' NOT NULL;--> statement-breakpoint
ALTER TABLE `refunds` ADD `bank_account_id` bigint unsigned;--> statement-breakpoint
ALTER TABLE `refunds` ADD `payout_reference` varchar(100);--> statement-breakpoint
ALTER TABLE `refunds` ADD `processed_by` bigint unsigned;--> statement-breakpoint
ALTER TABLE `refunds` ADD `processed_at` timestamp;--> statement-breakpoint
ALTER TABLE `refunds` ADD `failure_reason` varchar(500);--> statement-breakpoint
ALTER TABLE `refunds` ADD `attempts` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `returns` ADD `reason_code` varchar(50);--> statement-breakpoint
ALTER TABLE `returns` ADD `reason_text` varchar(500);--> statement-breakpoint
ALTER TABLE `returns` ADD `pickup_awb` varchar(80);--> statement-breakpoint
ALTER TABLE `returns` ADD `qc_status` enum('PENDING','PASSED','FAILED') DEFAULT 'PENDING' NOT NULL;--> statement-breakpoint
ALTER TABLE `returns` ADD `qc_note` varchar(500);--> statement-breakpoint
ALTER TABLE `returns` ADD `bank_account_id` bigint unsigned;--> statement-breakpoint
ALTER TABLE `sub_orders` ADD `cancel_reason_code` varchar(50);--> statement-breakpoint
ALTER TABLE `sub_orders` ADD `cancel_reason_text` varchar(500);--> statement-breakpoint
ALTER TABLE `sub_orders` ADD `cancelled_by` enum('CUSTOMER','ADMIN','VENDOR','SYSTEM');--> statement-breakpoint
ALTER TABLE `sub_orders` ADD `cancelled_at` timestamp;--> statement-breakpoint
ALTER TABLE `customer_bank_accounts` ADD CONSTRAINT `customer_bank_accounts_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vendor_ledger` ADD CONSTRAINT `vendor_ledger_vendor_id_vendors_id_fk` FOREIGN KEY (`vendor_id`) REFERENCES `vendors`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `wallet_transactions` ADD CONSTRAINT `wallet_transactions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `wallets` ADD CONSTRAINT `wallets_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `ix_cba_user` ON `customer_bank_accounts` (`user_id`);--> statement-breakpoint
CREATE INDEX `ix_vl_vendor` ON `vendor_ledger` (`vendor_id`);--> statement-breakpoint
CREATE INDEX `ix_wtx_user` ON `wallet_transactions` (`user_id`);--> statement-breakpoint
CREATE INDEX `ix_ref_status` ON `refunds` (`status`);