-- Hand-written: integrity and denormalized counters that SQLite expresses as triggers.

-- click_daily (program, UTC day, partner) is kept exact on every click insert, delete and update,
-- so every insert path (app, seed, imports) keeps the dashboards' daily counts right.
CREATE TRIGGER `click_daily_ins` AFTER INSERT ON `click` BEGIN
  INSERT INTO `click_daily` (`program_id`, `partner_id`, `day`, `clicks`, `bots`)
  VALUES (NEW.`program_id`, NEW.`partner_id`, strftime('%Y-%m-%d', NEW.`created_at` / 1000, 'unixepoch'),
          CASE WHEN NEW.`is_bot` THEN 0 ELSE 1 END, CASE WHEN NEW.`is_bot` THEN 1 ELSE 0 END)
  ON CONFLICT (`program_id`, `day`, `partner_id`)
  DO UPDATE SET `clicks` = `clicks` + excluded.`clicks`, `bots` = `bots` + excluded.`bots`;
END;
--> statement-breakpoint
CREATE TRIGGER `click_daily_del` AFTER DELETE ON `click` BEGIN
  UPDATE `click_daily`
  SET `clicks` = `clicks` - CASE WHEN OLD.`is_bot` THEN 0 ELSE 1 END,
      `bots` = `bots` - CASE WHEN OLD.`is_bot` THEN 1 ELSE 0 END
  WHERE `program_id` = OLD.`program_id` AND `partner_id` = OLD.`partner_id`
    AND `day` = strftime('%Y-%m-%d', OLD.`created_at` / 1000, 'unixepoch');
END;
--> statement-breakpoint
CREATE TRIGGER `click_daily_upd` AFTER UPDATE OF `program_id`, `partner_id`, `created_at`, `is_bot` ON `click` BEGIN
  UPDATE `click_daily`
  SET `clicks` = `clicks` - CASE WHEN OLD.`is_bot` THEN 0 ELSE 1 END,
      `bots` = `bots` - CASE WHEN OLD.`is_bot` THEN 1 ELSE 0 END
  WHERE `program_id` = OLD.`program_id` AND `partner_id` = OLD.`partner_id`
    AND `day` = strftime('%Y-%m-%d', OLD.`created_at` / 1000, 'unixepoch');
  INSERT INTO `click_daily` (`program_id`, `partner_id`, `day`, `clicks`, `bots`)
  VALUES (NEW.`program_id`, NEW.`partner_id`, strftime('%Y-%m-%d', NEW.`created_at` / 1000, 'unixepoch'),
          CASE WHEN NEW.`is_bot` THEN 0 ELSE 1 END, CASE WHEN NEW.`is_bot` THEN 1 ELSE 0 END)
  ON CONFLICT (`program_id`, `day`, `partner_id`)
  DO UPDATE SET `clicks` = `clicks` + excluded.`clicks`, `bots` = `bots` + excluded.`bots`;
END;
--> statement-breakpoint
-- A partner can only be put in a tier of its own program, and recruited only by a partner of its own program
-- (Postgres had composite foreign keys for this; SQLite's SET NULL on a composite key would null program_id).
-- A partner can't be its own recruiter (Postgres had CHECK (recruited_by <> id)).
CREATE TRIGGER `partner_same_program_ins` BEFORE INSERT ON `partner`
WHEN (NEW.`group_id` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `partner_group` g WHERE g.`id` = NEW.`group_id` AND g.`program_id` = NEW.`program_id`))
  OR (NEW.`recruited_by` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `partner` r WHERE r.`id` = NEW.`recruited_by` AND r.`program_id` = NEW.`program_id`))
  OR NEW.`recruited_by` = NEW.`id`
BEGIN
  SELECT RAISE(ABORT, 'partner group or recruiter belongs to another program, or partner recruits itself');
END;
--> statement-breakpoint
CREATE TRIGGER `partner_same_program_upd` BEFORE UPDATE OF `group_id`, `recruited_by`, `program_id` ON `partner`
WHEN (NEW.`group_id` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `partner_group` g WHERE g.`id` = NEW.`group_id` AND g.`program_id` = NEW.`program_id`))
  OR (NEW.`recruited_by` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `partner` r WHERE r.`id` = NEW.`recruited_by` AND r.`program_id` = NEW.`program_id`))
  OR NEW.`recruited_by` = NEW.`id`
BEGIN
  SELECT RAISE(ABORT, 'partner group or recruiter belongs to another program, or partner recruits itself');
END;
--> statement-breakpoint
-- custom-domain cache invalidation: every isolate re-reads its cache when this kv row changes
CREATE TRIGGER `program_domains_ins` AFTER INSERT ON `program` BEGIN
  INSERT INTO `kv` (`key`, `value`, `updated_at`) VALUES ('domains:version', '{}', cast(unixepoch('subsec') * 1000 as integer))
  ON CONFLICT (`key`) DO UPDATE SET `updated_at` = excluded.`updated_at`;
END;
--> statement-breakpoint
CREATE TRIGGER `program_domains_del` AFTER DELETE ON `program` BEGIN
  INSERT INTO `kv` (`key`, `value`, `updated_at`) VALUES ('domains:version', '{}', cast(unixepoch('subsec') * 1000 as integer))
  ON CONFLICT (`key`) DO UPDATE SET `updated_at` = excluded.`updated_at`;
END;
--> statement-breakpoint
CREATE TRIGGER `program_domains_upd` AFTER UPDATE OF `custom_domain`, `custom_domain_verified_at`, `slug` ON `program` BEGIN
  INSERT INTO `kv` (`key`, `value`, `updated_at`) VALUES ('domains:version', '{}', cast(unixepoch('subsec') * 1000 as integer))
  ON CONFLICT (`key`) DO UPDATE SET `updated_at` = excluded.`updated_at`;
END;
