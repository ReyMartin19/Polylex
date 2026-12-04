-- Polylex phase 1 schema.
-- Applied once by tauri-plugin-sql on the first database load.

PRAGMA foreign_keys = ON;

CREATE TABLE languages (
    id         INTEGER PRIMARY KEY,
    name       TEXT NOT NULL COLLATE NOCASE UNIQUE,
    color      TEXT NOT NULL CHECK (
        color GLOB '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'
    ),
    kind       TEXT NOT NULL CHECK (kind IN ('language', 'framework')),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_languages_sort_order ON languages (sort_order, name COLLATE NOCASE);

CREATE TABLE words (
    id         INTEGER PRIMARY KEY,
    text       TEXT NOT NULL COLLATE NOCASE UNIQUE,
    kind       TEXT NOT NULL CHECK (
        kind IN ('Keyword', 'Operator', 'Symbol', 'Function', 'Directive')
    ),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Search is LIKE-based in phase 1. This index also documents the intended
-- lookup column ahead of a possible FTS5 swap.
CREATE INDEX idx_words_text ON words (text COLLATE NOCASE);

CREATE TABLE meanings (
    id          INTEGER PRIMARY KEY,
    word_id     INTEGER NOT NULL REFERENCES words (id) ON DELETE CASCADE,
    language_id INTEGER NOT NULL REFERENCES languages (id) ON DELETE RESTRICT,
    title       TEXT NOT NULL CHECK (length(trim(title)) > 0),
    description TEXT NOT NULL,
    example     TEXT NOT NULL,
    gotcha      TEXT,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (word_id, language_id)
);

CREATE INDEX idx_meanings_word_id ON meanings (word_id);
CREATE INDEX idx_meanings_language_id ON meanings (language_id);

CREATE TABLE tags (
    id   INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (name = lower(name) AND length(trim(name)) > 0)
);

CREATE TABLE meaning_tags (
    meaning_id INTEGER NOT NULL REFERENCES meanings (id) ON DELETE CASCADE,
    tag_id     INTEGER NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
    PRIMARY KEY (meaning_id, tag_id)
);

CREATE INDEX idx_meaning_tags_tag_id ON meaning_tags (tag_id);

CREATE TABLE meaning_links (
    id           INTEGER PRIMARY KEY,
    meaning_a_id INTEGER NOT NULL REFERENCES meanings (id) ON DELETE CASCADE,
    meaning_b_id INTEGER NOT NULL REFERENCES meanings (id) ON DELETE CASCADE,
    relation     TEXT NOT NULL CHECK (relation IN ('confused_with', 'similar_to')),
    CHECK (meaning_a_id <> meaning_b_id)
);

-- MIN/MAX make the pair symmetric, so (a,b) and (b,a) collide in the unique
-- index even though the row stores only one direction.
CREATE UNIQUE INDEX idx_meaning_links_pair
    ON meaning_links (MIN(meaning_a_id, meaning_b_id), MAX(meaning_a_id, meaning_b_id));
CREATE INDEX idx_meaning_links_a ON meaning_links (meaning_a_id);
CREATE INDEX idx_meaning_links_b ON meaning_links (meaning_b_id);

CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
