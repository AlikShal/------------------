const { test, expect } = require("@playwright/test");

test.use({
  permissions: ["microphone"],
  launchOptions: {
    headless: true,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--autoplay-policy=no-user-gesture-required"
    ]
  }
});

test("connects to the realtime voice session", async ({ page }) => {
  const seededState = {
    activeChatId: "chat_seeded",
    chats: [
      {
        id: "chat_seeded",
        title: "Saved memory test",
        createdAt: Date.now() - 5000,
        updatedAt: Date.now() - 1000,
        messages: [
          {
            id: "u1",
            role: "user",
            text: "Remember that my favorite color is green.",
            createdAt: Date.now() - 4000,
            sourceItemId: null
          },
          {
            id: "a1",
            role: "assistant",
            text: "Got it, your favorite color is green.",
            createdAt: Date.now() - 3000,
            sourceItemId: null
          }
        ]
      }
    ]
  };

  await page.addInitScript((state) => {
    localStorage.setItem("realtime-voice-assistant-chats-v1", JSON.stringify(state));
  }, seededState);

  page.on("console", (message) => {
    console.log(`[browser:${message.type()}] ${message.text()}`);
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#chatTitle")).toHaveText("Saved memory test");
  await expect(page.locator(".history-item")).toHaveCount(2);

  await page.getByRole("button", { name: "Start Talking" }).click();

  await expect(page.locator("#statusText")).toHaveText(/Connected|Listening/, {
    timeout: 45000
  });

  await expect(page.locator("#message")).toContainText(/Connected|Listening|Assistant|Processing/, {
    timeout: 45000
  });

  await expect(page.locator("#message")).not.toContainText("Invalid value");

  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.locator("#statusText")).toHaveText("Disconnected");

  await page.getByRole("button", { name: "New Chat" }).click();
  await expect(page.locator(".chat-button")).toHaveCount(2);
});
