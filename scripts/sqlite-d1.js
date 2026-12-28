import { DatabaseSync } from "node:sqlite";

// Local preview and tests use actual SQLite with the same statements as D1.
export function openDatabase(path, migrations) {
  const sqlite = new DatabaseSync(path);
  sqlite.exec("CREATE TABLE IF NOT EXISTS local_migrations (name TEXT PRIMARY KEY)");
  for (const { name, sql } of migrations) {
    if (sqlite.prepare("SELECT 1 FROM local_migrations WHERE name = ?").get(name)) continue;
    transaction(() => {
      sqlite.exec(sql);
      sqlite.prepare("INSERT INTO local_migrations VALUES (?)").run(name);
    });
  }

  function transaction(operation) {
    sqlite.exec("BEGIN IMMEDIATE");
    try {
      const result = operation();
      sqlite.exec("COMMIT");
      return result;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  }

  return {
    close: () => sqlite.close(),
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return {
        bind(...values) {
          const run = () => ({ meta: { changes: statement.run(...values).changes } });
          return {
            first: async () => statement.get(...values) ?? null,
            all: async () => ({ results: statement.all(...values) }),
            run: async () => run(),
            execute: run,
          };
        },
      };
    },
    async batch(statements) {
      return transaction(() => statements.map((statement) => statement.execute()));
    },
  };
}
