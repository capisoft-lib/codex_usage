ALTER TABLE `usage_rollup_days` ADD `project_usage` text;
--> statement-breakpoint
CREATE TRIGGER invalidate_project_usage AFTER UPDATE OF dirty ON usage_rollup_days
WHEN NEW.dirty=1 AND NEW.project_usage IS NOT NULL
BEGIN
  UPDATE usage_rollup_days SET project_usage=NULL WHERE rowid=NEW.rowid;
END;
