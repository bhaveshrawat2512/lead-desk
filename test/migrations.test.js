import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, migrate } from '../server/db.js';

// A database that has only the named migrations applied.
function dbAt(names) {
  const dir = mkdtempSync(join(tmpdir(), 'lead-desk-'));
  for (const name of names) {
    copyFileSync(new URL(`../server/migrations/${name}`, import.meta.url), join(dir, name));
  }
  const db = openDb();
  migrate(db, dir);
  rmSync(dir, { recursive: true });
  return db;
}

test('notes written before the content column keep their text', () => {
  const db = dbAt(['001_init.sql', '002_notes.sql']);
  db.exec("INSERT INTO users VALUES (1,'A','a@x.co','admin','sales')");
  db.exec("INSERT INTO leads (id,name,email,message) VALUES (1,'L','l@x.co','M')");
  db.exec("INSERT INTO notes (lead_id,author_id,body) VALUES (1,1,'Legacy note')");
  migrate(db);
  assert.equal(db.prepare('SELECT content FROM notes').get().content, 'Legacy note');
});

test('unique submission migration works when duplicates already exist', () => {
  const db = dbAt(['001_init.sql', '002_notes.sql', '003_notes_content.sql']);
  const insert = db.prepare("INSERT INTO leads (name,email,message,submission_id) VALUES ('A','a@x.co','x','dup')");
  insert.run();
  insert.run();
  migrate(db);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 2);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM leads WHERE submission_id = 'dup'").get().n, 1);
});
