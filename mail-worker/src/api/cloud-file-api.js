import app from '../hono/hono';
import result from '../model/result';
import cloudFile from '../service/cloud-file-service';

// CostAction file access for files shared in chats. Every route needs a signed-in user;
// the service checks that the file is in the user's library or reachable from their messages.
// Download goes to the official share page; clicking is recorded, not treated as a finished download.
app.post('/cloud-file/:id/download', async (c) => c.json(result.ok(await cloudFile.download(c, c.req.param('id')))));
// The user opened the preview on purpose.
app.post('/cloud-file/:id/view', async (c) => c.json(result.ok(await cloudFile.view(c, c.req.param('id')))));
app.get('/cloud-file/:id/preview', async (c) => {
	const { body, type } = await cloudFile.previewObject(c, c.req.param('id'));
	return new Response(body, {
		headers: { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600', 'Content-Security-Policy': "default-src 'none'" }
	});
});
app.put('/cloud-file/:id/preview', async (c) => c.json(result.ok(await cloudFile.putPreview(c, c.req.param('id')))));
