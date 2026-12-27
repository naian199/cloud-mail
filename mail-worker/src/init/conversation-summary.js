// One row per conversation, so lists and unread counts do not walk the whole mailbox on every
// refresh. Triggers only mark a row as changed; the next read recomputes the changed rows from the
// mail itself, so the figures cannot drift and no code that writes mail has to know about this.

const key = 'user_id, account_id, conversation_key';
const mark = (row) => `INSERT INTO mail_conversation_summary(${key})
	VALUES(${row}.user_id, ${row}.account_id, ${row}.conversation_key)
	ON CONFLICT(${key}) DO UPDATE SET dirty = 1;`;

export const SUMMARY_SCHEMA = [
	`CREATE TABLE IF NOT EXISTS mail_conversation_summary (
		user_id INTEGER NOT NULL, account_id INTEGER NOT NULL, conversation_key TEXT NOT NULL,
		latest_id INTEGER NOT NULL DEFAULT 0, latest_time TEXT NOT NULL DEFAULT '',
		unread INTEGER NOT NULL DEFAULT 0, badge_unread INTEGER NOT NULL DEFAULT 0,
		dirty INTEGER NOT NULL DEFAULT 1,
		PRIMARY KEY(${key}))`,
	'CREATE INDEX IF NOT EXISTS idx_mail_summary_dirty ON mail_conversation_summary(user_id) WHERE dirty = 1',
	'CREATE INDEX IF NOT EXISTS idx_mail_summary_time ON mail_conversation_summary(user_id, account_id, latest_time, latest_id)',
	'CREATE INDEX IF NOT EXISTS idx_mail_summary_unread ON mail_conversation_summary(user_id) WHERE badge_unread > 0',
	`CREATE TRIGGER IF NOT EXISTS mail_summary_insert AFTER INSERT ON email BEGIN ${mark('NEW')} END`,
	`CREATE TRIGGER IF NOT EXISTS mail_summary_delete AFTER DELETE ON email BEGIN ${mark('OLD')} END`,
	`CREATE TRIGGER IF NOT EXISTS mail_summary_update AFTER UPDATE OF
		user_id, account_id, conversation_key, is_del, type, status, unread, message_id, create_time, ingest_key
		ON email BEGIN ${mark('OLD')} ${mark('NEW')} END`,
	// Existing mail, counted on each owner's next read.
	`INSERT OR IGNORE INTO mail_conversation_summary(${key}) SELECT DISTINCT ${key} FROM email`
];

// The named index matters: left to itself the planner walks the whole mailbox.
const mail = `FROM email e INDEXED BY idx_mail_conversation_time
	WHERE e.user_id = s.user_id AND e.account_id = s.account_id AND e.conversation_key = s.conversation_key
	AND e.is_del = 0 AND e.status != 6`;
const newest = (column) => `coalesce((SELECT ${column} ${mail} AND e.type IN (0,1)
	ORDER BY e.create_time DESC, e.email_id DESC LIMIT 1), ${column === 'e.email_id' ? 0 : "''"})`;
const unread = (extra) => `(SELECT count(DISTINCT CASE WHEN coalesce(e.message_id, '') != ''
	THEN 'm:' || e.message_id ELSE 'i:' || e.email_id END) ${mail} AND e.type = 0 AND e.unread = 0 ${extra})`;

export const REFRESH_SQL = `UPDATE mail_conversation_summary AS s SET
	latest_id = ${newest('e.email_id')},
	latest_time = ${newest('e.create_time')},
	unread = ${unread('')},
	badge_unread = ${unread("AND coalesce(e.ingest_key, '') NOT LIKE 'legacy-chat:%'")},
	dirty = 0
	WHERE s.user_id = ? AND s.dirty = 1`;

const ready = new WeakSet();

export async function refreshSummaries(env, userId) {
	const db = env.db;
	if (!ready.has(db)) {
		const trigger = await db
			.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name = 'mail_summary_update'")
			.first();
		// One batch is one transaction: no mail can slip between the triggers and the first fill.
		if (!trigger) await db.batch(SUMMARY_SCHEMA.map((sql) => db.prepare(sql)));
		ready.add(db);
	}
	await db.prepare(REFRESH_SQL).bind(userId).run();
}
