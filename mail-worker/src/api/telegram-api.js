import app from '../hono/hono';
import telegramService from '../service/telegram-service';
import { mailViewPolicy } from '../template/email-html';

app.get('/telegram/getEmail/:token', async (c) => {
	const nonce = crypto.randomUUID().replaceAll('-', '');
	const content = await telegramService.getEmailContent(c, { ...c.req.param(), nonce });
	c.header('Content-Security-Policy', mailViewPolicy(nonce));
	return c.html(content)
});

