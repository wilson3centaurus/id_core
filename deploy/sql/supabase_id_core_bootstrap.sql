BEGIN;

CREATE SCHEMA IF NOT EXISTS id_core;

DO $$
DECLARE
  v_current text;
  v_schema  text := 'id_core';
BEGIN
  SELECT split_part(cfg, '=', 2) INTO v_current
  FROM pg_roles, unnest(rolconfig) AS cfg
  WHERE rolname = 'authenticator'
    AND cfg LIKE 'pgrst.db_schemas=%';

  IF v_current IS NULL OR v_current = '' THEN
    v_current := 'public,storage,graphql_public,robocore,robokorda,aura,smartschools,azim_motors,icecream_erp';
  END IF;

  IF position(v_schema IN v_current) = 0 THEN
    EXECUTE format(
      'ALTER ROLE authenticator SET "pgrst.db_schemas" TO %L',
      v_current || ',' || v_schema
    );
    RAISE NOTICE 'pgrst.db_schemas updated to: %', v_current || ',' || v_schema;
    NOTIFY pgrst;
  ELSE
    RAISE NOTICE 'Schema % already present in pgrst.db_schemas', v_schema;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS id_core.classes (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE,
  validity text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT '#04733A',
  created_at text NOT NULL,
  updated_at text NOT NULL
);

CREATE TABLE IF NOT EXISTS id_core.image_assets (
  id text PRIMARY KEY,
  student_name text NOT NULL DEFAULT '',
  class_name text NOT NULL DEFAULT '',
  original_filename text NOT NULL DEFAULT '',
  stored_filename text NOT NULL DEFAULT '',
  version_number integer NOT NULL DEFAULT 1,
  mime_type text NOT NULL DEFAULT 'image/jpeg',
  file_size integer NOT NULL DEFAULT 0,
  width integer NOT NULL DEFAULT 0,
  height integer NOT NULL DEFAULT 0,
  assigned_student_id text,
  photo_path text NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);

CREATE TABLE IF NOT EXISTS id_core.students (
  id text PRIMARY KEY,
  student_name text NOT NULL DEFAULT '',
  normalized_name text NOT NULL DEFAULT '',
  dob text NOT NULL DEFAULT '',
  id_number text NOT NULL DEFAULT '',
  class_id text REFERENCES id_core.classes(id) ON DELETE SET NULL,
  validity text NOT NULL DEFAULT '',
  comment text NOT NULL DEFAULT '',
  photo_ref text NOT NULL DEFAULT '',
  photo_asset_id text REFERENCES id_core.image_assets(id) ON DELETE SET NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);

CREATE TABLE IF NOT EXISTS id_core.app_settings (
  id text PRIMARY KEY,
  base_image text NOT NULL DEFAULT '',
  report_base_image text NOT NULL DEFAULT '',
  base_image_storage_key text NOT NULL DEFAULT '',
  report_base_image_storage_key text NOT NULL DEFAULT '',
  not_assigned_validity text NOT NULL DEFAULT '',
  id_layout jsonb NOT NULL DEFAULT '{}'::jsonb,
  report_layout jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_device_id text NOT NULL DEFAULT '',
  updated_at text NOT NULL
);

ALTER TABLE id_core.app_settings ADD COLUMN IF NOT EXISTS report_base_image text NOT NULL DEFAULT '';
ALTER TABLE id_core.app_settings ADD COLUMN IF NOT EXISTS base_image_storage_key text NOT NULL DEFAULT '';
ALTER TABLE id_core.app_settings ADD COLUMN IF NOT EXISTS report_base_image_storage_key text NOT NULL DEFAULT '';
ALTER TABLE id_core.app_settings ADD COLUMN IF NOT EXISTS id_layout jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE id_core.app_settings ADD COLUMN IF NOT EXISTS report_layout jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE id_core.app_settings ADD COLUMN IF NOT EXISTS source_device_id text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS id_core.sync_tombstones (
  entity_type text NOT NULL,
  record_id text NOT NULL,
  deleted_at text NOT NULL,
  device_id text NOT NULL DEFAULT '',
  PRIMARY KEY (entity_type, record_id)
);

CREATE INDEX IF NOT EXISTS idx_id_core_classes_updated_at ON id_core.classes (updated_at);
CREATE INDEX IF NOT EXISTS idx_id_core_students_updated_at ON id_core.students (updated_at);
CREATE INDEX IF NOT EXISTS idx_id_core_students_class_id ON id_core.students (class_id);
CREATE INDEX IF NOT EXISTS idx_id_core_students_photo_asset_id ON id_core.students (photo_asset_id);
CREATE INDEX IF NOT EXISTS idx_id_core_image_assets_updated_at ON id_core.image_assets (updated_at);
CREATE INDEX IF NOT EXISTS idx_id_core_image_assets_assigned_student_id ON id_core.image_assets (assigned_student_id);
CREATE INDEX IF NOT EXISTS idx_id_core_sync_tombstones_deleted_at ON id_core.sync_tombstones (deleted_at);

GRANT USAGE ON SCHEMA id_core TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA id_core TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA id_core TO service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA id_core TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA id_core GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA id_core GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA id_core GRANT ALL ON ROUTINES TO service_role;

ALTER TABLE id_core.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE id_core.image_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE id_core.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE id_core.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE id_core.sync_tombstones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS id_core_classes_service_role_all ON id_core.classes;
CREATE POLICY id_core_classes_service_role_all
  ON id_core.classes
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS id_core_image_assets_service_role_all ON id_core.image_assets;
CREATE POLICY id_core_image_assets_service_role_all
  ON id_core.image_assets
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS id_core_students_service_role_all ON id_core.students;
CREATE POLICY id_core_students_service_role_all
  ON id_core.students
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS id_core_app_settings_service_role_all ON id_core.app_settings;
CREATE POLICY id_core_app_settings_service_role_all
  ON id_core.app_settings
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS id_core_sync_tombstones_service_role_all ON id_core.sync_tombstones;
CREATE POLICY id_core_sync_tombstones_service_role_all
  ON id_core.sync_tombstones
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS id_core_classes_anon_deny ON id_core.classes;
CREATE POLICY id_core_classes_anon_deny
  ON id_core.classes
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS id_core_image_assets_anon_deny ON id_core.image_assets;
CREATE POLICY id_core_image_assets_anon_deny
  ON id_core.image_assets
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS id_core_students_anon_deny ON id_core.students;
CREATE POLICY id_core_students_anon_deny
  ON id_core.students
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS id_core_app_settings_anon_deny ON id_core.app_settings;
CREATE POLICY id_core_app_settings_anon_deny
  ON id_core.app_settings
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS id_core_sync_tombstones_anon_deny ON id_core.sync_tombstones;
CREATE POLICY id_core_sync_tombstones_anon_deny
  ON id_core.sync_tombstones
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

COMMIT;
