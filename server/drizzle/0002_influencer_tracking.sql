CREATE TABLE `influencers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(150) NOT NULL,
	`code` varchar(20) NOT NULL,
	`status` enum('ACTIVE','PAUSED') NOT NULL DEFAULT 'ACTIVE',
	`notes` text,
	`created_by` int,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `influencers_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_influencer_code` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `referral_visits` (
	`id` int AUTO_INCREMENT NOT NULL,
	`influencer_id` int NOT NULL,
	`visitor_id` varchar(80) NOT NULL,
	`landing_path` varchar(300) NOT NULL DEFAULT '/',
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `referral_visits_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `orders` ADD `influencer_id` int;
--> statement-breakpoint
ALTER TABLE `referral_visits` ADD CONSTRAINT `referral_visits_influencer_id_influencers_id_fk` FOREIGN KEY (`influencer_id`) REFERENCES `influencers`(`id`) ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX `ix_ref_visit_inf_dt` ON `referral_visits` (`influencer_id`,`created_at`);
