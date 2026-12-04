use serde::{Deserialize, Serialize};
use serde_json::Value as JsonValue;
use sqlx::Acquire;
use tauri::State;
use tauri_plugin_sql::{DbInstances, DbPool};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SqlStatement {
    pub sql: String,
    #[serde(default)]
    pub values: Vec<JsonValue>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SqlStatementResult {
    pub rows_affected: u64,
    pub last_insert_id: Option<i64>,
}

/// Executes a batch of statements on one connection inside a transaction.
///
/// tauri-plugin-sql does not expose transactions to JavaScript. This command
/// intentionally borrows the plugin's pool instead of opening a second SQLite
/// connection, so repository writes and transactions share one database.
#[tauri::command]
pub async fn run_sql_transaction(
    db_instances: State<'_, DbInstances>,
    db: String,
    statements: Vec<SqlStatement>,
) -> Result<Vec<SqlStatementResult>, String> {
    let pool = {
        let instances = db_instances.0.read().await;
        match instances.get(&db) {
            Some(DbPool::Sqlite(pool)) => pool.clone(),
            _ => {
                return Err(format!(
                    "Database '{db}' is not loaded. Load it through tauri-plugin-sql first."
                ));
            }
        }
    };

    let mut connection = pool
        .acquire()
        .await
        .map_err(|error| format!("Could not acquire a database connection: {error}"))?;

    // PRAGMA foreign_keys is a no-op inside a transaction, so set it on the
    // borrowed connection first, then start the transaction on that connection.
    sqlx::query("PRAGMA foreign_keys = ON")
        .execute(&mut *connection)
        .await
        .map_err(|error| format!("Could not enable foreign keys: {error}"))?;

    let foreign_keys_enabled = sqlx::query_scalar::<_, i64>("PRAGMA foreign_keys")
        .fetch_one(&mut *connection)
        .await
        .map_err(|error| format!("Could not verify foreign keys: {error}"))?;
    if foreign_keys_enabled != 1 {
        return Err("SQLite foreign key enforcement is not enabled.".to_string());
    }

    let mut transaction = connection
        .begin()
        .await
        .map_err(|error| format!("Could not begin transaction: {error}"))?;

    let mut results = Vec::with_capacity(statements.len());

    for (index, statement) in statements.into_iter().enumerate() {
        let SqlStatement { sql, values } = statement;
        // Statements come from our typed repositories, never from user-entered
        // SQL. Values are always bound and never concatenated into the query.
        let mut query = sqlx::query(sqlx::AssertSqlSafe(sql));
        for value in values {
            if value.is_null() {
                query = query.bind(None::<JsonValue>);
            } else if let Some(text) = value.as_str() {
                query = query.bind(text.to_owned());
            } else if let Some(integer) = value.as_i64() {
                query = query.bind(integer);
            } else if let Some(number) = value.as_f64() {
                query = query.bind(number);
            } else {
                query = query.bind(value);
            }
        }

        let result = query.execute(&mut *transaction).await.map_err(|error| {
            format!(
                "Transaction statement {} failed and was rolled back: {error}",
                index + 1
            )
        })?;

        results.push(SqlStatementResult {
            rows_affected: result.rows_affected(),
            last_insert_id: Some(result.last_insert_rowid()),
        });
    }

    transaction
        .commit()
        .await
        .map_err(|error| format!("Could not commit transaction: {error}"))?;

    Ok(results)
}
