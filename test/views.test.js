// Loads the SQL into an in memory Postgres and checks the rules that matter most.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const db = new PGlite();
for (const f of ['00_outreach_core', '01_tracker']) await db.exec(await readFile(new URL(`../db/${f}.sql`, import.meta.url), 'utf8'));
await db.exec(`
  insert into tracker_leads (name, phone, email, source) values
    ('Clear', '555 555 0101', null, 'Test'), ('Listed', '555 555 0102', 'a@example.com', 'Test'),
    ('Unchecked', '555 555 0103', null, 'Test'), ('Replied yes', '555 555 0104', null, 'Test'),
    ('Auto reply', '555 555 0105', null, 'Test'), ('Opted out', '555 555 0106', null, 'Test');
  insert into phone_scrub values ('5555550101', now(), false), ('5555550102', now(), true),
    ('5555550104', now(), false), ('5555550105', now(), false), ('5555550106', now(), false);
  insert into messages (direction, from_addr, body, reply_class) values
    ('in', '+15555550104', 'yes', 'yes'), ('in', '+15555550105', 'We are closed', 'auto');
  insert into phones (e164, opt_out) values ('+15555550106', true);
`);
const board = Object.fromEntries((await db.query('select * from tracker_board')).rows.map((r) => [r.name, r]));

test('a clear number can be contacted', () => assert.equal(board.Clear.next_step, 'First contact'));
test('a number on the do not call list is email only', () => assert.equal(board.Listed.next_step, 'Email only'));
test('an unchecked number is checked first', () => assert.equal(board.Unchecked.next_step, 'Check the number first'));
test('an opt out always wins', () => assert.equal(board['Opted out'].next_step, 'Do not contact'));
test('a real reply is waiting on us and due', () => {
  assert.equal(board['Replied yes'].waiting_on_us, true);
  assert.ok(board['Replied yes'].due_on);
});
test('an automatic reply is not waiting on us', () => assert.equal(board['Auto reply'].waiting_on_us, false));
test('signed out visitors cannot read leads', async () => {
  await db.exec('set role anon');
  await assert.rejects(db.query('select * from tracker_leads'));
  await db.exec('reset role');
});
