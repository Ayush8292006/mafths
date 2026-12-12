ALTER TABLE `wallet_transactions` MODIFY COLUMN `type` enum('REFUND_CREDIT','ORDER_PAYMENT','ORDER_PAYMENT_REVERSAL','ADMIN_ADJUST','WITHDRAWAL_HOLD','WITHDRAWAL_REVERSAL') NOT NULL;
--> statement-breakpoint
CREATE TABLE `withdrawal_requests` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`bank_account_id` bigint unsigned NOT NULL,
	`amount_paise` int NOT NULL DEFAULT 0,
	`bank_snapshot` text NOT NULL,
	`bank_summary` varchar(200) NOT NULL,
	`status` enum('PENDING','PROCESSING','PAID','REJECTED','FAILED','CANCELLED') NOT NULL DEFAULT 'PENDING',
	`provider` varchar(20),
	`utr` varchar(60),
	`provider_ref` varchar(80),
	`processed_by` bigint unsigned,
	`processed_at` timestamp,
	`note` varchar(300),
	`idempotency_key` varchar(120) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `withdrawal_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_wd_idem` UNIQUE(`idempotency_key`)
);
--> statement-breakpoint
CREATE INDEX `ix_wd_user` ON `withdrawal_requests` (`user_id`);
--> statement-breakpoint
CREATE INDEX `ix_wd_status` ON `withdrawal_requests` (`status`);
