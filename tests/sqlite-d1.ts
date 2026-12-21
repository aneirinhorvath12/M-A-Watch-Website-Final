import { readFileSync, readdirSync } from "node:fs";
import { register } from "node:module";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

// Library modules read their bindings from `cloudflare:workers`; this shim lets
// them run against the real migrations in an in-memory SQLite database.
register("./cloudflare-loader.mjs", import.meta.url);

export function migratedD1() {
  const sql = new DatabaseSync(":memory:");
  for (const name of readdirSync("drizzle").filter((n) => n.endsWith(".sql")).sort()) {
    sql.exec(readFileSync("drizzle/" + name, "utf8"));
  }
  const DB = {
    prepare(query: string) {
      const statement = sql.prepare(query);
      const bind = (...args: SQLInputValue[]) => ({
        bind,
        first: async () => statement.get(...args) ?? null,
        all: async () => ({ results: statement.all(...args) }),
        run: async () => ({ meta: statement.run(...args) }),
      });
      return bind();
    },
    // D1 runs a batch as one transaction.
    async batch(statements: { run(): Promise<unknown> }[]) {
      sql.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        sql.exec("COMMIT");
        return results;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return { sql, DB };
}

export function setTestEnv(env: Record<string, unknown>) {
  (globalThis as { __testCloudflareEnv?: unknown }).__testCloudflareEnv = env;
}
