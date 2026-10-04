BEGIN;

CREATE TABLE IF NOT EXISTS id_core.sports_sheet_documents (
  id text PRIMARY KEY,
  draft jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_device_id text NOT NULL DEFAULT '',
  updated_at text NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_id_core_sports_sheet_documents_updated_at
  ON id_core.sports_sheet_documents (updated_at);

GRANT ALL ON id_core.sports_sheet_documents TO service_role;

ALTER TABLE id_core.sports_sheet_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS id_core_sports_sheet_documents_service_role_all
  ON id_core.sports_sheet_documents;
CREATE POLICY id_core_sports_sheet_documents_service_role_all
  ON id_core.sports_sheet_documents
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS id_core_sports_sheet_documents_anon_deny
  ON id_core.sports_sheet_documents;
CREATE POLICY id_core_sports_sheet_documents_anon_deny
  ON id_core.sports_sheet_documents
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

COMMIT;

NOTIFY pgrst, 'reload schema';
