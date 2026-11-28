// Map the persisted guest ticket and internal organization notes to the CRM thread.
function iso(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function ticketMessages(ticket) {
  const messages = [];
  if (ticket.message) messages.push({
    id: `${ticket._id}:guest`,
    author: ticket.name || 'Guest',
    authorRole: 'guest',
    text: ticket.message,
    at: iso(ticket.createdAt),
  });
  for (const [index, note] of (ticket.adminNotes || []).entries()) {
    messages.push({
      id: note._id ? String(note._id) : `${ticket._id}:note:${index}`,
      author: note.authorName || 'Organization team',
      authorRole: 'organization',
      text: note.text,
      at: iso(note.createdAt),
    });
  }
  return messages;
}

export function ticketView(ticket, { events = [], devices = [] } = {}) {
  const event = events.find((row) => String(row._id) === String(ticket.eventId));
  const device = devices.find((row) => String(row._id) === String(ticket.deviceId));
  return {
    id: String(ticket._id),
    organizationId: ticket.organizationId ? String(ticket.organizationId) : null,
    subject: ticket.subject,
    category: ticket.category || 'general',
    priority: ticket.priority === 'normal' ? 'medium' : ticket.priority || 'medium',
    status: ticket.status === 'in-progress' ? 'in_progress' : ticket.status,
    guest: { name: ticket.name || 'Guest', contact: ticket.email || '' },
    event: event ? { id: String(event._id), name: event.name } : null,
    device: device ? { id: String(device._id), name: device.deviceName } : null,
    sessionId: ticket.sessionId || null,
    paymentReference: ticket.paymentReference || null,
    messages: ticketMessages(ticket),
    resolution: ticket.resolution || null,
    createdAt: ticket.createdAt ? new Date(ticket.createdAt).toISOString() : null,
    updatedAt: ticket.updatedAt ? new Date(ticket.updatedAt).toISOString() : null,
  };
}

