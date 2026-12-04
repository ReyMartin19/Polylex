-- Adds an optional comparison note to meaning links (e.g., why two meanings
-- are easily confused or similar).

ALTER TABLE meaning_links ADD COLUMN note TEXT;
