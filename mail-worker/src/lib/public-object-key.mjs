// `/oss/*` needs no login, and with KV storage files share one namespace with sessions, settings and
// API tokens. Only stored files may be read through it.
const PUBLIC_PREFIXES = ['attachments/', 'static/'];

export function isPublicObjectKey(key) {
	return typeof key === 'string' && PUBLIC_PREFIXES.some((prefix) => key.startsWith(prefix))
		// An S3 endpoint would resolve dot segments into another part of the bucket.
		&& !key.includes('\\') && !key.split('/').some((part) => part === '.' || part === '..');
}
