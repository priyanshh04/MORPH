CREATE TABLE IF NOT EXISTS morph_schema_migrations (
  version integer PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS morph_records (
  collection text NOT NULL,
  position integer NOT NULL,
  record jsonb NOT NULL,
  PRIMARY KEY (collection, position)
);
CREATE INDEX IF NOT EXISTS morph_records_identifier
  ON morph_records (collection, (record->>'id'));
INSERT INTO morph_records (collection, position, record)
SELECT entry.key, (item.ordinality - 1)::integer, item.value
FROM morph_state AS legacy
CROSS JOIN LATERAL jsonb_each(legacy.data) AS entry(key, value)
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(entry.value) = 'array' THEN entry.value ELSE '[]'::jsonb END
) WITH ORDINALITY AS item(value, ordinality)
WHERE legacy.id = 1;
INSERT INTO morph_schema_migrations (version) VALUES (1);
