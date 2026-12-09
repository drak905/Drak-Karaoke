import { describe, expect, it } from "vitest";
import { parseDuration, generateRoomCode, addToQueueSchema } from "../../server/utils";
import { wsMessageSchema } from "@shared/schema";

describe("parseDuration", () => {
  it("formats minutes and seconds", () => {
    expect(parseDuration("PT3M45S")).toBe("3:45");
  });

  it("formats hours, minutes, and seconds with zero padding", () => {
    expect(parseDuration("PT1H2M5S")).toBe("1:02:05");
  });

  it("formats seconds only", () => {
    expect(parseDuration("PT45S")).toBe("0:45");
  });

  it("formats minutes with zero seconds", () => {
    expect(parseDuration("PT2M0S")).toBe("2:00");
  });

  it("returns 0:00 for empty or invalid duration strings", () => {
    expect(parseDuration("")).toBe("0:00");
    expect(parseDuration("invalid")).toBe("0:00");
  });
});

describe("generateRoomCode", () => {
  it("generates 50 valid 6-character codes without ambiguous characters 0, 1, I, O", () => {
    const allowedPattern = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;

    for (let i = 0; i < 50; i++) {
      const code = generateRoomCode();
      expect(code).toHaveLength(6);
      expect(code).toMatch(allowedPattern);
      expect(code).not.toMatch(/[01IO]/);
    }
  });
});

describe("addToQueueSchema", () => {
  it("accepts a valid item with required fields only", () => {
    const result = addToQueueSchema.safeParse({
      videoId: "dQw4w9WgXcQ",
      title: "Never Gonna Give You Up (Karaoke)",
      thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
    });

    expect(result.success).toBe(true);
  });

  it("accepts a valid item with optional channelTitle and duration", () => {
    const result = addToQueueSchema.safeParse({
      videoId: "dQw4w9WgXcQ",
      title: "Never Gonna Give You Up (Karaoke)",
      thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
      channelTitle: "Karaoke Channel",
      duration: "3:33",
    });

    expect(result.success).toBe(true);
  });

  it("rejects missing or empty required fields", () => {
    expect(addToQueueSchema.safeParse({}).success).toBe(false);
    expect(
      addToQueueSchema.safeParse({
        videoId: "",
        title: "Song Title",
        thumbnail: "https://example.com/thumb.jpg",
      }).success,
    ).toBe(false);
    expect(
      addToQueueSchema.safeParse({
        videoId: "abc123",
        title: "",
        thumbnail: "https://example.com/thumb.jpg",
      }).success,
    ).toBe(false);
    expect(
      addToQueueSchema.safeParse({
        videoId: "abc123",
        title: "Song Title",
        thumbnail: "",
      }).success,
    ).toBe(false);
    expect(
      addToQueueSchema.safeParse({
        videoId: "abc123",
        title: "Song Title",
      }).success,
    ).toBe(false);
  });
});

describe("wsMessageSchema", () => {
  it("validates join_room, skip_song, play, and pause messages", () => {
    expect(
      wsMessageSchema.safeParse({
        type: "join_room",
        roomCode: "ABC234",
        deviceName: "Living Room TV",
        deviceType: "tv",
      }).success,
    ).toBe(true);
    expect(
      wsMessageSchema.safeParse({
        type: "join_room",
        roomCode: "ABC234",
      }).success,
    ).toBe(true);
    expect(wsMessageSchema.safeParse({ type: "skip_song" }).success).toBe(true);
    expect(wsMessageSchema.safeParse({ type: "play" }).success).toBe(true);
    expect(wsMessageSchema.safeParse({ type: "pause" }).success).toBe(true);
    expect(wsMessageSchema.safeParse({ type: "ping" }).success).toBe(true);
    expect(wsMessageSchema.safeParse({ type: "pong" }).success).toBe(true);
  });

  it("rejects unknown message types", () => {
    expect(wsMessageSchema.safeParse({ type: "unknown_event" }).success).toBe(false);
    expect(wsMessageSchema.safeParse({ type: "seek", seconds: 10 }).success).toBe(false);
  });
});
