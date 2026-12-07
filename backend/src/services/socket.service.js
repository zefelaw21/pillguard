let io = null;

// Map pharmacyId → Set of socket IDs
const pharmacyRooms = {};
// Set of admin socket IDs
const adminSockets = new Set();

const initSocketIO = (ioInstance) => {
  io = ioInstance;

  io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.id}`);

    // Client joins their room after connecting
    socket.on('join', ({ pharmacyId, role }) => {
      if (role === 'ADMIN') {
        adminSockets.add(socket.id);
        socket.join('admins');
      } else if (pharmacyId) {
        socket.join(`pharmacy:${pharmacyId}`);
      }
    });

    socket.on('disconnect', () => {
      adminSockets.delete(socket.id);
      console.log(`Socket disconnected: ${socket.id}`);
    });
  });
};

const emitToPharmacy = (pharmacyId, event, data) => {
  if (!io) return;
  io.to(`pharmacy:${pharmacyId}`).emit(event, data);
};

const emitToAdmin = (event, data) => {
  if (!io) return;
  io.to('admins').emit(event, data);
};

const emitToAll = (event, data) => {
  if (!io) return;
  io.emit(event, data);
};

module.exports = { initSocketIO, emitToPharmacy, emitToAdmin, emitToAll };
