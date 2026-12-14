-- Keep a firm's backup keys after a former member deletes their login.
-- The account link stays, so deleting the firm account still deletes its keys.
CREATE TABLE `vault_recovery_key_next` (
	`account_id` text NOT NULL,
	`user_id` text NOT NULL,
	`vault_id` text NOT NULL,
	`ciphertext` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`account_id`, `user_id`, `vault_id`),
	FOREIGN KEY (`account_id`) REFERENCES `customer_account`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `vault_recovery_key_next` (`account_id`, `user_id`, `vault_id`, `ciphertext`, `created_at`)
	SELECT `account_id`, `user_id`, `vault_id`, `ciphertext`, `created_at` FROM `vault_recovery_key`;
--> statement-breakpoint
DROP TABLE `vault_recovery_key`;
--> statement-breakpoint
ALTER TABLE `vault_recovery_key_next` RENAME TO `vault_recovery_key`;
