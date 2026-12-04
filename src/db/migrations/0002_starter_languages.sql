-- Starter languages shown on a fresh install. No words or meanings are added
-- here: production starts with an empty library and a fully populated language
-- list. INSERT OR IGNORE relies on the case-insensitive unique language name,
-- so reapplying or seeding alongside this migration cannot create duplicates.

INSERT OR IGNORE INTO languages (name, color, kind, sort_order) VALUES
    ('Python',     '#9EC8FF', 'language',  10),
    ('JavaScript', '#F5D480', 'language',  20),
    ('PHP',        '#D3B9FF', 'language',  30),
    ('Rust',       '#FFA986', 'language',  40),
    ('TypeScript', '#85DAF2', 'language',  50),
    ('Vue',        '#8DE2AE', 'framework', 60);
