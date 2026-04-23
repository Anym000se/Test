const WebSocket = require('ws');

let wss = null;

// Map of waitlistId -> Set of WebSocket clients
const rooms = new Map();

function setupWS(server) {
  wss = new WebSocket.Server({ server, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const url = new URL(req.url, 'http://localhost');
    const waitlistId = url.searchParams.get('waitlist_id');

    if (!waitlistId) {
      socket.close(1008, 'waitlist_id required');
      return;
    }

    if (!rooms.has(waitlistId)) rooms.set(waitlistId, new Set());
    rooms.get(waitlistId).add(socket);

    socket.on('close', () => {
      const room = rooms.get(waitlistId);
      if (room) {
        room.delete(socket);
        if (room.size === 0) rooms.delete(waitlistId);
      }
    });

    socket.on('error', () => {});
  });
}

function broadcast(waitlistId, payload) {
  const room = rooms.get(waitlistId);
  if (!room) return;
  const msg = JSON.stringify(payload);
  for (const client of room) {
    if (client.readyState === WebSocket.OPEN) client.send(msg);
  }
}

module.exports = { setupWS, broadcast };
