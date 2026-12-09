import type { Express } from "express";
import type { Server } from "http";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../server/app";
import { resetApiKeyIndex } from "../../server/routes";
import * as dbModule from "../../server/db";
import { db, pool } from "../../server/db";
import { rooms } from "@shared/schema";
import { eq } from "drizzle-orm";
import request from "supertest";

describe("REST API integration", () => {
  let app: Express;
  let httpServer: Server;
  const createdRoomCodes: string[] = [];

  beforeAll(async () => {
    const created = await createApp();
    app = created.app;
    httpServer = created.httpServer;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    for (const code of createdRoomCodes) {
      await db.delete(rooms).where(eq(rooms.code, code));
    }

    if (httpServer) {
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

  describe("GET /api/health", () => {
    it("returns 200 with connected db status and valid timestamp", async () => {
      const res = await request(app).get("/api/health");

      expect(res.status).toBe(200);
      expect(res.headers["cache-control"]).toContain("no-store");
      expect(res.body.status).toBe("ok");
      expect(res.body.db).toBe("connected");
      expect(typeof res.body.timestamp).toBe("string");
      expect(Number.isNaN(Date.parse(res.body.timestamp))).toBe(false);
    });

    it("returns 503 with disconnected db status when database connection check fails", async () => {
      vi.spyOn(dbModule, "testConnection").mockResolvedValueOnce(false);

      const res = await request(app).get("/api/health");

      expect(res.status).toBe(503);
      expect(res.headers["cache-control"]).toContain("no-store");
      expect(res.body.db).toBe("disconnected");
    });
  });

  describe("Rooms API", () => {
    it("creates a room and retrieves it by uppercase or lowercase code, returning 404 for nonexistent code", async () => {
      const createRes = await request(app).post("/api/rooms");

      expect(createRes.status).toBe(200);
      expect(createRes.body.code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
      expect(createRes.body.isPlaying).toBe(false);

      const code = createRes.body.code as string;
      createdRoomCodes.push(code);

      const upperRes = await request(app).get(`/api/rooms/${code}`);
      expect(upperRes.status).toBe(200);
      expect(upperRes.headers["cache-control"]).toContain("no-store");
      expect(upperRes.body.room.code).toBe(code);
      expect(upperRes.body.queue).toEqual([]);

      const lowerRes = await request(app).get(`/api/rooms/${code.toLowerCase()}`);
      expect(lowerRes.status).toBe(200);
      expect(lowerRes.body.room.code).toBe(code);

      const notFoundRes = await request(app).get("/api/rooms/ZZZZZZ");
      expect(notFoundRes.status).toBe(404);
    });
  });

  describe("Queue API", () => {
    it("validates queue payloads and manages playing/waiting order on add", async () => {
      const createRes = await request(app).post("/api/rooms");
      expect(createRes.status).toBe(200);
      const code = createRes.body.code as string;
      createdRoomCodes.push(code);

      const invalidRes = await request(app)
        .post(`/api/rooms/${code}/queue`)
        .send({});
      expect(invalidRes.status).toBe(400);

      const song1 = {
        videoId: "vid-1",
        title: "Song One Karaoke",
        thumbnail: "https://example.com/1.jpg",
        channelTitle: "Channel 1",
        duration: "3:45",
      };
      const add1Res = await request(app)
        .post(`/api/rooms/${code}/queue`)
        .send(song1);
      expect(add1Res.status).toBe(200);
      expect(add1Res.body.status).toBe("playing");
      expect(add1Res.body.position).toBe(1);

      const roomAfter1 = await request(app).get(`/api/rooms/${code}`);
      expect(roomAfter1.status).toBe(200);
      expect(roomAfter1.body.room.currentVideoId).toBe(song1.videoId);
      expect(roomAfter1.body.room.isPlaying).toBe(true);

      const song2 = {
        videoId: "vid-2",
        title: "Song Two Karaoke",
        thumbnail: "https://example.com/2.jpg",
        channelTitle: "Channel 2",
        duration: "4:10",
      };
      const add2Res = await request(app)
        .post(`/api/rooms/${code}/queue`)
        .send(song2);
      expect(add2Res.status).toBe(200);
      expect(add2Res.body.status).toBe("waiting");
      expect(add2Res.body.position).toBe(2);
    });

    it("promotes the next song when deleting the playing song and clears playback when deleting the last song", async () => {
      const createRes = await request(app).post("/api/rooms");
      expect(createRes.status).toBe(200);
      const code = createRes.body.code as string;
      createdRoomCodes.push(code);

      const song1 = {
        videoId: "del-vid-1",
        title: "Delete Song One",
        thumbnail: "https://example.com/del1.jpg",
      };
      const song2 = {
        videoId: "del-vid-2",
        title: "Delete Song Two",
        thumbnail: "https://example.com/del2.jpg",
      };

      const add1Res = await request(app)
        .post(`/api/rooms/${code}/queue`)
        .send(song1);
      const add2Res = await request(app)
        .post(`/api/rooms/${code}/queue`)
        .send(song2);

      const del1Res = await request(app).delete(
        `/api/rooms/${code}/queue/${add1Res.body.id}`,
      );
      expect(del1Res.status).toBe(200);

      const afterFirstDelete = await request(app).get(`/api/rooms/${code}`);
      expect(afterFirstDelete.status).toBe(200);
      expect(afterFirstDelete.body.room.currentVideoId).toBe(song2.videoId);
      expect(afterFirstDelete.body.queue).toHaveLength(1);
      expect(afterFirstDelete.body.queue[0].id).toBe(add2Res.body.id);
      expect(afterFirstDelete.body.queue[0].status).toBe("playing");

      const del2Res = await request(app).delete(
        `/api/rooms/${code}/queue/${add2Res.body.id}`,
      );
      expect(del2Res.status).toBe(200);

      const afterLastDelete = await request(app).get(`/api/rooms/${code}`);
      expect(afterLastDelete.status).toBe(200);
      expect(afterLastDelete.body.room.currentVideoId).toBeNull();
      expect(afterLastDelete.body.room.isPlaying).toBe(false);
      expect(afterLastDelete.body.queue).toEqual([]);
    });
  });

  describe("GET /api/youtube/search", () => {
    it("returns 400 when query parameter q is missing", async () => {
      const res = await request(app).get("/api/youtube/search");
      expect(res.status).toBe(400);
    });

    it("appends karaoke, formats duration, and rotates configured YouTube API keys", async () => {
      const origKey1 = process.env.GOOGLE_API_KEY;
      const origKey2 = process.env.GOOGLE_API_KEY_2;
      const origKey3 = process.env.GOOGLE_API_KEY_3;

      process.env.GOOGLE_API_KEY = "test-api-key-1";
      process.env.GOOGLE_API_KEY_2 = "test-api-key-2";
      delete process.env.GOOGLE_API_KEY_3;
      resetApiKeyIndex();

      try {
        const fetchMock = vi
          .spyOn(globalThis, "fetch")
          .mockImplementation(async (input) => {
            const url = String(input);
            if (url.includes("/youtube/v3/search")) {
              return new Response(
                JSON.stringify({
                  items: [{ id: { videoId: "yt123" } }],
                }),
                { status: 200, headers: { "Content-Type": "application/json" } },
              );
            }
            if (url.includes("/youtube/v3/videos")) {
              return new Response(
                JSON.stringify({
                  items: [
                    {
                      id: "yt123",
                      snippet: {
                        title: "Bohemian Rhapsody Karaoke",
                        thumbnails: {
                          medium: { url: "https://i.ytimg.com/vi/yt123/mqdefault.jpg" },
                        },
                        channelTitle: "Karaoke Stars",
                      },
                      contentDetails: {
                        duration: "PT3M5S",
                      },
                    },
                  ],
                }),
                { status: 200, headers: { "Content-Type": "application/json" } },
              );
            }
            throw new Error(`Unexpected fetch URL: ${url}`);
          });

        const res1 = await request(app)
          .get("/api/youtube/search")
          .query({ q: "bohemian rhapsody" });

        expect(res1.status).toBe(200);
        expect(res1.body).toEqual([
          {
            videoId: "yt123",
            title: "Bohemian Rhapsody Karaoke",
            thumbnail: "https://i.ytimg.com/vi/yt123/mqdefault.jpg",
            channelTitle: "Karaoke Stars",
            duration: "3:05",
          },
        ]);

        expect(fetchMock).toHaveBeenCalledTimes(2);
        const searchUrl1 = new URL(String(fetchMock.mock.calls[0][0]));
        const videosUrl1 = new URL(String(fetchMock.mock.calls[1][0]));
        expect(searchUrl1.searchParams.get("key")).toBe("test-api-key-1");
        expect(searchUrl1.searchParams.get("q")).toBe("bohemian rhapsody karaoke");
        expect(videosUrl1.searchParams.get("key")).toBe("test-api-key-1");

        const res2 = await request(app)
          .get("/api/youtube/search")
          .query({ q: "yesterday" });

        expect(res2.status).toBe(200);
        expect(fetchMock).toHaveBeenCalledTimes(4);
        const searchUrl2 = new URL(String(fetchMock.mock.calls[2][0]));
        const videosUrl2 = new URL(String(fetchMock.mock.calls[3][0]));
        expect(searchUrl2.searchParams.get("key")).toBe("test-api-key-2");
        expect(videosUrl2.searchParams.get("key")).toBe("test-api-key-2");
      } finally {
        if (origKey1 === undefined) delete process.env.GOOGLE_API_KEY;
        else process.env.GOOGLE_API_KEY = origKey1;
        if (origKey2 === undefined) delete process.env.GOOGLE_API_KEY_2;
        else process.env.GOOGLE_API_KEY_2 = origKey2;
        if (origKey3 === undefined) delete process.env.GOOGLE_API_KEY_3;
        else process.env.GOOGLE_API_KEY_3 = origKey3;
        resetApiKeyIndex();
      }
    });
  });
});
