import BetterSqlite3 from "better-sqlite3"
import { join } from "path"
import { app } from "electron"
import { readFileSync } from "fs"

let _instance: BetterSqlite3.Database | null = null

function getInstance(): BetterSqlite3.Database {
  if (!_instance) {
    const dbPath = join(app.getPath("userData"), "eduvex.db")
    _instance = new BetterSqlite3(dbPath)
    _instance.pragma("journal_mode = WAL")
    _instance.pragma("foreign_keys = ON")
  }
  return _instance
}

// Transparent proxy � use `db.prepare(...)` just like a real DB instance
export const db: BetterSqlite3.Database = new Proxy({} as BetterSqlite3.Database, {
  get(_t, prop) {
    const inst = getInstance()
    const val = (inst as unknown as Record<string | symbol, unknown>)[prop]
    return typeof val === "function" ? val.bind(inst) : val
  }
})

export function initDb(): void {
  // Touch the instance to open DB
  getInstance()

  // Find schema.sql (works in both dev and packaged)
  let schema: string
  try {
    schema = readFileSync(join(__dirname, "schema.sql"), "utf-8")
  } catch {
    schema = readFileSync(join(process.cwd(), "src/main/db/schema.sql"), "utf-8")
  }

  const statements = schema
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0)

  const inst = getInstance()
  const runAll = inst.transaction(() => {
    for (const stmt of statements) {
      inst.prepare(stmt).run()
    }
  })
  runAll()

  // ── Idempotent column migrations (for existing DBs) ──────────────────────
  const migrations = [
    `ALTER TABLE student_preferences ADD COLUMN persistent_difficulty INTEGER NOT NULL DEFAULT 0`,
  ]
  for (const m of migrations) {
    try { inst.prepare(m).run() } catch { /* column already exists — ignore */ }
  }

  console.log("[EduVex DB] Ready ?", join(app.getPath("userData"), "eduvex.db"))
}

export function closeDb(): void {
  if (_instance) { _instance.close(); _instance = null }
}
