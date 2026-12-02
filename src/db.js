const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const databasePath = path.join(dataDir, 'makmur.sqlite');
const schemaPath = path.join(rootDir, 'makmur_schema.sql');

fs.mkdirSync(dataDir, { recursive: true });

const isNewDatabase = !fs.existsSync(databasePath);
const db = new Database(databasePath);

db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');
// Keep the local database in one portable file. WAL sidecar files are not
// convenient when the user copies or opens the SQLite file directly.
db.pragma('journal_mode = DELETE');

db.defaultSafeIntegers(false);

if (isNewDatabase) {
  const schema = fs.readFileSync(schemaPath, 'utf8');
  db.exec(schema);
}

function allowDuplicateStoreNames() {
  const hasUniqueConstraint = db.prepare("PRAGMA index_list('stores')").all()
    .some((index) => index.unique && index.origin === 'u');
  if (!hasUniqueConstraint) return;

  const views = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'view' ORDER BY rowid").all();
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      for (const view of views) {
        const viewName = view.name.replace(/"/g, '""');
        db.exec(`DROP VIEW "${viewName}"`);
      }
      db.exec(`
        CREATE TABLE stores_without_unique_name (
          id          INTEGER PRIMARY KEY,
          name        TEXT    NOT NULL COLLATE NOCASE,
          address     TEXT,
          phone       TEXT,
          notes       TEXT,
          is_supplier INTEGER NOT NULL DEFAULT 1 CHECK (is_supplier IN (0,1)),
          is_customer INTEGER NOT NULL DEFAULT 1 CHECK (is_customer IN (0,1)),
          is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
          created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
        );
        INSERT INTO stores_without_unique_name
          (id, name, address, phone, notes, is_supplier, is_customer, is_active, created_at)
        SELECT id, name, address, phone, notes, is_supplier, is_customer, is_active, created_at
          FROM stores;
        DROP TABLE stores;
        ALTER TABLE stores_without_unique_name RENAME TO stores;
      `);
      for (const view of views) db.exec(view.sql);
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

allowDuplicateStoreNames();

function ensureInvoiceItemDescription() {
  const hasDescription = db.prepare("PRAGMA table_info('invoice_items')").all()
    .some((column) => column.name === 'description');
  if (!hasDescription) db.exec('ALTER TABLE invoice_items ADD COLUMN description TEXT');
}

ensureInvoiceItemDescription();

// D/O is unique in the table definition; PO customer needs the same rule.
db.exec(`
  CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_po_number_unique
    ON invoices (po_number COLLATE NOCASE)
   WHERE po_number IS NOT NULL AND trim(po_number) <> '';
`);

module.exports = { db, databasePath };
