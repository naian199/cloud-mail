import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SUMMARY_SCHEMA, REFRESH_SQL } from '../src/init/conversation-summary.js';

// What the lists computed before the summary table, straight from the mail.
const truth = (db) => db.prepare(`SELECT conversation_key AS k,
	(SELECT b.email_id FROM email b WHERE b.user_id=email.user_id AND b.account_id=email.account_id AND b.conversation_key=email.conversation_key
		AND b.is_del=0 AND b.type IN (0,1) AND b.status!=6 ORDER BY b.create_time DESC,b.email_id DESC LIMIT 1) AS latest,
	count(DISTINCT CASE WHEN type=0 AND unread=0 THEN CASE WHEN coalesce(message_id,'')!='' THEN 'm:'||message_id ELSE 'i:'||email_id END END) AS unread
	FROM email WHERE user_id=1 AND account_id=1 AND is_del=0 AND type IN (0,1) AND status!=6 GROUP BY k ORDER BY k`).all();
const summary = (db) => {
	db.prepare(REFRESH_SQL).run(1);
	return db.prepare('SELECT conversation_key AS k, latest_id AS latest, unread FROM mail_conversation_summary WHERE user_id=1 AND account_id=1 AND latest_id>0 ORDER BY k').all();
};

test('the summary matches the mail after any mix of new, read, deleted and moved messages', () => {
	const db = new DatabaseSync(':memory:');
	db.exec(`CREATE TABLE email(email_id INTEGER PRIMARY KEY, user_id INTEGER, account_id INTEGER, conversation_key TEXT DEFAULT '',
		is_del INTEGER DEFAULT 0, type INTEGER, status INTEGER DEFAULT 0, unread INTEGER DEFAULT 0, message_id TEXT, create_time TEXT, ingest_key TEXT);
		CREATE INDEX idx_mail_conversation_time ON email(user_id,account_id,conversation_key,create_time,email_id)`);
	let seed = 7;
	const pick = (n) => (seed = (seed * 48271) % 2147483647) % n;
	const add = () => db.prepare('INSERT INTO email(user_id,account_id,conversation_key,type,status,unread,message_id,create_time) VALUES(1,1,?,?,?,?,?,?)')
		.run(['', 'a', 'b', 'c'][pick(4)], pick(2), [0, 0, 6][pick(3)], pick(2), ['', 'x', 'y'][pick(3)], `2026-01-0${1 + pick(9)}`);
	for (let i = 0; i < 20; i++) add();
	for (const sql of SUMMARY_SCHEMA) db.exec(sql);
	assert.deepEqual(summary(db), truth(db), 'existing mail');
	const changes = ['UPDATE email SET unread=1-unread', 'UPDATE email SET is_del=1-is_del', "UPDATE email SET conversation_key='c'",
		'UPDATE email SET status=6-status', 'DELETE FROM email'];
	for (let i = 0; i < 300; i++) {
		const change = pick(changes.length + 2);
		if (change >= changes.length) add();
		else db.exec(`${changes[change]} WHERE email_id IN (SELECT email_id FROM email ORDER BY email_id LIMIT ${1 + pick(3)} OFFSET ${pick(20)})`);
		if (pick(3) === 0) assert.deepEqual(summary(db), truth(db), `step ${i}`);
	}
	assert.deepEqual(summary(db), truth(db));
});
