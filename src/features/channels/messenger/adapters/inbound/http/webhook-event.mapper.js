import { createHash } from 'node:crypto';
import { MESSAGE_KINDS } from '../../../../../conversation/domain/message-kind.js';

export const GET_STARTED_PAYLOAD = 'GET_STARTED';

function fallbackId(prefix, event) {
  return `${prefix}:${createHash('sha256').update(`${event.sender.id}:${event.timestamp}`).digest('hex').slice(0, 40)}`;
}

function fromMessage(event) {
  const { message, sender } = event;
  if (message.is_echo) return null;
  const eventId = message.mid ?? fallbackId('message', event);
  const image = (message.attachments ?? []).find((item) => item.type === 'image' && item.payload?.url && !item.payload.sticker_id);
  if (image) return { eventId, senderId: sender.id, kind: MESSAGE_KINDS.IMAGE, text: '', attachmentUrl: image.payload.url };
  const text = typeof message.text === 'string' ? message.text.trim() : '';
  if (!text && (message.attachments ?? []).some((item) => item.type === 'file')) return { eventId, senderId: sender.id, kind: MESSAGE_KINDS.FILE, text: '' };
  return { eventId, senderId: sender.id, kind: text ? MESSAGE_KINDS.TEXT : MESSAGE_KINDS.UNSUPPORTED, text };
}

function fromPostback(event) {
  const { postback, sender } = event;
  const eventId = postback.mid ?? fallbackId('postback', event);
  if (postback.payload === GET_STARTED_PAYLOAD) {
    return { eventId, senderId: sender.id, kind: MESSAGE_KINDS.GET_STARTED, text: '' };
  }
  const text = String(postback.title ?? '').trim();
  return { eventId, senderId: sender.id, kind: text ? MESSAGE_KINDS.TEXT : MESSAGE_KINDS.UNSUPPORTED, text };
}

export function mapWebhookEvents(body) {
  if (body?.object !== 'page' || !Array.isArray(body.entry)) return [];
  return body.entry
    .flatMap((entry) => (Array.isArray(entry.messaging) ? entry.messaging : []))
    .filter((event) => typeof event?.sender?.id === 'string')
    .map((event) => {
      if (event.message) return fromMessage(event);
      if (event.postback) return fromPostback(event);
      return null;
    })
    .filter(Boolean);
}
