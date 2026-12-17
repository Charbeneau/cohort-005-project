ALTER TABLE `coupons` RENAME TO `seats`;--> statement-breakpoint
DROP INDEX `coupons_code_unique`;--> statement-breakpoint
CREATE UNIQUE INDEX `seats_code_unique` ON `seats` (`code`);
