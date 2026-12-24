import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

test('health check responds', async () => {
  const t = await startTestServer();
  const res = await t.request('/api/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
  await t.close();
});

test('enquiry form creates a lead and sends a thank-you email', async () => {
  const t = await startTestServer();
  const res = await t.request('/api/leads', {
    method: 'POST',
    body: { name: 'Test Person', email: 'test@mail.example', message: 'Hello' },
  });
  assert.equal(res.status, 201);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);
  await t.close();
});

test('enquiry form rejects a missing email', async () => {
  const t = await startTestServer();
  const res = await t.request('/api/leads', { method: 'POST', body: { name: 'A', message: 'Hi' } });
  assert.equal(res.status, 400);
  await t.close();
});

test('admin can list leads', async () => {
  const t = await startTestServer();
  addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
  await t.request('/api/leads', { method: 'POST', body: { name: 'A', email: 'a@mail.example', message: 'Hi' } });
  const res = await t.request('/api/leads', { userId: 1 });
  assert.equal(res.status, 200);
  assert.equal(res.body.length, 1);
  await t.close();
});

test('summary includes leads that arrive just after midnight IST', async () => {
  process.env.TZ = 'UTC'; // Lambda's default clock
  const t = await startTestServer({ clock: () => new Date('2026-12-25T03:30:00.000Z') }); // 09:00 IST
  t.db.prepare("INSERT INTO leads (name,email,message,created_at) VALUES ('Night','n@x.co','x','2026-12-23T20:30:00.000Z')").run(); // 24 Dec, 02:00 IST
  const res = await t.request('/api/internal/digest', { method: 'POST' });
  assert.equal(res.body.count, 1);
  await t.close();
});

test('leads today comes from the database, not from process memory', async () => {
  const t = await startTestServer();
  // Saved by another copy of the API.
  t.db.prepare("INSERT INTO leads (name,email,message) VALUES ('A','a@x.co','x')").run();
  const res = await t.request('/api/stats');
  assert.equal(res.body.leadsToday, 1);
  await t.close();
});

test('leads list uses the same number of queries however many leads there are', async () => {
  const t = await startTestServer();
  addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
  const lead = t.db.prepare("INSERT INTO leads (name,email,message,owner_id) VALUES ('A','a@x.co','x',1)");
  for (let i = 0; i < 5; i++) lead.run();
  let queries = 0;
  const prepare = t.db.prepare.bind(t.db);
  t.db.prepare = (sql) => { queries++; return prepare(sql); };
  const res = await t.request('/api/leads', { userId: 1 });
  assert.equal(res.body.length, 5);
  assert.equal(res.body[0].owner_name, 'User 1');
  assert.equal(queries, 2); // user lookup + list
  await t.close();
});

test('manager cannot list, open or add notes to another team lead', async () => {
  const t = await startTestServer();
  addUser(t.db, { id: 2, role: 'manager', team: 'sales' });
  t.db.prepare("INSERT INTO leads (id,name,email,message,team) VALUES (1,'A','a@x.co','x','accounts')").run();
  const list = await t.request('/api/leads', { userId: 2 });
  assert.equal(list.body.length, 0);
  assert.equal((await t.request('/api/leads/1', { userId: 2 })).status, 404);
  const note = await t.request('/api/leads/1/notes', { method: 'POST', userId: 2, body: { text: 'hi' } });
  assert.equal(note.status, 404);
  await t.close();
});

test('tapping Send twice creates one lead and one thank-you message', async () => {
  const t = await startTestServer();
  const body = { name: 'A', email: 'a@x.co', message: 'Hi', submission_id: 'same' };
  const send = () => t.request('/api/leads', { method: 'POST', body });
  const [first, second] = await Promise.all([send(), send()]);
  assert.equal(first.body.id, second.body.id);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);
  await t.close();
});
