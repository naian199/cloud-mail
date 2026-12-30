import app from '../hono/hono';
import { dbInit } from '../init/init';
import { ensureMailChat } from '../init/mail-chat-schema';
import { migrateSummaries } from '../init/conversation-summary';
import { sendUpdateNotice } from '../service/push-service';

// One step of the conversation summary migration. Call until done; see the workflow of the same name.
app.post('/init/conversation-summary', async (c) => {
	if (!c.env.jwt_secret || c.req.header('X-Init-Secret') !== c.env.jwt_secret) return c.text('forbidden', 403);
	await ensureMailChat(c.env);
	return c.json(await migrateSummaries(c.env));
});

// Called by the deploy workflow once the new version is verified.
app.post('/init/update-notice', async (c) => {
	if (!c.env.jwt_secret || c.req.header('X-Init-Secret') !== c.env.jwt_secret) return c.text('forbidden', 403);
	const version = c.req.query('version') || '';
	if (!/^[0-9a-f]{40}$/.test(version)) return c.text('bad version', 400);
	return c.json(await sendUpdateNotice(c.env, version, c.req.query('after') || ''));
});

app.get('/init/:secret', (c) => {
	return dbInit.init(c);
})
