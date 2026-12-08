-- Polylex phase 10: tools such as Windows and Networking.
-- SQLite cannot alter the existing kind CHECK constraint, and languages is
-- referenced by meanings and commands with ON DELETE RESTRICT. A separate
-- is_tool flag therefore marks tools while they stay stored as kind
-- 'framework'. Applied once by tauri-plugin-sql on the next database load.

PRAGMA foreign_keys = ON;

ALTER TABLE languages ADD COLUMN is_tool INTEGER NOT NULL DEFAULT 0
    CHECK (is_tool IN (0, 1));

-- INSERT OR IGNORE relies on the case-insensitive unique name, so re-seeding or
-- a user who already created one of these names cannot produce a duplicate.
INSERT OR IGNORE INTO languages (name, color, kind, sort_order, is_tool) VALUES
    ('Windows', '#68D8BF', 'framework',
        (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM languages), 1);

INSERT OR IGNORE INTO languages (name, color, kind, sort_order, is_tool) VALUES
    ('Networking', '#F5D480', 'framework',
        (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM languages), 1);
