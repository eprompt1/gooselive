const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// In-memory storage (replace with Firebase/Redis for production)
const activeStreams = new Map();
const streamViewers = new Map();
const streamChats = new Map();
const users = new Map();

// ==================== STREAM MANAGEMENT ====================

class StreamManager {
  static createStream(streamerId, streamData) {
    const streamId = uuidv4();
    const stream = {
      id: streamId,
      streamerId,
      title: streamData.title || 'Untitled Stream',
      category: streamData.category || 'General',
      description: streamData.description || '',
      thumbnail: streamData.thumbnail || '/assets/default-thumb.jpg',
      startedAt: new Date(),
      viewerCount: 0,
      likes: 0,
      isLive: true,
      quality: streamData.quality || '1080p',
      chatEnabled: true,
      followersOnly: false,
      slowMode: 0
    };
    activeStreams.set(streamId, stream);
    streamViewers.set(streamId, new Set());
    streamChats.set(streamId, []);
    return stream;
  }

  static endStream(streamId) {
    const stream = activeStreams.get(streamId);
    if (stream) {
      stream.isLive = false;
      stream.endedAt = new Date();
      // Keep stream data for 1 hour then clean up
      setTimeout(() => {
        activeStreams.delete(streamId);
        streamViewers.delete(streamId);
        streamChats.delete(streamId);
      }, 3600000);
    }
    return stream;
  }

  static getLiveStreams() {
    return Array.from(activeStreams.values()).filter(s => s.isLive);
  }

  static getStream(streamId) {
    return activeStreams.get(streamId);
  }

  static addViewer(streamId, socketId) {
    const viewers = streamViewers.get(streamId);
    if (viewers) {
      viewers.add(socketId);
      const stream = activeStreams.get(streamId);
      if (stream) stream.viewerCount = viewers.size;
      return viewers.size;
    }
    return 0;
  }

  static removeViewer(streamId, socketId) {
    const viewers = streamViewers.get(streamId);
    if (viewers) {
      viewers.delete(socketId);
      const stream = activeStreams.get(streamId);
      if (stream) stream.viewerCount = viewers.size;
      return viewers.size;
    }
    return 0;
  }
}

// ==================== CHAT MANAGEMENT ====================

class ChatManager {
  static addMessage(streamId, message) {
    const chat = streamChats.get(streamId);
    if (chat) {
      const msg = {
        id: uuidv4(),
        ...message,
        timestamp: new Date().toISOString()
      };
      chat.push(msg);
      // Keep last 500 messages
      if (chat.length > 500) chat.shift();
      return msg;
    }
    return null;
  }

  static getMessages(streamId, limit = 50) {
    const chat = streamChats.get(streamId);
    return chat ? chat.slice(-limit) : [];
  }
}

// ==================== SOCKET.IO HANDLERS ====================

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  // Store user info
  socket.userData = {
    id: socket.id,
    username: null,
    avatar: null,
    isStreamer: false,
    currentStream: null
  };

  // ==================== AUTH ====================

  socket.on('auth:login', (data) => {
    socket.userData.username = data.username || `User_${socket.id.slice(-4)}`;
    socket.userData.avatar = data.avatar || generateAvatar(socket.userData.username);
    socket.emit('auth:success', {
      id: socket.id,
      username: socket.userData.username,
      avatar: socket.userData.avatar
    });
    console.log(`User logged in: ${socket.userData.username}`);
  });

  socket.on('auth:guest', () => {
    socket.userData.username = `Guest_${socket.id.slice(-4)}`;
    socket.userData.avatar = generateAvatar(socket.userData.username);
    socket.emit('auth:success', {
      id: socket.id,
      username: socket.userData.username,
      avatar: socket.userData.avatar
    });
  });

  // ==================== STREAMING ====================

  socket.on('stream:start', (data) => {
    const stream = StreamManager.createStream(socket.id, data);
    socket.userData.isStreamer = true;
    socket.userData.currentStream = stream.id;
    socket.join(`stream:${stream.id}`);
    socket.join(`streamer:${stream.id}`);

    socket.emit('stream:created', {
      streamId: stream.id,
      rtmpUrl: `rtmp://${process.env.HOST || 'localhost'}/live/${stream.id}`,
      webrtcRoom: stream.id
    });

    // Notify all clients about new stream
    io.emit('streams:update', StreamManager.getLiveStreams());

    console.log(`Stream started: ${stream.id} by ${socket.userData.username}`);
  });

  socket.on('stream:end', () => {
    if (socket.userData.currentStream) {
      const stream = StreamManager.endStream(socket.userData.currentStream);
      if (stream) {
        io.to(`stream:${stream.id}`).emit('stream:ended', { streamId: stream.id });
        io.emit('streams:update', StreamManager.getLiveStreams());
      }
      socket.userData.isStreamer = false;
      socket.userData.currentStream = null;
    }
  });

  socket.on('stream:join', (streamId) => {
    const stream = StreamManager.getStream(streamId);
    if (!stream || !stream.isLive) {
      socket.emit('stream:error', { message: 'Stream not found or offline' });
      return;
    }

    socket.userData.currentStream = streamId;
    socket.join(`stream:${streamId}`);

    const viewerCount = StreamManager.addViewer(streamId, socket.id);

    // Send current stream info and chat history
    socket.emit('stream:info', stream);
    socket.emit('chat:history', ChatManager.getMessages(streamId));

    // Notify streamer and other viewers
    io.to(`stream:${streamId}`).emit('stream:viewers', { count: viewerCount });
    io.to(`streamer:${streamId}`).emit('viewer:joined', {
      id: socket.id,
      username: socket.userData.username,
      avatar: socket.userData.avatar
    });

    console.log(`Viewer joined stream ${streamId}: ${socket.userData.username}`);
  });

  socket.on('stream:leave', () => {
    if (socket.userData.currentStream) {
      const viewerCount = StreamManager.removeViewer(
        socket.userData.currentStream, 
        socket.id
      );
      io.to(`stream:${socket.userData.currentStream}`).emit('stream:viewers', { count: viewerCount });
      socket.leave(`stream:${socket.userData.currentStream}`);
      socket.userData.currentStream = null;
    }
  });

  socket.on('stream:like', (streamId) => {
    const stream = StreamManager.getStream(streamId);
    if (stream) {
      stream.likes++;
      io.to(`stream:${streamId}`).emit('stream:likes', { count: stream.likes });
    }
  });

  // ==================== WEBRTC SIGNALING ====================

  socket.on('webrtc:offer', (data) => {
    const { target, offer } = data;
    io.to(target).emit('webrtc:offer', {
      sender: socket.id,
      offer,
      username: socket.userData.username
    });
  });

  socket.on('webrtc:answer', (data) => {
    const { target, answer } = data;
    io.to(target).emit('webrtc:answer', {
      sender: socket.id,
      answer
    });
  });

  socket.on('webrtc:ice-candidate', (data) => {
    const { target, candidate } = data;
    io.to(target).emit('webrtc:ice-candidate', {
      sender: socket.id,
      candidate
    });
  });

  // ==================== CHAT ====================

  socket.on('chat:message', (data) => {
    const { streamId, text } = data;
    const stream = StreamManager.getStream(streamId);

    if (!stream || !stream.chatEnabled) {
      socket.emit('chat:error', { message: 'Chat is disabled' });
      return;
    }

    const message = ChatManager.addMessage(streamId, {
      userId: socket.id,
      username: socket.userData.username,
      avatar: socket.userData.avatar,
      text: sanitizeText(text),
      isStreamer: socket.userData.isStreamer && socket.userData.currentStream === streamId
    });

    if (message) {
      io.to(`stream:${streamId}`).emit('chat:message', message);
    }
  });

  // ==================== DISCONNECT ====================

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);

    // Clean up viewer
    if (socket.userData.currentStream && !socket.userData.isStreamer) {
      const viewerCount = StreamManager.removeViewer(
        socket.userData.currentStream, 
        socket.id
      );
      io.to(`stream:${socket.userData.currentStream}`).emit('stream:viewers', { count: viewerCount });
    }

    // End stream if user was streaming
    if (socket.userData.isStreamer && socket.userData.currentStream) {
      StreamManager.endStream(socket.userData.currentStream);
      io.emit('streams:update', StreamManager.getLiveStreams());
    }
  });
});

// ==================== REST API ====================

// Get all live streams
app.get('/api/streams', (req, res) => {
  const streams = StreamManager.getLiveStreams();
  res.json({ success: true, streams });
});

// Get specific stream
app.get('/api/streams/:id', (req, res) => {
  const stream = StreamManager.getStream(req.params.id);
  if (!stream) {
    return res.status(404).json({ success: false, message: 'Stream not found' });
  }
  res.json({ success: true, stream });
});

// Get stream chat history
app.get('/api/streams/:id/chat', (req, res) => {
  const messages = ChatManager.getMessages(req.params.id, 100);
  res.json({ success: true, messages });
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'healthy', 
    uptime: process.uptime(),
    activeStreams: activeStreams.size,
    totalViewers: Array.from(streamViewers.values()).reduce((a, b) => a + b.size, 0)
  });
});

// Serve the main app
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ==================== UTILITIES ====================

function generateAvatar(username) {
  const colors = ['#6366f1', '#ec4899', '#22c55e', '#f59e0b', '#06b6d4', '#8b5cf6'];
  const color = colors[username.charCodeAt(0) % colors.length];
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(username)}&background=${color.replace('#', '')}&color=fff&size=128`;
}

function sanitizeText(text) {
  return text
    .replace(/[<>]/g, '')
    .substring(0, 500)
    .trim();
}

// ==================== START SERVER ====================

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════╗
║           GooseLive Server               ║
║                                          ║
║  🚀 Server running on port ${PORT}          ║
║  📡 WebRTC Signaling: Active             ║
║  💬 Real-time Chat: Active               ║
║  📺 Stream Management: Active            ║
║                                          ║
╚══════════════════════════════════════════╝
  `);
});

module.exports = { app, server, io };