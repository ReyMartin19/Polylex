-- Polylex phase 8: terminal command playbooks.
-- Applied once by tauri-plugin-sql on the next database load.

PRAGMA foreign_keys = ON;

CREATE TABLE commands (
    id          INTEGER PRIMARY KEY,
    title       TEXT NOT NULL CHECK (
        length(trim(title)) > 0 AND length(title) <= 80
    ),
    language_id INTEGER REFERENCES languages (id) ON DELETE RESTRICT,
    description TEXT CHECK (
        description IS NULL OR length(description) <= 200
    ),
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_commands_language_id ON commands (language_id);
CREATE INDEX idx_commands_title ON commands (title COLLATE NOCASE);

CREATE TABLE command_steps (
    id         INTEGER PRIMARY KEY,
    command_id INTEGER NOT NULL REFERENCES commands (id) ON DELETE CASCADE,
    position   INTEGER NOT NULL,
    command    TEXT NOT NULL CHECK (
        length(trim(command)) > 0 AND length(command) <= 500
    ),
    note       TEXT CHECK (note IS NULL OR length(note) <= 160),
    UNIQUE (command_id, position)
);

CREATE INDEX idx_command_steps_command_id ON command_steps (command_id);

CREATE TABLE command_tags (
    command_id INTEGER NOT NULL REFERENCES commands (id) ON DELETE CASCADE,
    tag_id     INTEGER NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
    PRIMARY KEY (command_id, tag_id)
);

CREATE INDEX idx_command_tags_tag_id ON command_tags (tag_id);
