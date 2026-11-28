import test from 'node:test';
import assert from 'node:assert/strict';
import SupportTicket from '../models/SupportTicket.js';
import { ticketView } from '../utils/guestTicketView.js';
import { relativeTime } from '../../crm/src/lib/format.js';

const createdAt = new Date('2026-11-26T10:00:00Z');
const noteAt = new Date('2026-11-26T10:05:00Z');
function fixture(extra = {}) {
  return {
    _id: 'ticket-1', name: 'A Guest', email: 'guest@example.com',
    subject: 'Missing photo', message: 'My download is missing.',
    status: 'open', priority: 'normal', createdAt, updatedAt: noteAt,
    adminNotes: [], ...extra,
  };
}

test('a ticket with no admin notes still includes the original guest message', () => {
  const view = ticketView(fixture());
  assert.deepEqual(view.messages, [{
    id: 'ticket-1:guest', author: 'A Guest', authorRole: 'guest',
    text: 'My download is missing.', at: createdAt.toISOString(),
  }]);
});

test('existing notes are organization messages with their actual stored timestamps', () => {
  const view = ticketView(fixture({ adminNotes: [{ _id: 'note-1', text: 'Checking this.', createdAt: noteAt }] }));
  assert.equal(view.messages.length, 2);
  assert.deepEqual(view.messages[1], {
    id: 'note-1', author: 'Organization team', authorRole: 'organization',
    text: 'Checking this.', at: noteAt.toISOString(),
  });
  for (const message of view.messages) assert.notEqual(relativeTime(message.at), 'never');
  assert.equal(view.priority, 'medium');
});

test('new admin author metadata survives schema serialization and does not depend on name matching', async () => {
  const ticket = new SupportTicket({
    ...fixture({ _id: undefined }),
    adminNotes: [{ text: 'Found the image.', authorName: 'Priya', authorId: '507f1f77bcf86cd799439011', createdAt: noteAt }],
  });
  await ticket.validate();
  const reloaded = new SupportTicket(ticket.toObject());
  const view = ticketView(reloaded.toObject());
  assert.equal(view.messages[1].author, 'Priya');
  assert.equal(view.messages[1].authorRole, 'organization');
  assert.equal(view.messages[1].at, noteAt.toISOString());
  assert.equal(String(reloaded.adminNotes[0].authorId), '507f1f77bcf86cd799439011');
});

test('guest names containing Organization remain guest messages', () => {
  const view = ticketView(fixture({ name: 'Organization Guest' }));
  assert.equal(view.messages[0].authorRole, 'guest');
});

test('missing legacy timestamps remain unknown, not invented, and fallback IDs are stable and distinct', () => {
  const ticket = fixture({ createdAt: null, adminNotes: [
    { text: 'Old note', createdAt: null },
    { text: 'Another old note', createdAt: 'invalid-date' },
  ] });
  const view = ticketView(ticket);
  assert.ok(view.messages.every((message) => message.at === null));
  assert.equal(new Set(view.messages.map((message) => message.id)).size, 3);
  assert.deepEqual(ticketView(ticket).messages, view.messages);
});
