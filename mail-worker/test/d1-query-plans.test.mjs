import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

// D1 charges every row a query walks past; both patterns below once used up the daily allowance.
test('duplicate mail is found through the message-id index', () => {
	for (const file of ['mail-chat-service', 'universal-search-service'])
		assert.match(read(`../src/service/${file}.js`), /FROM email prior INDEXED BY idx_mail_message_identity/);
});

test('mailbox addresses are matched without wrapping the column, so the index is used', () => {
	for (const file of ['mail-chat-service', 'profile-service'])
		assert.doesNotMatch(read(`../src/service/${file}.js`), /lower\(p?a\.email\)/);
});
