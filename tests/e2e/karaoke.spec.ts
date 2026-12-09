import { test, expect, type Page } from "@playwright/test";

const MOCK_SEARCH_RESULTS = [
  {
    videoId: "vid-alpha-01",
    title: "Song One Karaoke Test",
    thumbnail: "https://example.com/1.jpg",
    channelTitle: "Kara Channel",
    duration: "3:30",
  },
  {
    videoId: "vid-beta-02",
    title: "Song Two Karaoke Test",
    thumbnail: "https://example.com/2.jpg",
    channelTitle: "Kara Channel",
    duration: "4:10",
  },
];

const EMPTY_THUMBNAIL_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90"></svg>';

/**
 * Intercepts external media, font, and placeholder thumbnail requests so E2E tests
 * run reliably in offline/headless environments without external network latency.
 */
async function stubExternalRequests(page: Page, blockTvMedia = false): Promise<void> {
  await page.route("https://example.com/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "image/svg+xml",
      body: EMPTY_THUMBNAIL_SVG,
    }),
  );
  await page.route("https://fonts.googleapis.com/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/css",
      body: "",
    }),
  );
  await page.route("https://fonts.gstatic.com/**", (route) => route.abort());

  if (blockTvMedia) {
    await page.route("https://www.youtube.com/**", (route) => route.abort());
    await page.route("https://assets.mixkit.co/**", (route) => route.abort());
  }
}

test("TV and Mobile synchronize karaoke room, queue, skip, and remove in real time", async ({
  browser,
  baseURL,
}) => {
  const tvContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 720 },
    ignoreHTTPSErrors: true,
  });
  const mobileContext = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    ignoreHTTPSErrors: true,
  });

  const tvErrors: string[] = [];
  const mobileErrors: string[] = [];

  try {
    const tvPage = await tvContext.newPage();
    const mobilePage = await mobileContext.newPage();

    tvPage.on("pageerror", (error) => tvErrors.push(error.message));
    mobilePage.on("pageerror", (error) => mobileErrors.push(error.message));

    await stubExternalRequests(tvPage, true);
    await stubExternalRequests(mobilePage, false);

    await mobilePage.route("**/api/youtube/search*", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_SEARCH_RESULTS),
      }),
    );

    // 1. TV creates a room and displays QR code and room code
    const tvResponse = await tvPage.goto("/tv");
    expect(tvResponse?.headers()["cache-control"]).toContain("no-store");
    expect(await tvPage.title()).toBe("Drak Karaoke");
    await tvPage.getByTestId("button-create-room").click();

    const roomCodeDisplay = tvPage.getByTestId("display-room-code");
    await expect(roomCodeDisplay).toBeVisible();
    await expect(tvPage.getByTestId("qr-code-container")).toBeVisible();

    const tvColorScheme = await tvPage.evaluate(() => ({
      meta: document.querySelector('meta[name="color-scheme"]')?.getAttribute("content"),
      hasDarkClass: document.documentElement.classList.contains("dark"),
    }));
    expect(tvColorScheme).toEqual({ meta: "dark light", hasDarkClass: true });

    const qrCheck = await tvPage.evaluate(() => {
      return ["qr-code-header", "qr-code-container"].map((testId) => {
        const canvas = document.querySelector(
          `[data-testid="${testId}"] canvas`,
        ) as HTMLCanvasElement | null;
        if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
          return { testId, ok: false, hasBlack: false, hasWhite: false };
        }
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          return { testId, ok: false, hasBlack: false, hasWhite: false };
        }
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let hasBlack = false;
        let hasWhite = false;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (r === 0 && g === 0 && b === 0 && a === 255) hasBlack = true;
          if (r === 255 && g === 255 && b === 255 && a === 255) hasWhite = true;
          if (hasBlack && hasWhite) break;
        }
        return { testId, ok: true, hasBlack, hasWhite };
      });
    });
    expect(qrCheck).toEqual([
      { testId: "qr-code-header", ok: true, hasBlack: true, hasWhite: true },
      { testId: "qr-code-container", ok: true, hasBlack: true, hasWhite: true },
    ]);

    const roomCodeText = (await roomCodeDisplay.textContent()) ?? "";
    const roomCodeMatch = roomCodeText.match(/[A-Z2-9]{6}/);
    expect(roomCodeMatch).not.toBeNull();
    const roomCode = roomCodeMatch![0];

    // Wait for TV WebSocket registration before mobile joins
    await expect(tvPage.getByTestId("display-connected-devices")).toContainText("TV");

    // 2. Mobile navigates with room query param, verifies prefill, and joins
    await mobilePage.goto(`/mobile?room=${roomCode}`);
    await expect(mobilePage.getByTestId("input-room-code")).toHaveValue(roomCode);
    await mobilePage.getByTestId("button-join-room").click();
    await expect(mobilePage.getByTestId("text-room-code")).toHaveText(roomCode);

    const mobileHasDark = await mobilePage.evaluate(() =>
      document.documentElement.classList.contains("dark"),
    );
    expect(mobileHasDark).toBe(false);

    // 3. TV reflects connected Guest device
    await expect(tvPage.getByTestId("display-connected-devices")).toContainText("Guest");

    // 4. Mobile searches and adds Song 1 and Song 2
    await mobilePage.getByTestId("input-search").fill("bolero");
    await mobilePage.getByTestId("button-search").click();

    const addSongOne = mobilePage.getByTestId("button-add-vid-alpha-01");
    const addSongTwo = mobilePage.getByTestId("button-add-vid-beta-02");
    await expect(addSongOne).toBeVisible();
    await expect(addSongTwo).toBeVisible();

    await addSongOne.click();
    await expect(tvPage.getByTestId("text-current-song")).toBeVisible();
    await expect(tvPage.getByTestId("text-current-song")).toHaveText("Song One Karaoke Test");

    await addSongTwo.click();
    const tvQueueItems = tvPage.locator('[data-testid^="card-queue-item-"]');
    await expect(tvQueueItems).toHaveCount(2);
    await expect(tvQueueItems.nth(1)).toContainText("Song Two Karaoke Test");

    // 5. TV skips current song and advances to Song 2
    await tvPage.getByTestId("button-skip").click();
    await expect(tvPage.getByTestId("text-current-song")).toHaveText("Song Two Karaoke Test");
    await expect(tvQueueItems).toHaveCount(1);

    // 6. Mobile removes remaining song from queue and TV returns to empty state
    await mobilePage.getByTestId("tab-queue").click();
    const removeButtons = mobilePage.locator('[data-testid^="button-remove-"]');
    await expect(removeButtons).toHaveCount(1);
    await removeButtons.first().click();

    await expect(tvPage.getByTestId("display-empty-state")).toBeVisible();
    await expect(tvQueueItems).toHaveCount(0);
  } finally {
    await tvContext.close();
    await mobileContext.close();
  }

  expect(tvErrors).toEqual([]);
  expect(mobileErrors).toEqual([]);
});

test("TV auto-reconnects after WebSocket drop and starts YT.Player when Mobile adds a song", async ({
  browser,
  baseURL,
}) => {
  const tvContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 720 },
    ignoreHTTPSErrors: true,
  });
  const mobileContext = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    ignoreHTTPSErrors: true,
  });

  const tvErrors: string[] = [];
  const mobileErrors: string[] = [];

  try {
    const tvPage = await tvContext.newPage();
    const mobilePage = await mobileContext.newPage();

    tvPage.on("pageerror", (error) => tvErrors.push(error.message));
    mobilePage.on("pageerror", (error) => mobileErrors.push(error.message));

    await tvPage.addInitScript(() => {
      const w = window as any;
      w.__tvSockets = [];
      const OrigWS = window.WebSocket;
      w.WebSocket = function (...args: any[]) {
        const ws = new (OrigWS as any)(...args);
        w.__tvSockets.push(ws);
        return ws;
      };
      w.WebSocket.prototype = OrigWS.prototype;
      w.WebSocket.CONNECTING = OrigWS.CONNECTING;
      w.WebSocket.OPEN = OrigWS.OPEN;
      w.WebSocket.CLOSING = OrigWS.CLOSING;
      w.WebSocket.CLOSED = OrigWS.CLOSED;

      w.__ytLog = {
        createdVideoIds: [] as string[],
        loadedVideoIds: [] as string[],
        playCalls: 0,
        pauseCalls: 0,
      };
      w.YT = {
        PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2 },
        Player: class MockYTPlayer {
          constructor(_el: string, opts: any) {
            w.__ytLog.createdVideoIds.push(opts.videoId);
            setTimeout(() => {
              opts?.events?.onReady?.({ target: this });
            }, 50);
          }
          loadVideoById(id: string) {
            w.__ytLog.loadedVideoIds.push(id);
          }
          playVideo() {
            w.__ytLog.playCalls += 1;
          }
          pauseVideo() {
            w.__ytLog.pauseCalls += 1;
          }
          destroy() {}
        },
      };
    });

    await stubExternalRequests(tvPage, true);
    await stubExternalRequests(mobilePage, false);

    await mobilePage.route("**/api/youtube/search*", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_SEARCH_RESULTS),
      }),
    );

    await tvPage.goto("/tv");
    await tvPage.getByTestId("button-create-room").click();
    const roomCodeDisplay = tvPage.getByTestId("display-room-code");
    await expect(roomCodeDisplay).toBeVisible();
    const roomCode = ((await roomCodeDisplay.textContent()) ?? "").match(/[A-Z2-9]{6}/)![0];
    await expect(tvPage.getByTestId("display-connected-devices")).toContainText("TV");

    await mobilePage.goto(`/mobile?room=${roomCode}`);
    await mobilePage.getByTestId("button-join-room").click();
    await expect(mobilePage.getByTestId("text-room-code")).toHaveText(roomCode);

    const mobileHasDark = await mobilePage.evaluate(() =>
      document.documentElement.classList.contains("dark"),
    );
    expect(mobileHasDark).toBe(false);

    // Drop TV's WebSocket as Cloudflare does after 100s idle, then add a song on Mobile while disconnected
    await tvPage.evaluate(() => {
      const w = window as any;
      w.__tvSockets[0]?.close();
    });

    await mobilePage.getByTestId("input-search").fill("bolero");
    await mobilePage.getByTestId("button-search").click();
    await mobilePage.getByTestId("button-add-vid-alpha-01").click();

    // TV should auto-reconnect within ~2s, display Song One, and call YT.Player.playVideo()
    await expect(tvPage.getByTestId("text-current-song")).toHaveText("Song One Karaoke Test", {
      timeout: 10000,
    });
    await expect
      .poll(async () => {
        return await tvPage.evaluate(() => (window as any).__ytLog);
      })
      .toMatchObject({
        createdVideoIds: ["vid-alpha-01"],
      });
    await expect
      .poll(async () => {
        return await tvPage.evaluate(() => (window as any).__ytLog.playCalls);
      })
      .toBeGreaterThanOrEqual(1);
    const socketCount = await tvPage.evaluate(() => (window as any).__tvSockets.length);
    expect(socketCount).toBeGreaterThanOrEqual(2);
  } finally {
    await tvContext.close();
    await mobileContext.close();
  }

  expect(tvErrors).toEqual([]);
  expect(mobileErrors).toEqual([]);
});
