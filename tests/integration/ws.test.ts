import type { Server } from "http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../server/app";
import { db, pool } from "../../server/db";
import { rooms } from "@shared/schema";
import { eq } from "drizzle-orm";
import WebSocket from "ws";
import request from "supertest";

interface WsMessage {
  type: string;
  [key: string]: any;
}

async function waitForMessage(
  messages: WsMessage[],
  predicate: (msg: WsMessage) => boolean,
  timeoutMs = 5000,
  fromIndex = 0,
): Promise<WsMessage> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const match = messages.slice(fromIndex).find(predicate);
    if (match) {
      return match;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for WebSocket message. Received from index ${fromIndex}: ${JSON.stringify(messages.slice(fromIndex))}`,
  );
}

describe("WebSocket integration", () => {
  let httpServer: Server;
  let baseUrl: string;
  let wsUrl: string;
  const createdRoomCodes: string[] = [];
  const openSockets: WebSocket[] = [];

  async function connectWs(): Promise<{ ws: WebSocket; messages: WsMessage[] }> {
    const ws = new WebSocket(wsUrl);
    const messages: WsMessage[] = [];
    openSockets.push(ws);

    ws.on("message", (data) => {
      messages.push(JSON.parse(data.toString()) as WsMessage);
    });

    await new Promise<void>((resolve, reject) => {
      const onOpen = () => {
        ws.off("error", onError);
        resolve();
      };
      const onError = (err: Error) => {
        ws.off("open", onOpen);
        reject(err);
      };
      ws.once("open", onOpen);
      ws.once("error", onError);
    });

    return { ws, messages };
  }

  beforeAll(async () => {
    const created = await createApp();
    httpServer = created.httpServer;

    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => resolve());
    });

    const address = httpServer.address();
    if (!address || typeof address === "string") {
      throw new Error("Expected numeric server port");
    }

    baseUrl = `http://127.0.0.1:${address.port}`;
    wsUrl = `ws://127.0.0.1:${address.port}/ws`;
  });

  afterAll(async () => {
    await Promise.all(
      openSockets.map(
        (ws) =>
          new Promise<void>((resolve) => {
            if (ws.readyState === WebSocket.CLOSED) {
              resolve();
              return;
            }
            const timer = setTimeout(() => {
              ws.terminate();
              resolve();
            }, 1000);
            ws.once("close", () => {
              clearTimeout(timer);
              resolve();
            });
            if (
              ws.readyState === WebSocket.OPEN ||
              ws.readyState === WebSocket.CONNECTING
            ) {
              ws.close();
            }
          }),
      ),
    );

    for (const code of createdRoomCodes) {
      await db.delete(rooms).where(eq(rooms.code, code));
    }

    if (httpServer) {
      httpServer.closeAllConnections?.();
      if (httpServer.listening) {
        await new Promise<void>((resolve, reject) => {
          httpServer.close((err) => (err ? reject(err) : resolve()));
        });
      } else {
        httpServer.close();
      }
    }

    await pool.end();
  });

  it("returns Room not found error when joining nonexistent room NOPE99", async () => {
    const { ws, messages } = await connectWs();

    ws.send(
      JSON.stringify({
        type: "join_room",
        roomCode: "NOPE99",
        deviceType: "mobile",
        deviceName: "Phone",
      }),
    );

    const errMsg = await waitForMessage(messages, (msg) => msg.type === "error");
    expect(errMsg).toEqual({ type: "error", message: "Room not found" });
  });

  it("broadcasts room state, device presence, queue additions, playback controls, skip, and disconnect", async () => {
    const createRes = await request(baseUrl).post("/api/rooms");
    expect(createRes.status).toBe(200);
    const roomCode = createRes.body.code as string;
    createdRoomCodes.push(roomCode);

    const { ws: tvWs, messages: tvMessages } = await connectWs();
    tvWs.send(
      JSON.stringify({
        type: "join_room",
        roomCode,
        deviceType: "tv",
        deviceName: "TV",
      }),
    );

    const tvRoomState = await waitForMessage(
      tvMessages,
      (msg) => msg.type === "room_state",
    );
    expect(tvRoomState.room.code).toBe(roomCode);
    expect(tvRoomState.queue).toEqual([]);

    const beforeMobileJoinIdx = tvMessages.length;
    const { ws: mobileWs, messages: mobileMessages } = await connectWs();
    mobileWs.send(
      JSON.stringify({
        type: "join_room",
        roomCode,
        deviceType: "mobile",
        deviceName: "Phone",
      }),
    );

    await waitForMessage(mobileMessages, (msg) => msg.type === "room_state");

    const deviceJoined = await waitForMessage(
      tvMessages,
      (msg) => msg.type === "device_joined",
      5000,
      beforeMobileJoinIdx,
    );
    expect(deviceJoined.device.name).toBe("Phone");
    expect(deviceJoined.device.type).toBe("mobile");

    const song1 = {
      videoId: "ws-song-1",
      title: "First Karaoke Song",
      thumbnail: "https://example.com/ws1.jpg",
      channelTitle: "Channel One",
      duration: "3:20",
    };
    const song2 = {
      videoId: "ws-song-2",
      title: "Second Karaoke Song",
      thumbnail: "https://example.com/ws2.jpg",
      channelTitle: "Channel Two",
      duration: "4:05",
    };

    const beforeSong1Idx = tvMessages.length;
    const add1Res = await request(baseUrl)
      .post(`/api/rooms/${roomCode}/queue`)
      .send(song1);
    expect(add1Res.status).toBe(200);

    const currentSong1 = await waitForMessage(
      tvMessages,
      (msg) => msg.type === "current_song" && msg.videoId === song1.videoId,
      5000,
      beforeSong1Idx,
    );
    expect(currentSong1.title).toBe(song1.title);

    const playbackStarted = await waitForMessage(
      tvMessages,
      (msg) => msg.type === "playback_state" && msg.isPlaying === true,
      5000,
      beforeSong1Idx,
    );
    expect(playbackStarted.isPlaying).toBe(true);

    const song1Added = await waitForMessage(
      tvMessages,
      (msg) => msg.type === "song_added" && msg.song?.videoId === song1.videoId,
      5000,
      beforeSong1Idx,
    );
    expect(song1Added.song.status).toBe("playing");

    const queueAfterSong1 = await waitForMessage(
      tvMessages,
      (msg) =>
        msg.type === "queue_updated" &&
        Array.isArray(msg.queue) &&
        msg.queue.length === 1,
      5000,
      beforeSong1Idx,
    );
    expect(queueAfterSong1.queue[0].videoId).toBe(song1.videoId);

    const beforeSong2Idx = tvMessages.length;
    const add2Res = await request(baseUrl)
      .post(`/api/rooms/${roomCode}/queue`)
      .send(song2);
    expect(add2Res.status).toBe(200);

    const song2Added = await waitForMessage(
      tvMessages,
      (msg) => msg.type === "song_added" && msg.song?.videoId === song2.videoId,
      5000,
      beforeSong2Idx,
    );
    expect(song2Added.song.status).toBe("waiting");

    const queueAfterSong2 = await waitForMessage(
      tvMessages,
      (msg) =>
        msg.type === "queue_updated" &&
        Array.isArray(msg.queue) &&
        msg.queue.length === 2,
      5000,
      beforeSong2Idx,
    );
    expect(queueAfterSong2.queue.map((item: any) => item.videoId)).toEqual([
      song1.videoId,
      song2.videoId,
    ]);

    const beforePauseIdx = tvMessages.length;
    mobileWs.send(JSON.stringify({ type: "pause" }));
    const pausedState = await waitForMessage(
      tvMessages,
      (msg) => msg.type === "playback_state",
      5000,
      beforePauseIdx,
    );
    expect(pausedState.isPlaying).toBe(false);

    const beforePlayIdx = tvMessages.length;
    mobileWs.send(JSON.stringify({ type: "play" }));
    const resumedState = await waitForMessage(
      tvMessages,
      (msg) => msg.type === "playback_state",
      5000,
      beforePlayIdx,
    );
    expect(resumedState.isPlaying).toBe(true);

    const beforeSkipIdx = tvMessages.length;
    tvWs.send(JSON.stringify({ type: "skip_song" }));

    const currentSong2 = await waitForMessage(
      tvMessages,
      (msg) => msg.type === "current_song" && msg.videoId === song2.videoId,
      5000,
      beforeSkipIdx,
    );
    expect(currentSong2.title).toBe(song2.title);

    const queueAfterSkip = await waitForMessage(
      tvMessages,
      (msg) =>
        msg.type === "queue_updated" &&
        Array.isArray(msg.queue) &&
        msg.queue.length === 1 &&
        msg.queue[0].videoId === song2.videoId,
      5000,
      beforeSkipIdx,
    );
    expect(queueAfterSkip.queue[0].status).toBe("playing");

    const beforeCloseIdx = tvMessages.length;
    mobileWs.close();

    const deviceLeft = await waitForMessage(
      tvMessages,
      (msg) => msg.type === "device_left",
      5000,
      beforeCloseIdx,
    );
    expect(deviceLeft.deviceName).toBe("Phone");
  });

  it("responds to ping with pong, normalizes lowercase roomCode, and syncs room_state after TV reconnect", async () => {
    const createRes = await request(baseUrl).post("/api/rooms");
    expect(createRes.status).toBe(200);
    const code = createRes.body.code as string;
    createdRoomCodes.push(code);

    const { ws: tvWs, messages: tvMessages } = await connectWs();
    tvWs.send(JSON.stringify({ type: "ping" }));
    const pongMsg = await waitForMessage(tvMessages, (msg) => msg.type === "pong");
    expect(pongMsg).toEqual({ type: "pong" });

    // Lowercase roomCode should still join cleanly
    tvWs.send(
      JSON.stringify({
        type: "join_room",
        roomCode: code.toLowerCase(),
        deviceName: "TV",
        deviceType: "tv",
      }),
    );
    const initialState = await waitForMessage(tvMessages, (msg) => msg.type === "room_state");
    expect(initialState.room.code).toBe(code);

    // Simulate TV idle disconnect (e.g., proxy timeout) before Mobile adds a song
    tvWs.close();
    await new Promise((resolve) => setTimeout(resolve, 50));

    const song1 = {
      videoId: "reconnect-vid-1",
      title: "Reconnect Karaoke Song",
      thumbnail: "https://example.com/rc1.jpg",
      channelTitle: "Reconnect Channel",
      duration: "3:45",
    };
    const addRes = await request(baseUrl)
      .post(`/api/rooms/${code}/queue`)
      .send(song1);
    expect(addRes.status).toBe(200);

    // TV reconnects and receives full room_state including active song
    const { ws: tvWs2, messages: tvMessages2 } = await connectWs();
    tvWs2.send(
      JSON.stringify({
        type: "join_room",
        roomCode: code,
        deviceName: "TV",
        deviceType: "tv",
      }),
    );
    const syncedState = await waitForMessage(tvMessages2, (msg) => msg.type === "room_state");
    expect(syncedState.room.currentVideoId).toBe(song1.videoId);
    expect(syncedState.room.isPlaying).toBe(true);
    expect(syncedState.queue).toHaveLength(1);
    expect(syncedState.queue[0].videoId).toBe(song1.videoId);
    expect(syncedState.queue[0].status).toBe("playing");
  });
});
