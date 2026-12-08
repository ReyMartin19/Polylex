mod transaction;

use tauri_plugin_sql::{Migration, MigrationKind};

const INITIAL_SCHEMA: &str = include_str!("../../src/db/migrations/0001_initial.sql");
const STARTER_LANGUAGES: &str = include_str!("../../src/db/migrations/0002_starter_languages.sql");
const MEANING_LINK_NOTE: &str = include_str!("../../src/db/migrations/0003_meaning_link_note.sql");
const COMMANDS: &str = include_str!("../../src/db/migrations/0004_commands.sql");
const TOOLS: &str = include_str!("../../src/db/migrations/0005_tools.sql");
const PRODUCTION_DATABASE: &str = "sqlite:polylex.db";
const DEVELOPMENT_DATABASE: &str = "sqlite:polylex-dev.db";

fn initial_migration() -> Migration {
    Migration {
        version: 1,
        description: "create_polylex_schema",
        sql: INITIAL_SCHEMA,
        kind: MigrationKind::Up,
    }
}

fn starter_languages_migration() -> Migration {
    Migration {
        version: 2,
        description: "seed_starter_languages",
        sql: STARTER_LANGUAGES,
        kind: MigrationKind::Up,
    }
}

fn meaning_link_note_migration() -> Migration {
    Migration {
        version: 3,
        description: "add_meaning_link_note",
        sql: MEANING_LINK_NOTE,
        kind: MigrationKind::Up,
    }
}

fn commands_migration() -> Migration {
    Migration {
        version: 4,
        description: "create_commands_schema",
        sql: COMMANDS,
        kind: MigrationKind::Up,
    }
}

fn tools_migration() -> Migration {
    Migration {
        version: 5,
        description: "add_tools",
        sql: TOOLS,
        kind: MigrationKind::Up,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let sql = tauri_plugin_sql::Builder::default()
        .add_migrations(
            PRODUCTION_DATABASE,
            vec![
                initial_migration(),
                starter_languages_migration(),
                meaning_link_note_migration(),
                commands_migration(),
                tools_migration(),
            ],
        )
        .add_migrations(
            DEVELOPMENT_DATABASE,
            vec![
                initial_migration(),
                starter_languages_migration(),
                meaning_link_note_migration(),
                commands_migration(),
                tools_migration(),
            ],
        )
        .build();

    tauri::Builder::default()
        .plugin(sql)
        .invoke_handler(tauri::generate_handler![transaction::run_sql_transaction])
        .run(tauri::generate_context!())
        .expect("error while running Polylex");
}
