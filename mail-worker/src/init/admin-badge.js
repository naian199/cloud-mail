// The administrator carries the official badge without granting it by hand. Only a missing record is
// filled in, so a badge the administrator later removes or rewrites stays that way.
const done = new WeakSet();

export async function ensureAdminBadge(env) {
	const db = env.db;
	if (!db || !env.admin || done.has(db)) return;
	try {
		await db.prepare(`INSERT INTO mail_official_identity(user_id,active,subject,description,actor_id)
			SELECT user_id,1,'官方管理员','本站管理员账号',user_id FROM user WHERE email=? AND is_del=0
			ON CONFLICT(user_id) DO NOTHING`).bind(env.admin).run();
		// The administrator may not have registered yet: ask again until there is a record.
		if (await db.prepare('SELECT 1 FROM mail_official_identity oi JOIN user u ON u.user_id=oi.user_id WHERE u.email=?').bind(env.admin).first()) done.add(db);
	} catch (error) {
		console.warn('admin badge', error?.message);
	}
}
