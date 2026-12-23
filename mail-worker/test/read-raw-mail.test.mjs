import { test } from 'node:test';
import assert from 'node:assert/strict';
import PostalMime from 'postal-mime';
import { readRawMail } from '../src/lib/read-raw-mail.mjs';

const ascii = (text) => Buffer.from(text, 'latin1');
const chunked = (bytes, size) => new ReadableStream({
	start(controller) {
		for (let i = 0; i < bytes.length; i += size) controller.enqueue(new Uint8Array(bytes.subarray(i, i + size)));
		controller.close();
	}
});
const parse = async (bytes) => PostalMime.parse(await readRawMail(chunked(bytes, 3)));
const headers = (charset) => ascii(`From: a@example.com\r\nTo: b@example.com\r\nSubject: hi\r\nContent-Type: text/plain; charset=${charset}\r\nContent-Transfer-Encoding: 8bit\r\n\r\n`);

test('an 8-bit GBK body keeps its characters', async () => {
	const mail = await parse(Buffer.concat([headers('gbk'), Buffer.from([0xd6, 0xd0, 0xce, 0xc4])]));
	assert.equal(mail.text.trim(), '中文');
});

test('UTF-8 characters split across chunks survive', async () => {
	const mail = await parse(Buffer.concat([headers('utf-8'), Buffer.from('会议改到下午三点 🎉', 'utf8')]));
	assert.equal(mail.text.trim(), '会议改到下午三点 🎉');
});
