-- Context i durada es conserven només per a l'històric, sense reescriure cap fila.
BEGIN;

ALTER TABLE public.zoom_sequences
  ALTER COLUMN context_text DROP NOT NULL,
  ALTER COLUMN objectives_text DROP NOT NULL,
  ALTER COLUMN activities_text DROP NOT NULL,
  ALTER COLUMN recommendations_text DROP NOT NULL,
  DROP CONSTRAINT zoom_sequences_text_not_blank,
  ADD CONSTRAINT zoom_sequences_summary_not_blank CHECK (btrim(summary) <> '');

COMMIT;
