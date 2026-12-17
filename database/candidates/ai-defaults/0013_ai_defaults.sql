-- Standalone extension after 0012. Each revision is also its immutable admin audit record.
CREATE TABLE public.ai_system_defaults (
  id uuid PRIMARY KEY,
  workflow varchar(8) NOT NULL CHECK (workflow IN ('video','design')),
  revision integer NOT NULL CHECK (revision > 0),
  product_profile_selection_id uuid REFERENCES public.ai_model_selections(id),
  creative_angle_selection_id uuid REFERENCES public.ai_model_selections(id),
  control_script_selection_id uuid REFERENCES public.ai_model_selections(id),
  understanding_id uuid REFERENCES public.ai_model_selections(id),
  planner_id uuid REFERENCES public.ai_model_selections(id),
  content_id uuid REFERENCES public.ai_model_selections(id),
  updated_by uuid NOT NULL REFERENCES public.users(id),
  reason varchar(500) NOT NULL CHECK (length(trim(reason)) >= 10),
  created_at timestamptz NOT NULL,
  UNIQUE (workflow, revision),
  CHECK (workflow = 'video' OR num_nonnulls(product_profile_selection_id, creative_angle_selection_id, control_script_selection_id) = 0),
  CHECK (workflow = 'design' OR num_nonnulls(understanding_id, planner_id, content_id) = 0)
);
--> statement-breakpoint
CREATE TRIGGER ai_defaults_immutable_row BEFORE UPDATE OR DELETE ON public.ai_system_defaults
  FOR EACH ROW EXECUTE FUNCTION public.recut_aic_immutable();
--> statement-breakpoint
CREATE TRIGGER ai_defaults_immutable_truncate BEFORE TRUNCATE ON public.ai_system_defaults
  FOR EACH STATEMENT EXECUTE FUNCTION public.recut_aic_immutable();
--> statement-breakpoint
-- Resolve both workflows in the project's insert transaction. A cleared revision wins over older bindings.
CREATE FUNCTION public.recut_inherit_ai_defaults() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  cfg public.ai_system_defaults%ROWTYPE;
BEGIN
  FOR cfg IN SELECT DISTINCT ON (workflow) * FROM public.ai_system_defaults ORDER BY workflow, revision DESC
  LOOP
    IF cfg.workflow = 'video' AND num_nonnulls(cfg.product_profile_selection_id, cfg.creative_angle_selection_id, cfg.control_script_selection_id) > 0 THEN
      INSERT INTO public.ai_project_configs
        (id, project_id, revision, product_profile_selection_id, creative_angle_selection_id, control_script_selection_id, updated_by, created_at)
      VALUES (gen_random_uuid(), NEW.id, 1, cfg.product_profile_selection_id, cfg.creative_angle_selection_id,
        cfg.control_script_selection_id, cfg.updated_by, statement_timestamp());
    ELSIF cfg.workflow = 'design' AND num_nonnulls(cfg.understanding_id, cfg.planner_id, cfg.content_id) > 0 THEN
      INSERT INTO public.design_ai_configs
        (id, project_id, revision, understanding_id, planner_id, content_id, updated_by, created_at)
      VALUES (gen_random_uuid(), NEW.id, 1, cfg.understanding_id, cfg.planner_id, cfg.content_id, cfg.updated_by, statement_timestamp());
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER ai_defaults_on_project AFTER INSERT ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.recut_inherit_ai_defaults();
