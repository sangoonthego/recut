-- Append after 0011. Credentials stay in the immutable connection version.
CREATE TABLE design_ai_model_tests (
  id uuid PRIMARY KEY,
  selection_id uuid NOT NULL REFERENCES ai_model_selections(id),
  capability varchar(32) NOT NULL CHECK (capability IN ('product_understanding','campaign_planner','marketing_content')),
  result varchar(32) NOT NULL CHECK (result IN ('ok','auth_rejected','quota_limited','upstream_unavailable','timeout','endpoint_blocked','protocol_unsupported','output_invalid')),
  adapter_version varchar(64) NOT NULL CHECK (length(adapter_version) > 0),
  tested_at timestamptz NOT NULL
);
--> statement-breakpoint
CREATE INDEX design_ai_tests_latest ON design_ai_model_tests(selection_id, capability, tested_at DESC, id DESC);
--> statement-breakpoint
CREATE TABLE design_ai_configs (
  id uuid PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES projects(id),
  revision integer NOT NULL CHECK (revision > 0),
  understanding_id uuid REFERENCES ai_model_selections(id),
  planner_id uuid REFERENCES ai_model_selections(id),
  content_id uuid REFERENCES ai_model_selections(id),
  updated_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL,
  UNIQUE (project_id,revision),
  UNIQUE (project_id,id)
);
--> statement-breakpoint
CREATE TABLE design_ai_job_pins (
  job_id uuid PRIMARY KEY REFERENCES design_jobs(id) DEFERRABLE INITIALLY DEFERRED,
  project_id uuid NOT NULL REFERENCES projects(id),
  config_id uuid NOT NULL,
  FOREIGN KEY (project_id,config_id) REFERENCES design_ai_configs(project_id,id)
);
--> statement-breakpoint
CREATE FUNCTION recut_pin_design_ai_config() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target_project uuid;
  pinned design_ai_configs%ROWTYPE;
BEGIN
  SELECT p.id INTO STRICT target_project FROM projects p
    JOIN design_campaigns c ON c.project_id = p.id
    WHERE c.id = NEW.campaign_id FOR SHARE OF p;
  SELECT * INTO pinned FROM design_ai_configs
    WHERE project_id = target_project ORDER BY revision DESC LIMIT 1;
  IF FOUND THEN
    INSERT INTO design_ai_job_pins(job_id,project_id,config_id) VALUES (NEW.id,target_project,pinned.id);
    -- For a campaign the flag describes the image worker independently of planning.
    IF (NEW.operation = 'ANALYSIS' AND pinned.understanding_id IS NOT NULL)
       OR (NEW.operation = 'CONTENT_REGEN' AND pinned.content_id IS NOT NULL) THEN
      NEW.simulated := false;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER design_ai_snapshot BEFORE INSERT ON design_jobs
  FOR EACH ROW EXECUTE FUNCTION recut_pin_design_ai_config();
--> statement-breakpoint
CREATE TRIGGER design_ai_tests_keep BEFORE UPDATE OR DELETE ON design_ai_model_tests
  FOR EACH ROW EXECUTE FUNCTION recut_aic_immutable();
--> statement-breakpoint
CREATE TRIGGER design_ai_tests_keep_all BEFORE TRUNCATE ON design_ai_model_tests
  FOR EACH STATEMENT EXECUTE FUNCTION recut_aic_immutable();
--> statement-breakpoint
CREATE TRIGGER design_ai_configs_keep BEFORE UPDATE OR DELETE ON design_ai_configs
  FOR EACH ROW EXECUTE FUNCTION recut_aic_immutable();
--> statement-breakpoint
CREATE TRIGGER design_ai_configs_keep_all BEFORE TRUNCATE ON design_ai_configs
  FOR EACH STATEMENT EXECUTE FUNCTION recut_aic_immutable();
--> statement-breakpoint
CREATE TRIGGER design_ai_pins_keep BEFORE UPDATE OR DELETE ON design_ai_job_pins
  FOR EACH ROW EXECUTE FUNCTION recut_aic_immutable();
--> statement-breakpoint
CREATE TRIGGER design_ai_pins_keep_all BEFORE TRUNCATE ON design_ai_job_pins
  FOR EACH STATEMENT EXECUTE FUNCTION recut_aic_immutable();
