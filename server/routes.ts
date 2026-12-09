import type { Express } from "express";
import { type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";
import { testConnection } from "./db";
import { addToQueueSchema, generateRoomCode, parseDuration } from "./utils";
import type { WSMessage, ConnectedDevice } from "@shared/schema";
import { randomUUID } from "crypto";

let currentKeyIndex = 0;

export function resetApiKeyIndex(): void {
  currentKeyIndex = 0;
}

function getConfiguredApiKeys(): string[] {
  return [
    process.env.GOOGLE_API_KEY,
    process.env.GOOGLE_API_KEY_2,
    process.env.GOOGLE_API_KEY_3,
  ].filter(Boolean) as string[];
}

function getNextApiKey(): { key: string; index: number; total: number } | null {
  const apiKeys = getConfiguredApiKeys();
  if (apiKeys.length === 0) return null;
  const index = currentKeyIndex % apiKeys.length;
  const key = apiKeys[index];
  currentKeyIndex = (index + 1) % apiKeys.length;
  return { key, index, total: apiKeys.length };
}

interface DeviceConnection {
  ws: WebSocket;
  device: ConnectedDevice;
}

const roomConnections = new Map<string, Set<WebSocket>>();
const roomDevices = new Map<string, Map<WebSocket, ConnectedDevice>>();

function getDevicesInRoom(roomId: string): ConnectedDevice[] {
  const devices = roomDevices.get(roomId);
  if (!devices) return [];
  return Array.from(devices.values());
}

function broadcastToRoom(roomId: string, message: WSMessage, excludeWs?: WebSocket) {
  const connections = roomConnections.get(roomId);
  if (!connections) return;
  
  const messageStr = JSON.stringify(message);
  connections.forEach(ws => {
    if (ws !== excludeWs && ws.readyState === WebSocket.OPEN) {
      ws.send(messageStr);
    }
  });
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  const aliveSockets = new WeakMap<WebSocket, boolean>();

  // Keep proxies (Cloudflare 100s idle timeout) and client presence clean
  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((client) => {
      if (aliveSockets.get(client) === false) {
        client.terminate();
        return;
      }
      aliveSockets.set(client, false);
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    });
  }, 30000);
  heartbeatInterval.unref();

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  httpServer.on('close', () => {
    clearInterval(heartbeatInterval);
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.close();
      }
    });
    wss.close();
  });

  wss.on('connection', (ws: WebSocket) => {
    let currentRoomId: string | null = null;
    let currentRoomCode: string | null = null;
    let currentDeviceId: string | null = null;

    aliveSockets.set(ws, true);
    ws.on('pong', () => {
      aliveSockets.set(ws, true);
    });

    ws.on('message', async (data) => {
      aliveSockets.set(ws, true);
      try {
        const message = JSON.parse(data.toString()) as WSMessage;

        switch (message.type) {
          case 'ping': {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'pong' }));
            }
            break;
          }

          case 'join_room': {
            const roomCode = message.roomCode.trim().toUpperCase();
            const room = await storage.getRoomByCode(roomCode);
            if (!room) {
              ws.send(JSON.stringify({ type: 'error', message: 'Room not found' }));
              return;
            }

            currentRoomId = room.id;
            currentRoomCode = room.code;
            currentDeviceId = randomUUID();
            
            if (!roomConnections.has(room.id)) {
              roomConnections.set(room.id, new Set());
            }
            const connections = roomConnections.get(room.id)!;
            connections.add(ws);

            // Track device
            const device: ConnectedDevice = {
              id: currentDeviceId,
              name: message.deviceName || `Guest ${Math.floor(Math.random() * 1000)}`,
              type: message.deviceType || 'mobile',
              joinedAt: new Date().toISOString(),
            };
            
            if (!roomDevices.has(room.id)) {
              roomDevices.set(room.id, new Map());
            }
            roomDevices.get(room.id)!.set(ws, device);

            console.log(`[ws] ${device.type} (${device.name}) joined room ${room.code} (clients=${connections.size})`);

            const queue = await storage.getQueueByRoomId(room.id);
            const devices = getDevicesInRoom(room.id);
            
            ws.send(JSON.stringify({
              type: 'room_state',
              room,
              queue,
              devices
            }));

            // Broadcast device joined to others
            broadcastToRoom(room.id, { type: 'device_joined', device }, ws);
            break;
          }

          case 'play': {
            if (!currentRoomId) return;
            await storage.updateRoom(currentRoomId, { isPlaying: true });
            broadcastToRoom(currentRoomId, { type: 'playback_state', isPlaying: true });
            break;
          }

          case 'pause': {
            if (!currentRoomId) return;
            await storage.updateRoom(currentRoomId, { isPlaying: false });
            broadcastToRoom(currentRoomId, { type: 'playback_state', isPlaying: false });
            break;
          }

          case 'skip_song': {
            if (!currentRoomId) return;
            
            const room = await storage.getRoom(currentRoomId);
            if (!room) return;

            const queue = await storage.getQueueByRoomId(currentRoomId);
            const currentItem = queue.find(item => item.status === 'playing');
            
            if (currentItem) {
              await storage.removeFromQueue(currentItem.id);
            }

            const nextItem = await storage.getNextInQueue(currentRoomId);
            
            if (nextItem) {
              await storage.updateQueueItem(nextItem.id, { status: 'playing' });
              await storage.updateRoom(currentRoomId, {
                currentVideoId: nextItem.videoId,
                currentVideoTitle: nextItem.title,
                currentVideoThumbnail: nextItem.thumbnail,
                isPlaying: true
              });
              
              const updatedQueue = await storage.getQueueByRoomId(currentRoomId);
              broadcastToRoom(currentRoomId, {
                type: 'current_song',
                videoId: nextItem.videoId,
                title: nextItem.title,
                thumbnail: nextItem.thumbnail
              });
              broadcastToRoom(currentRoomId, { type: 'queue_updated', queue: updatedQueue });
              broadcastToRoom(currentRoomId, { type: 'playback_state', isPlaying: true });
            } else {
              await storage.updateRoom(currentRoomId, {
                currentVideoId: null,
                currentVideoTitle: null,
                currentVideoThumbnail: null,
                isPlaying: false
              });
              
              broadcastToRoom(currentRoomId, {
                type: 'current_song',
                videoId: null,
                title: null,
                thumbnail: null
              });
              broadcastToRoom(currentRoomId, { type: 'queue_updated', queue: [] });
              broadcastToRoom(currentRoomId, { type: 'playback_state', isPlaying: false });
            }
            break;
          }
        }
      } catch (error) {
        console.error('WebSocket message error:', error);
        ws.send(JSON.stringify({ type: 'error', message: 'Invalid message format' }));
      }
    });

    ws.on('close', () => {
      if (currentRoomId) {
        // Get device info before removing
        const devices = roomDevices.get(currentRoomId);
        let leftDevice: ConnectedDevice | undefined;
        if (devices) {
          leftDevice = devices.get(ws);
          devices.delete(ws);
          if (devices.size === 0) {
            roomDevices.delete(currentRoomId);
          }
        }

        const connections = roomConnections.get(currentRoomId);
        if (connections) {
          connections.delete(ws);
          console.log(`[ws] ${leftDevice?.type ?? 'unknown'} (${leftDevice?.name ?? 'unknown'}) left room ${currentRoomCode ?? currentRoomId} (remaining=${connections.size})`);
          if (connections.size === 0) {
            roomConnections.delete(currentRoomId);
          } else if (leftDevice) {
            // Broadcast device left to remaining connections
            broadcastToRoom(currentRoomId, { 
              type: 'device_left', 
              deviceId: leftDevice.id,
              deviceName: leftDevice.name
            });
          }
        }
      }
    });
  });

  // Health check endpoint verifying Express + PostgreSQL connectivity
  app.get('/api/health', async (_req, res) => {
    const dbConnected = await testConnection(true);
    const timestamp = new Date().toISOString();
    if (!dbConnected) {
      return res.status(503).json({ status: 'error', db: 'disconnected', timestamp });
    }
    return res.json({ status: 'ok', db: 'connected', timestamp });
  });

  app.post('/api/rooms', async (req, res) => {
    try {
      let code = generateRoomCode();
      let existingRoom = await storage.getRoomByCode(code);
      while (existingRoom) {
        code = generateRoomCode();
        existingRoom = await storage.getRoomByCode(code);
      }

      const room = await storage.createRoom({
        code,
        currentVideoId: null,
        currentVideoTitle: null,
        currentVideoThumbnail: null,
        isPlaying: false
      });

      res.json(room);
    } catch (error) {
      console.error('Error creating room:', error);
      res.status(500).json({ error: 'Failed to create room' });
    }
  });

  app.get('/api/rooms/:code', async (req, res) => {
    try {
      const room = await storage.getRoomByCode(req.params.code.toUpperCase());
      if (!room) {
        return res.status(404).json({ error: 'Room not found' });
      }
      
      const queue = await storage.getQueueByRoomId(room.id);
      res.json({ room, queue });
    } catch (error) {
      console.error('Error fetching room:', error);
      res.status(500).json({ error: 'Failed to fetch room' });
    }
  });

  app.get('/api/youtube/search', async (req, res) => {
    try {
      const query = req.query.q as string;
      if (!query) {
        return res.status(400).json({ error: 'Search query required' });
      }

      const keyInfo = getNextApiKey();
      if (!keyInfo) {
        return res.status(500).json({ error: 'YouTube API key not configured' });
      }
      const { key: apiKey, index, total } = keyInfo;

      console.log(`Using YouTube API key index: ${index} of ${total}`);

      const searchQuery = `${query} karaoke`;
      const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=20&q=${encodeURIComponent(searchQuery)}&key=${apiKey}`;
      
      const searchResponse = await fetch(searchUrl);
      if (!searchResponse.ok) {
        throw new Error(`YouTube API error: ${searchResponse.status}`);
      }
      
      const searchData = await searchResponse.json();
      
      const videoIds = searchData.items.map((item: any) => item.id.videoId).join(',');
      const detailsUrl = `https://www.googleapis.com/youtube/v3/videos?part=contentDetails,snippet&id=${videoIds}&key=${apiKey}`;
      
      const detailsResponse = await fetch(detailsUrl);
      if (!detailsResponse.ok) {
        throw new Error(`YouTube API error: ${detailsResponse.status}`);
      }
      
      const detailsData = await detailsResponse.json();
      
      const results = detailsData.items.map((item: any) => ({
        videoId: item.id,
        title: item.snippet.title,
        thumbnail: item.snippet.thumbnails.medium?.url || item.snippet.thumbnails.default?.url,
        channelTitle: item.snippet.channelTitle,
        duration: parseDuration(item.contentDetails.duration)
      }));

      res.json(results);
    } catch (error) {
      console.error('Error searching YouTube:', error);
      res.status(500).json({ error: 'Failed to search YouTube' });
    }
  });

  app.post('/api/rooms/:code/queue', async (req, res) => {
    try {
      const room = await storage.getRoomByCode(req.params.code.toUpperCase());
      if (!room) {
        return res.status(404).json({ error: 'Room not found' });
      }

      const validation = addToQueueSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({ error: 'Missing required fields', details: validation.error.issues });
      }
      
      const { videoId, title, thumbnail, channelTitle, duration } = validation.data;

      const maxPosition = await storage.getMaxPosition(room.id);
      const isFirstSong = maxPosition === 0;
      
      const queueItem = await storage.addToQueue({
        roomId: room.id,
        videoId,
        title,
        thumbnail,
        channelTitle: channelTitle || null,
        duration: duration || null,
        position: maxPosition + 1,
        status: isFirstSong ? 'playing' : 'waiting'
      });

      if (isFirstSong) {
        await storage.updateRoom(room.id, {
          currentVideoId: videoId,
          currentVideoTitle: title,
          currentVideoThumbnail: thumbnail,
          isPlaying: true
        });

        broadcastToRoom(room.id, {
          type: 'current_song',
          videoId,
          title,
          thumbnail
        });
        broadcastToRoom(room.id, { type: 'playback_state', isPlaying: true });
      }

      const queue = await storage.getQueueByRoomId(room.id);
      const clientCount = roomConnections.get(room.id)?.size ?? 0;
      console.log(`[ws] broadcasting queue add in room ${room.code} to ${clientCount} client(s) (firstSong=${isFirstSong})`);

      broadcastToRoom(room.id, { type: 'song_added', song: queueItem });
      broadcastToRoom(room.id, { type: 'queue_updated', queue });

      res.json(queueItem);
    } catch (error) {
      console.error('Error adding to queue:', error);
      res.status(500).json({ error: 'Failed to add to queue' });
    }
  });

  app.delete('/api/rooms/:code/queue/:itemId', async (req, res) => {
    try {
      const room = await storage.getRoomByCode(req.params.code.toUpperCase());
      if (!room) {
        return res.status(404).json({ error: 'Room not found' });
      }

      const queue = await storage.getQueueByRoomId(room.id);
      const itemToRemove = queue.find(item => item.id === req.params.itemId);
      
      if (!itemToRemove) {
        return res.status(404).json({ error: 'Queue item not found' });
      }

      const wasPlaying = itemToRemove.status === 'playing';
      
      await storage.removeFromQueue(req.params.itemId);
      
      if (wasPlaying) {
        const nextItem = await storage.getNextInQueue(room.id);
        if (nextItem) {
          await storage.updateQueueItem(nextItem.id, { status: 'playing' });
          await storage.updateRoom(room.id, {
            currentVideoId: nextItem.videoId,
            currentVideoTitle: nextItem.title,
            currentVideoThumbnail: nextItem.thumbnail,
            isPlaying: true
          });
          broadcastToRoom(room.id, {
            type: 'current_song',
            videoId: nextItem.videoId,
            title: nextItem.title,
            thumbnail: nextItem.thumbnail
          });
          broadcastToRoom(room.id, { type: 'playback_state', isPlaying: true });
        } else {
          await storage.updateRoom(room.id, {
            currentVideoId: null,
            currentVideoTitle: null,
            currentVideoThumbnail: null,
            isPlaying: false
          });
          broadcastToRoom(room.id, {
            type: 'current_song',
            videoId: null,
            title: null,
            thumbnail: null
          });
          broadcastToRoom(room.id, { type: 'playback_state', isPlaying: false });
        }
      }

      const updatedQueue = await storage.getQueueByRoomId(room.id);
      broadcastToRoom(room.id, { type: 'song_removed', songId: req.params.itemId });
      broadcastToRoom(room.id, { type: 'queue_updated', queue: updatedQueue });

      res.json({ success: true });
    } catch (error) {
      console.error('Error removing from queue:', error);
      res.status(500).json({ error: 'Failed to remove from queue' });
    }
  });

  return httpServer;
}
