CREATE TABLE `dashboard_notifications` (
	`owner_id` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`enabled` integer NOT NULL,
	`state_json` text NOT NULL
);
