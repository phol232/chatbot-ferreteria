export function buildNotifications({ recipient, body }) {
  return recipient?.channel === 'messenger' ? [{ channel: 'messenger', recipient: recipient.externalId, subject: null, body }] : [];
}
