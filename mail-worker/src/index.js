import app from './hono/webs';
import { httpsRedirect, secureResponse } from './lib/transport-security';
import { email } from './email/email';
import userService from './service/user-service';
import verifyRecordService from './service/verify-record-service';
import emailService from './service/email-service';
import kvObjService from './service/kv-obj-service';
import oauthService from './service/oauth-service';
import analysisService from './service/analysis-service';
import { ensureMailChat } from './init/mail-chat-schema';
import { ensureAdminBadge } from './init/admin-badge';
import { ensureCloudFiles } from './init/cloud-file-schema';
import cloudFile from './service/cloud-file-service';
import {revokedAttachment} from './service/removed-mail-service';
export { ChatNotifications } from './chat/notifications';
export default {
	 async fetch(req, env, ctx) {

		const redirect = httpsRedirect(req);
		if (redirect) return redirect;
		const requestUrl = req.url;
		const finish = response => secureResponse(response, requestUrl);
		const url = new URL(req.url)
		if (!url.pathname.startsWith('/api/init/')) {
			try { await ensureMailChat(env); await ensureCloudFiles(env); await ensureAdminBadge(env); }
			// The page itself must still load while the database is unavailable (daily limit, outage).
			catch (error) { if (url.pathname.startsWith('/api/')) return finish(Response.json({ code: 503, message: error?.message || 'Database unavailable' }, { status: 503 })); }
		}

		if (url.pathname.startsWith('/api/')) {
			url.pathname = url.pathname.replace('/api', '')
			req = new Request(url.toString(), req)
			return finish(await app.fetch(req, env, ctx));
		}

		 if (['/static/','/attachments/'].some(p => url.pathname.startsWith(p))) {
			 if(url.pathname.startsWith('/attachments/')&&await revokedAttachment(env,decodeURIComponent(url.pathname.substring(1)))) return finish(new Response(null,{status:404,headers:{'Cache-Control':'no-store'}}));
             return finish(await kvObjService.toObjResp( { env }, url.pathname.substring(1)));
		 }

		return finish(await env.assets.fetch(req));
	},
	email: email,
	async scheduled(c, env, ctx) {
		await ensureMailChat(env);
		await ensureCloudFiles(env);
		if (c.cron === '*/30 * * * *') {
			await analysisService.refreshEchartsCache({ env })
			return;
		}

		await verifyRecordService.clearRecord({ env })
		await userService.resetDaySendCount({ env })
		await emailService.completeReceiveAll({ env })
		await emailService.autoClean({ env })
		await analysisService.refreshEchartsCache({ env })
		await oauthService.clearNoBindOathUser({ env })
		// Previews last 7 days after a file is uploaded; originals stay with CostAction.
		await cloudFile.cleanup({ env })
	},
};
