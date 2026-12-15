CREATE TABLE `usage_recap_days` (
	`node_id` text NOT NULL,
	`day_ms` integer NOT NULL,
	`dirty` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`node_id`, `day_ms`),
	FOREIGN KEY (`node_id`) REFERENCES `mesh_nodes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TRIGGER usage_calls_recap_insert AFTER INSERT ON usage_calls
WHEN NEW.timestamp_ms IS NOT NULL
BEGIN
  UPDATE usage_recap_days SET dirty=1
  WHERE node_id=NEW.node_id AND day_ms=NEW.timestamp_ms-(NEW.timestamp_ms%86400000) AND dirty=0;
END;
--> statement-breakpoint
CREATE TRIGGER usage_calls_recap_delete AFTER DELETE ON usage_calls
WHEN OLD.timestamp_ms IS NOT NULL
BEGIN
  UPDATE usage_recap_days SET dirty=1
  WHERE node_id=OLD.node_id AND day_ms=OLD.timestamp_ms-(OLD.timestamp_ms%86400000) AND dirty=0;
END;
--> statement-breakpoint
CREATE TRIGGER usage_calls_recap_update
AFTER UPDATE OF node_id,session_id,timestamp_ms,model,input_tokens,cached_input_tokens,output_tokens,total_tokens ON usage_calls
WHEN (OLD.node_id,OLD.session_id,OLD.timestamp_ms,OLD.model,OLD.input_tokens,OLD.cached_input_tokens,OLD.output_tokens,OLD.total_tokens)
  IS NOT (NEW.node_id,NEW.session_id,NEW.timestamp_ms,NEW.model,NEW.input_tokens,NEW.cached_input_tokens,NEW.output_tokens,NEW.total_tokens)
BEGIN
  UPDATE usage_recap_days SET dirty=1
  WHERE (node_id,day_ms) IN ((OLD.node_id,OLD.timestamp_ms-(OLD.timestamp_ms%86400000)),
    (NEW.node_id,NEW.timestamp_ms-(NEW.timestamp_ms%86400000))) AND dirty=0;
END;
--> statement-breakpoint
CREATE TABLE `usage_recap_rollups` (
	`node_id` text NOT NULL,
	`day_ms` integer NOT NULL,
	`session_id` text NOT NULL,
	`model` text NOT NULL,
	`calls` integer NOT NULL,
	`input_tokens` real NOT NULL,
	`cached_input_tokens` real NOT NULL,
	`output_tokens` real NOT NULL,
	`total_tokens` real NOT NULL,
	PRIMARY KEY(`node_id`, `day_ms`, `session_id`, `model`),
	FOREIGN KEY (`node_id`,`day_ms`) REFERENCES `usage_recap_days`(`node_id`,`day_ms`) ON UPDATE no action ON DELETE cascade
);
