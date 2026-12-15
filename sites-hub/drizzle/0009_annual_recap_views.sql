CREATE TABLE `dashboard_annual_recap_views` (
	`owner_id` text NOT NULL,
	`year` integer NOT NULL,
	PRIMARY KEY(`owner_id`, `year`)
);
