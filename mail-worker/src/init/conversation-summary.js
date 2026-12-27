// One row per conversation, so lists and unread counts do not walk the whole mailbox on every
// refresh. Triggers only mark a row as changed; reads recompute the changed rows from the mail
// itself. The table is built by migrateSummaries(), a separate task, never by a user request;
// until it reports done the lists keep using their old queries.

const NAME = 'conversation_summary';
const key = 'user_id, account_id, conversation_key';
const upsert = `ON CONFLICT(${key}) DO UPDATE SET dirty = 1;`;
// The conversation of a changed message, and any other one holding a copy of the same message.
const mark = (row) => `INSERT INTO mail_conversation_summary(${key})
		VALUES(${row}.user_id, ${row}.account_id, ${row}.conversation_key) ${upsert}
	INSERT INTO mail_conversation_summary(${key})
		SELECT ${key} FROM email INDEXED BY idx_mail_message_identity
		WHERE account_id = ${row}.account_id AND type = ${row}.type AND message_id = ${row}.message_id
		AND ${row}.message_id != '' ${upsert}`;

const TABLES = [
	`CREATE TABLE IF NOT EXISTS mail_conversation_summary (
		user_id INTEGER NOT NULL, account_id INTEGER NOT NULL, conversation_key TEXT NOT NULL,
		latest_id INTEGER NOT NULL DEFAULT 0, latest_time TEXT NOT NULL DEFAULT '',
		unread INTEGER NOT NULL DEFAULT 0, badge_unread INTEGER NOT NULL DEFAULT 0,
		shared INTEGER NOT NULL DEFAULT 0, dirty INTEGER NOT NULL DEFAULT 1,
		PRIMARY KEY(${key}))`,
	'CREATE INDEX IF NOT EXISTS idx_mail_summary_dirty ON mail_conversation_summary(user_id) WHERE dirty = 1',
	'CREATE INDEX IF NOT EXISTS idx_mail_summary_time ON mail_conversation_summary(user_id, account_id, latest_time, latest_id)',
	'CREATE INDEX IF NOT EXISTS idx_mail_summary_unread ON mail_conversation_summary(user_id) WHERE badge_unread > 0'
];
// Replaced rather than kept: an earlier release installed triggers that did less.
const TRIGGERS = [
	'DROP TRIGGER IF EXISTS mail_summary_insert',
	'DROP TRIGGER IF EXISTS mail_summary_delete',
	'DROP TRIGGER IF EXISTS mail_summary_update',
	`CREATE TRIGGER mail_summary_insert AFTER INSERT ON email BEGIN ${mark('NEW')} END`,
	`CREATE TRIGGER mail_summary_delete AFTER DELETE ON email BEGIN ${mark('OLD')} END`,
	`CREATE TRIGGER mail_summary_update AFTER UPDATE OF
		user_id, account_id, conversation_key, is_del, type, status, unread, message_id, create_time, ingest_key
		ON email BEGIN ${mark('OLD')} ${mark('NEW')} END`,
	// Rows written before these triggers may be incomplete.
	'UPDATE mail_conversation_summary SET dirty = 1'
];

const notLegacy = (e) => `coalesce(${e}.ingest_key, '') NOT LIKE 'legacy-chat:%'`;
// The named index matters: left to itself the planner walks the whole mailbox.
const mail = `FROM email e INDEXED BY idx_mail_conversation_time
	WHERE e.user_id = s.user_id AND e.account_id = s.account_id AND e.conversation_key = s.conversation_key
	AND e.is_del = 0 AND e.status != 6`;
const newest = (column, none) => `coalesce((SELECT ${column} ${mail} AND e.type IN (0,1)
	ORDER BY e.create_time DESC, e.email_id DESC LIMIT 1), ${none})`;
const identity = (e) => `CASE WHEN coalesce(${e}.message_id, '') != '' THEN 'm:' || ${e}.message_id ELSE 'i:' || ${e}.email_id END`;
const unread = (extra) => `(SELECT count(DISTINCT ${identity('e')}) ${mail} AND e.type = 0 AND e.unread = 0 ${extra})`;
const shared = `EXISTS(SELECT 1 ${mail} AND e.type = 0 AND e.unread = 0 AND e.message_id != '' AND ${notLegacy('e')}
	AND EXISTS(SELECT 1 FROM email o INDEXED BY idx_mail_message_identity
		WHERE o.account_id = e.account_id AND o.type = 0 AND o.message_id = e.message_id AND o.user_id = e.user_id
		AND o.conversation_key != e.conversation_key AND o.unread = 0 AND o.is_del = 0 AND o.status != 6 AND ${notLegacy('o')}))`;

const recompute = (where) => `UPDATE mail_conversation_summary AS s SET
	latest_id = ${newest('e.email_id', 0)},
	latest_time = ${newest('e.create_time', "''")},
	unread = ${unread('')},
	badge_unread = ${unread(`AND ${notLegacy('e')}`)},
	shared = ${shared},
	dirty = 0
	WHERE ${where} AND s.dirty = 1`;
export const REFRESH_SQL = recompute('s.user_id = ?');

// Unread mail per mailbox and kind. Both forms must agree: conversation-summary.test.mjs compares them.
const kind = `CASE WHEN json_array_length(e.conversation_peers)>0 AND NOT EXISTS(
	SELECT 1 FROM json_each(e.conversation_peers) peer WHERE NOT EXISTS(
		SELECT 1 FROM account pa JOIN user pu ON pu.user_id=pa.user_id
		WHERE pa.email=peer.value COLLATE NOCASE AND pa.is_del=0 AND pa.status=0 AND pu.is_del=0 AND pu.status=0)) THEN 'chat' ELSE 'external' END`;
const active = 'a.is_del=0 AND a.status=0 AND u.is_del=0 AND u.status=0';
export const UNREAD_FROM_MAIL = `SELECT e.account_id AS accountId, ${kind} AS kind,
	count(DISTINCT ${identity('e')}) AS count
	FROM email e JOIN account a ON a.account_id=e.account_id JOIN user u ON u.user_id=e.user_id
	WHERE e.user_id=?1 AND e.type=0 AND e.is_del=0 AND e.unread=0 AND e.status!=6
	AND ${notLegacy('e')} AND ${active}
	GROUP BY e.account_id,kind`;
const summaries = `FROM mail_conversation_summary s CROSS JOIN email e ON e.email_id=s.latest_id
	JOIN account a ON a.account_id=s.account_id JOIN user u ON u.user_id=s.user_id`;
// A message in two conversations is one unread message: those few are counted from the mail.
export const UNREAD_FROM_SUMMARY = `SELECT accountId, kind, sum(count) AS count FROM (
	SELECT s.account_id AS accountId, ${kind} AS kind, s.badge_unread AS count ${summaries}
	WHERE s.user_id=?1 AND s.badge_unread>0 AND s.shared=0 AND ${active}
	UNION ALL
	SELECT s.account_id AS accountId, ${kind} AS kind, count(DISTINCT ${identity('m')}) AS count ${summaries}
	CROSS JOIN email m INDEXED BY idx_mail_conversation_time ON m.user_id=s.user_id AND m.account_id=s.account_id
		AND m.conversation_key=s.conversation_key
	WHERE s.user_id=?1 AND s.badge_unread>0 AND s.shared=1 AND ${active}
		AND m.type=0 AND m.is_del=0 AND m.unread=0 AND m.status!=6 AND ${notLegacy('m')}
	GROUP BY s.account_id, kind
) GROUP BY accountId, kind`;

const done = new WeakSet();

// Reads only. False until the migration task has finished.
export async function summariesReady(env) {
	const db = env.db;
	if (done.has(db)) return true;
	const table = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'mail_migration'").first();
	if (!table) return false;
	const state = await db.prepare('SELECT phase FROM mail_migration WHERE name = ?').bind(NAME).first();
	if (state?.phase !== 'done') return false;
	done.add(db);
	return true;
}

export async function refreshSummaries(env, userId) {
	await env.db.prepare(REFRESH_SQL).bind(userId).run();
}

// One bounded step. Safe to repeat, to run twice at once and to stop anywhere: each step commits its
// work together with its progress, and progress only moves from the value the step started at.
export async function migrateSummaries(env, { mails = 500, conversations = 25 } = {}) {
	const db = env.db;
	await db.batch([
		db.prepare('CREATE TABLE IF NOT EXISTS mail_migration (name TEXT PRIMARY KEY, phase TEXT NOT NULL, cursor INTEGER NOT NULL DEFAULT 0)'),
		db.prepare("INSERT OR IGNORE INTO mail_migration(name, phase) VALUES(?, 'schema')").bind(NAME)
	]);
	const state = () => db.prepare('SELECT phase, cursor FROM mail_migration WHERE name = ?').bind(NAME).first();
	const { phase, cursor } = await state();
	const advance = (nextPhase, nextCursor) =>
		db.prepare('UPDATE mail_migration SET phase = ?, cursor = ? WHERE name = ? AND phase = ? AND cursor = ?')
			.bind(nextPhase, nextCursor, NAME, phase, cursor);

	if (phase === 'schema') {
		await db.batch(TABLES.map((sql) => db.prepare(sql)));
		const hasShared = async () => (await db.prepare('PRAGMA table_info(mail_conversation_summary)').all())
			.results.some((column) => column.name === 'shared');
		if (!(await hasShared())) {
			try {
				await db.prepare('ALTER TABLE mail_conversation_summary ADD COLUMN shared INTEGER NOT NULL DEFAULT 0').run();
			} catch (error) {
				if (!(await hasShared())) throw error;
			}
		}
		await db.batch([...TRIGGERS.map((sql) => db.prepare(sql)), advance('backfill', 0)]);
	} else if (phase === 'backfill') {
		const { last } = await db.prepare('SELECT coalesce(max(email_id), 0) AS last FROM email').first();
		if (cursor >= last) await advance('compute', 0).run();
		else await db.batch([
			db.prepare(`INSERT OR IGNORE INTO mail_conversation_summary(${key})
				SELECT DISTINCT ${key} FROM email WHERE email_id > ? AND email_id <= ?`).bind(cursor, cursor + mails),
			advance('backfill', cursor + mails)
		]);
	} else if (phase === 'compute') {
		const { last } = await db.prepare('SELECT coalesce(max(rowid), 0) AS last FROM mail_conversation_summary').first();
		if (cursor >= last) await advance('done', cursor).run();
		else await db.batch([
			db.prepare(recompute('s.rowid > ? AND s.rowid <= ?')).bind(cursor, cursor + conversations),
			advance('compute', cursor + conversations)
		]);
	}
	const now = await state();
	return { phase: now.phase, cursor: now.cursor, done: now.phase === 'done' };
}
