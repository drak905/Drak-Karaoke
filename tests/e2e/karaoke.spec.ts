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
    await tvPage.goto("/tv");
    await tvPage.getByTestId("button-create-room").click();

    const roomCodeDisplay = tvPage.getByTestId("display-room-code");
    await expect(roomCodeDisplay).toBeVisible();
    await expect(tvPage.getByTestId("qr-code-container")).toBeVisible();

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
