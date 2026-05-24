# GooseLive - Global Live Broadcasting Platform

A real-time live streaming platform with WebRTC peer-to-peer video, Socket.io signaling, and live chat.

## Features

- **Live Streaming** - Screen share, camera, or both via WebRTC
- **Real-time Chat** - Live chat with streamer badges and moderation
- **Viewer Analytics** - Live viewer counts, likes, duration tracking
- **Stream Discovery** - Browse live streams by category
- **Responsive Design** - Works on desktop and mobile
- **PWA Support** - Install as app on home screen

## Quick Start (Local)

```bash
# 1. Install dependencies
npm install

# 2. Start the server
npm start

# 3. Open http://localhost:3000 in your browser
```

## Deploy to the Internet (Free Options)

### Option 1: Render (Recommended)
1. Go to [render.com](https://render.com) and sign up
2. Click "New +" → "Web Service"
3. Connect your GitHub repo or upload files
4. Set build command: `npm install`
5. Set start command: `npm start`
6. Click "Create Web Service"
7. Your app will be live at `https://gooselive-xxx.onrender.com`

### Option 2: Railway
1. Go to [railway.app](https://railway.app) and sign up
2. Click "New Project" → "Deploy from GitHub repo"
3. Select your repo
4. Railway auto-detects Node.js and deploys
5. Your app will be live instantly

### Option 3: Heroku
```bash
# Install Heroku CLI, then:
heroku login
heroku create gooselive-app
heroku git:remote -a gooselive-app
git push heroku main
```

### Option 4: Self-Hosted (VPS)
```bash
# On your Ubuntu server:
sudo apt update && sudo apt install -y nodejs npm pm2
git clone <your-repo>
cd gooselive-backend
npm install
pm2 start server.js --name gooselive
pm2 startup
pm2 save
```

## Environment Variables

Create a `.env` file:

```
PORT=3000
NODE_ENV=production
```

Optional (for production scaling):
```
# Firebase Admin SDK (for persistent auth/database)
FIREBASE_PROJECT_ID=your-project-id
FIREBASE_PRIVATE_KEY=your-private-key
FIREBASE_CLIENT_EMAIL=your-client-email

# Cloudflare Stream (for CDN streaming to many viewers)
CLOUDFLARE_ACCOUNT_ID=your-account-id
CLOUDFLARE_API_TOKEN=your-api-token
```

## Architecture

```
Browser (Broadcaster)          Server (Node.js)          Browser (Viewer)
       |                              |                          |
       |-- getDisplayMedia()          |                          |
       |-- WebRTC offer ------------->|                          |
       |                              |-- Socket.io broadcast -->|
       |                              |                          |
       |                              |<-- WebRTC answer --------|
       |                              |                          |
       |<-- ICE candidates ---------->|--> ICE candidates ------->|
       |                              |                          |
       |========= Video Stream ==============================>   |
       |                              |                          |
       |-- Chat message ------------->|-- Broadcast ------------->|
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/streams` | List all live streams |
| GET | `/api/streams/:id` | Get stream details |
| GET | `/api/streams/:id/chat` | Get chat history |
| GET | `/api/health` | Server health check |

## Socket.io Events

### Client → Server
- `auth:login` - Authenticate with username
- `auth:guest` - Authenticate as guest
- `stream:start` - Start broadcasting
- `stream:end` - End broadcast
- `stream:join` - Join a stream as viewer
- `stream:leave` - Leave stream
- `stream:like` - Like a stream
- `chat:message` - Send chat message
- `webrtc:offer` - WebRTC offer
- `webrtc:answer` - WebRTC answer
- `webrtc:ice-candidate` - ICE candidate

### Server → Client
- `auth:success` - Authentication successful
- `streams:update` - Live streams list updated
- `stream:created` - Your stream created
- `stream:ended` - Stream ended
- `stream:info` - Stream metadata
- `stream:viewers` - Viewer count update
- `stream:likes` - Like count update
- `chat:message` - New chat message
- `chat:history` - Chat history
- `webrtc:offer` - Incoming WebRTC offer
- `webrtc:answer` - WebRTC answer
- `webrtc:ice-candidate` - ICE candidate

## Scaling for Production

### For Small Streams (1-10 viewers)
The current WebRTC peer-to-peer setup works perfectly. No changes needed.

### For Large Streams (100+ viewers)
Add a media server like:
- **Cloudflare Stream** - `$1 per 1000 minutes` (easiest)
- **Mux** - `$0.004/minute` (developer-friendly)
- **AWS IVS** - `$0.12/hour` (enterprise)

### For Persistent Data
Replace in-memory storage with:
- **Firebase Firestore** - Free tier: 1GB data
- **MongoDB Atlas** - Free tier: 512MB
- **Redis** - For real-time pub/sub

## Troubleshooting

**Port already in use:**
```bash
# Find and kill process on port 3000
lsof -ti:3000 | xargs kill -9
```

**WebRTC not working:**
- Use HTTPS (required for getUserMedia)
- Check STUN servers are accessible
- Open UDP ports 10000-20000

**Socket.io connection fails:**
- Check CORS settings in server.js
- Ensure client and server versions match
- Verify network allows WebSocket connections

## License

MIT License - Free for personal and commercial use.
