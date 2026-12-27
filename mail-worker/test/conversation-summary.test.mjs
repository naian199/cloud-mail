import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrateSummaries, summariesReady, refreshSummaries, UNREAD_FROM_MAIL, UNREAD_FROM_SUMMARY } from '../src/init/conversation-summary.js';

let seed;
const pick = (n) => (seed = (seed * 48271) % 2147483647) % n;

// The D1 calls the module makes, over node:sqlite. A batch is a transaction, as in D1.
function d1(sql, faults = { after: Infinity }) {
	const step = () => { if (faults.after-- === 0) throw Error('interrupted'); };
	const statement = (text, args = []) => {
		const run = () => sql.prepare(text).all(...args);
		return {
			bind: (...next) => statement(text, next),
			exec: run,
			first: async () => { step(); return run()[0] ?? null; },
			all: async () => { step(); return { results: run() }; },
			run: async () => { step(); run(); return {}; }
		};
	};
	return {
		prepare: (text) => statement(text),
		batch: async (list) => {
			sql.exec('BEGIN');
			try {
				const out = list.map((item) => { step(); return { results: item.exec() }; });
				sql.exec('COMMIT');
				return out;
			} catch (error) { sql.exec('ROLLBACK'); throw error; }
		}
	};
}

function mailbox(count) {
	seed = 7;
	const sql = new DatabaseSync(':memory:');
	sql.exec(`CREATE TABLE user(user_id INTEGER PRIMARY KEY, is_del INTEGER DEFAULT 0, status INTEGER DEFAULT 0);
		CREATE TABLE account(account_id INTEGER PRIMARY KEY, user_id INTEGER, email TEXT, is_del INTEGER DEFAULT 0, status INTEGER DEFAULT 0);
		CREATE TABLE email(email_id INTEGER PRIMARY KEY, user_id INTEGER, account_id INTEGER, conversation_key TEXT DEFAULT '',
			conversation_peers TEXT DEFAULT '[]', is_del INTEGER DEFAULT 0, type INTEGER, status INTEGER DEFAULT 0, unread INTEGER DEFAULT 0,
			message_id TEXT, create_time TEXT, ingest_key TEXT);
		CREATE INDEX idx_mail_conversation_time ON email(user_id,account_id,conversation_key,create_time,email_id);
		CREATE INDEX idx_mail_message_identity ON email(account_id,type,message_id,email_id);
		INSERT INTO user(user_id) VALUES(1),(2),(3);
		INSERT INTO account(account_id,user_id,email) VALUES(1,1,'me@t'),(2,1,'alias@t'),(3,2,'friend@t'),(4,3,'gone@t')`);
	for (let i = 0; i < count; i++) add(sql);
	return sql;
}

function add(sql) {
	const peer = ['', 'friend@t', 'gone@t', 'x@out', 'y@out'][pick(5)];
	sql.prepare(`INSERT INTO email(user_id,account_id,conversation_key,conversation_peers,type,status,unread,message_id,create_time,ingest_key)
		VALUES(1,?,?,?,?,?,?,?,?,?)`).run(1 + pick(2), peer, JSON.stringify(peer ? [peer] : []), [0, 0, 0, 1][pick(4)], [0, 0, 0, 6][pick(4)],
		pick(2), ['', 'a', 'b', 'c', null][pick(5)], `2026-01-0${1 + pick(9)}`, pick(8) ? null : `legacy-chat:${pick(1e6)}:${sql.prepare('SELECT count(*) n FROM email').get().n}`);
}

const changes = ['UPDATE email SET unread=1-unread', 'UPDATE email SET is_del=1-is_del', "UPDATE email SET conversation_key='x@out', conversation_peers='[\"x@out\"]'",
	'UPDATE email SET status=6-status', "UPDATE email SET message_id='a'", 'DELETE FROM email'];
function change(sql) {
	const what = pick(changes.length + 3);
	if (what === changes.length) sql.exec('UPDATE user SET status=1-status WHERE user_id=3');
	else if (what > changes.length) add(sql);
	else sql.exec(`${changes[what]} WHERE email_id IN (SELECT email_id FROM email ORDER BY email_id LIMIT ${1 + pick(3)} OFFSET ${pick(40)})`);
}

const sorted = (rows) => rows.map((row) => `${row.accountId}:${row.kind}:${row.count}`).sort();
const conversationsFromMail = (sql) => sql.prepare(`SELECT account_id AS a, conversation_key AS k,
	(SELECT b.email_id FROM email b WHERE b.user_id=email.user_id AND b.account_id=email.account_id AND b.conversation_key=email.conversation_key
		AND b.is_del=0 AND b.type IN (0,1) AND b.status!=6 ORDER BY b.create_time DESC,b.email_id DESC LIMIT 1) AS latest,
	count(DISTINCT CASE WHEN type=0 AND unread=0 THEN CASE WHEN coalesce(message_id,'')!='' THEN 'm:'||message_id ELSE 'i:'||email_id END END) AS unread
	FROM email WHERE user_id=1 AND is_del=0 AND type IN (0,1) AND status!=6 GROUP BY a,k ORDER BY a,k`).all();

async function assertSame(sql, env, label) {
	await refreshSummaries(env, 1);
	assert.deepEqual(sql.prepare('SELECT account_id AS a, conversation_key AS k, latest_id AS latest, unread FROM mail_conversation_summary WHERE latest_id>0 ORDER BY a,k').all(),
		conversationsFromMail(sql), `${label}: conversations`);
	assert.deepEqual(sorted(sql.prepare(UNREAD_FROM_SUMMARY).all(1)), sorted(sql.prepare(UNREAD_FROM_MAIL).all(1)), `${label}: unread`);
}

const small = { mails: 7, conversations: 2 };
async function migrate(env, sql, between = () => {}) {
	for (let i = 0; i < 500; i++) {
		if ((await migrateSummaries(env, small)).done) return;
		between(sql);
	}
	assert.fail('migration did not finish');
}

test('requests only read until the migration task has finished', async () => {
	const sql = mailbox(60);
	const env = { db: d1(sql) };
	const before = sql.prepare('SELECT total_changes() n').get().n;
	assert.deepEqual(await Promise.all(Array.from({ length: 20 }, () => summariesReady(env))), Array(20).fill(false));
	assert.equal(sql.prepare('SELECT total_changes() n').get().n, before);
	assert.equal(sql.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE 'mail_%summary%' OR name='mail_migration'").get().n, 0);
	await migrateSummaries(env, small);
	await migrateSummaries(env, small);
	assert.equal(await summariesReady(env), false, 'half done is not ready');
	await migrate(env, sql);
	assert.equal(await summariesReady(env), true);
	await assertSame(sql, env, 'migrated');
});

test('mail changing during the migration and after it gives the same figures as the old queries', async () => {
	const sql = mailbox(80);
	const env = { db: d1(sql) };
	await migrate(env, sql, change);
	await assertSame(sql, env, 'after migration');
	for (let i = 0; i < 600; i++) {
		change(sql);
		if (pick(3) === 0) await assertSame(sql, env, `step ${i}`);
	}
});

test('several runners at once finish with the same result', async () => {
	const sql = mailbox(80);
	const env = { db: d1(sql) };
	await Promise.all(Array.from({ length: 6 }, () => migrate(env, sql)));
	assert.equal(await summariesReady(env), true);
	await assertSame(sql, env, 'concurrent');
});

test('an interruption at any point is continued by running again', async () => {
	for (let at = 0; at < 90; at++) {
		const sql = mailbox(40);
		const faults = { after: at };
		const env = { db: d1(sql, faults) };
		try { await migrate(env, sql); } catch (error) { assert.equal(error.message, 'interrupted'); }
		faults.after = Infinity;
		await migrate(env, sql);
		await assertSame(sql, env, `interrupted at ${at}`);
	}
});

test('a table left by the previous release is adopted and corrected', async () => {
	const sql = mailbox(60);
	sql.exec(`CREATE TABLE mail_conversation_summary(user_id INTEGER NOT NULL, account_id INTEGER NOT NULL, conversation_key TEXT NOT NULL,
		latest_id INTEGER NOT NULL DEFAULT 0, latest_time TEXT NOT NULL DEFAULT '', unread INTEGER NOT NULL DEFAULT 0,
		badge_unread INTEGER NOT NULL DEFAULT 0, dirty INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(user_id,account_id,conversation_key));
		INSERT INTO mail_conversation_summary VALUES(1,1,'x@out',999,'2030',99,99,0)`);
	const env = { db: d1(sql) };
	await migrate(env, sql);
	await assertSame(sql, env, 'adopted');
});
