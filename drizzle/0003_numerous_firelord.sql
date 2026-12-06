CREATE TABLE `project_allocations` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`workspace_id` bigint unsigned NOT NULL,
	`project_id` bigint unsigned NOT NULL,
	`kind` enum('expense','payout') NOT NULL DEFAULT 'expense',
	`name` varchar(140) NOT NULL,
	`planned_minor` bigint NOT NULL DEFAULT 0,
	`notes` text,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `project_allocations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `transactions` ADD `allocation_id` bigint unsigned;--> statement-breakpoint
ALTER TABLE `projects` ADD `wallet_id` bigint unsigned;--> statement-breakpoint
ALTER TABLE `projects` ADD CONSTRAINT `uq_project_wallet` UNIQUE(`wallet_id`);--> statement-breakpoint
ALTER TABLE `project_allocations` ADD CONSTRAINT `project_allocations_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `project_allocations` ADD CONSTRAINT `project_allocations_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_allocation_project` ON `project_allocations` (`project_id`);--> statement-breakpoint
ALTER TABLE `transactions` ADD CONSTRAINT `transactions_allocation_id_project_allocations_id_fk` FOREIGN KEY (`allocation_id`) REFERENCES `project_allocations`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `projects` ADD CONSTRAINT `projects_wallet_id_wallets_id_fk` FOREIGN KEY (`wallet_id`) REFERENCES `wallets`(`id`) ON DELETE set null ON UPDATE no action;