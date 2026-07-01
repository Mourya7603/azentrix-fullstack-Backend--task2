const jwt = require('jsonwebtoken');
const User = require('../models/User');

let io;
const connectedUsers = new Map(); // ✅ Track connected users

exports.initializeSocket = (socketIo) => {
  io = socketIo;
  
  // Middleware for authentication
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token;
      if (!token) {
        return next(new Error('Authentication required'));
      }
      
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('-password');
      
      if (!user) {
        return next(new Error('User not found'));
      }
      
      socket.user = user;
      next();
    } catch (error) {
      console.error('Socket authentication error:', error);
      next(new Error('Invalid token'));
    }
  });
  
  io.on('connection', (socket) => {
    const username = socket.user?.username || 'unknown';
    console.log(`🟢 User ${username} connected: ${socket.id}`);
    
    // ✅ Track connected user
    connectedUsers.set(socket.id, {
      userId: socket.user?._id,
      username: username,
      socketId: socket.id,
      boardId: null
    });

    // Join board room
    socket.on('join-board', (boardId) => {
      if (!boardId) {
        socket.emit('error', { message: 'Board ID is required' });
        return;
      }
      
      // Leave previous boards
      if (socket.currentBoard) {
        socket.leave(`board-${socket.currentBoard}`);
        // Update user's board in tracking
        if (connectedUsers.has(socket.id)) {
          connectedUsers.get(socket.id).boardId = null;
        }
      }
      
      socket.join(`board-${boardId}`);
      socket.currentBoard = boardId;
      
      // ✅ Update user's board in tracking
      if (connectedUsers.has(socket.id)) {
        connectedUsers.get(socket.id).boardId = boardId;
      }
      
      console.log(`📋 User ${username} joined board ${boardId}`);
      
      // ✅ Get all users currently in this board
      const boardUsers = [];
      connectedUsers.forEach((user) => {
        if (user.boardId === boardId && user.userId !== socket.user?._id) {
          boardUsers.push({
            userId: user.userId,
            username: user.username,
            socketId: user.socketId
          });
        }
      });
      
      // ✅ Send current users to the new joiner
      socket.emit('board-users', boardUsers);
      
      // ✅ Notify others in the board
      socket.to(`board-${boardId}`).emit('user-joined', {
        userId: socket.user._id,
        username: username,
        socketId: socket.id
      });
    });

    // Leave board room
    socket.on('leave-board', (boardId) => {
      if (boardId) {
        socket.leave(`board-${boardId}`);
        console.log(`📤 User ${username} left board ${boardId}`);
        
        // ✅ Update user's board in tracking
        if (connectedUsers.has(socket.id)) {
          connectedUsers.get(socket.id).boardId = null;
        }
        
        socket.to(`board-${boardId}`).emit('user-left', {
          userId: socket.user._id,
          username: username,
          socketId: socket.id
        });
        
        if (socket.currentBoard === boardId) {
          socket.currentBoard = null;
        }
      }
    });

    // ✅ Handle card created - ensure username is passed
    socket.on('card-created', (data) => {
      const { boardId, card, createdBy } = data;
      if (boardId && card) {
        const creator = createdBy || username || 'someone';
        console.log(`📝 User ${creator} created card: ${card.title}`);
        // ✅ Broadcast to ALL clients in the board including sender
        io.to(`board-${boardId}`).emit('card-created', {
          boardId,
          card,
          createdBy: creator
        });
      }
    });

    // ✅ Handle card updated - ensure username is passed
    socket.on('card-updated', (data) => {
      const { boardId, card, updatedBy } = data;
      if (boardId && card) {
        const updater = updatedBy || username || 'someone';
        console.log(`✏️ User ${updater} updated card: ${card.title}`);
        io.to(`board-${boardId}`).emit('card-updated', {
          boardId,
          card,
          updatedBy: updater
        });
      }
    });

    // ✅ Handle card deleted - ensure username is passed
    socket.on('card-deleted', (data) => {
      const { boardId, cardId, deletedBy } = data;
      if (boardId && cardId) {
        const deleter = deletedBy || username || 'someone';
        console.log(`🗑️ User ${deleter} deleted card: ${cardId}`);
        io.to(`board-${boardId}`).emit('card-deleted', {
          boardId,
          cardId,
          deletedBy: deleter
        });
      }
    });

    // ✅ Handle card moved - ensure username is passed
    socket.on('card-moved', (data) => {
      const { boardId, cardId, fromColumn, toColumn, movedBy } = data;
      if (boardId && cardId) {
        const mover = movedBy || username || 'someone';
        console.log(`🔄 User ${mover} moved card ${cardId} from ${fromColumn} to ${toColumn}`);
        // ✅ Broadcast to ALL clients in the board including sender
        io.to(`board-${boardId}`).emit('card-moved', {
          boardId,
          cardId,
          fromColumn,
          toColumn,
          movedBy: mover
        });
      }
    });

    // Handle typing indicator
    socket.on('typing', (data) => {
      const { boardId, isTyping } = data;
      if (boardId) {
        socket.to(`board-${boardId}`).emit('user-typing', {
          userId: socket.user._id,
          username: username,
          isTyping
        });
      }
    });

    // Handle disconnection
    socket.on('disconnect', () => {
      console.log(`🔴 User ${username} disconnected: ${socket.id}`);
      
      // ✅ Remove from tracking
      const userData = connectedUsers.get(socket.id);
      connectedUsers.delete(socket.id);
      
      if (socket.currentBoard && userData) {
        io.to(`board-${socket.currentBoard}`).emit('user-left', {
          userId: socket.user?._id,
          username: username,
          socketId: socket.id
        });
      }
    });
  });
};

exports.getIo = () => {
  if (!io) {
    throw new Error('Socket.io not initialized. Call initializeSocket first.');
  }
  return io;
};