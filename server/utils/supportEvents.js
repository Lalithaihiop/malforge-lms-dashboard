const listeners = new Map();

function subscribe(channel, response) {
  if (!listeners.has(channel)) listeners.set(channel, new Set());
  const group = listeners.get(channel);
  group.add(response);
  return () => {
    group.delete(response);
    if (group.size === 0) listeners.delete(channel);
  };
}

function send(channel, event, data) {
  const group = listeners.get(channel);
  if (!group) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const response of group) {
    try { response.write(payload); }
    catch { group.delete(response); }
  }
}

function publish(queryId, event, data = {}) {
  const payload = { ...data, queryId: String(queryId), eventId: Date.now() };
  send(`query:${queryId}`, event, payload);
  send('admins', event, payload);
}

module.exports = { subscribe, publish };
