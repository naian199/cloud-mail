import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPublicObjectKey } from '../src/lib/public-object-key.mjs';

test('only stored files can be read without login', () => {
	for (const key of ['attachments/abc.png', 'static/background/abc.jpg', 'attachments/instant-1']) assert.ok(isPublicObjectKey(key), key);
	for (const key of ['auth-uid:1', 'setting:', 'public_key:', 'analysis_echarts:', 'cloud-preview/1-x', 'room-voice/1/x',
		'attachments', 'attachments/../setting:', 'attachments\\..\\setting:', 'static/./x', '', undefined]) assert.ok(!isPublicObjectKey(key), String(key));
});
