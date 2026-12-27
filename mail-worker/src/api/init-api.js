import app from '../hono/hono';
import { dbInit } from '../init/init';
import { ensureMailChat } from '../init/mail-chat-schema';
import { migrateSummaries } from '../init/conversation-summary';

// One step of the conversation summary migration. Call until done; see the workflow of the same name.
app.post('/init/conversation-summary', async (c) => {
	if (!c.env.jwt_secret || c.req.header('X-Init-Secret') !== c.env.jwt_secret) return c.text('forbidden', 403);
	await ensureMailChat(c.env);
	return c.json(await migrateSummaries(c.env));
});

app.get('/init/:secret', (c) => {
	return dbInit.init(c);
})
