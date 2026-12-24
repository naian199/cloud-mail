import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the Telegram mail view allows only its own script', () => {
	const template = read('../src/template/email-html.js');
	assert.match(template, /script-src 'nonce-\$\{nonce\}'/);
	assert.doesNotMatch(template, /script-src[^;]*'unsafe-inline'/);
	assert.match(template, /<script nonce="\$\{nonce\}">/);
	assert.match(read('../src/api/telegram-api.js'), /Content-Security-Policy', mailViewPolicy\(nonce\)/);
});
