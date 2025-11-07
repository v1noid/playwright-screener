import { Elysia, t } from "elysia";
import { chromium } from "playwright-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import cors from "@elysiajs/cors";
import { staticPlugin } from "@elysiajs/static";
import { WebSocketServer } from "ws";
import path from "path";
import z from "zod";

chromium.use(StealthPlugin());
const browser = await chromium.launchPersistentContext(
  path.join(process.cwd(), "browser-data"),
  {
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36",
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-blink-features=AutomationControlled",
    ],
    ignoreDefaultArgs: ["--enable-automation"],
  }
);

const page = await browser.newPage();
let currentPage = page;

page.setViewportSize({ width: 1280, height: 720 });

await page.goto("https://chatgpt.com");
const app = new Elysia()
  .use(cors({ origin: true }))
  .get("/ss", () => Bun.file("screenshot.png"))
  .get("/pages", () => {
    return browser.pages().map((page) => {
      return {
        url: page.url(),
      };
    });
  })
  .post(
    "/switch-page",
    async ({ body }) => {
      const { url } = body as { url: string };
      const pages = browser.pages();
      currentPage = pages.find((page) => page.url() === url);
      return {};
    },
    {
      body: t.Object({
        url: t.String(),
      }),
    }
  )
  .post(
    "/mouse",
    async ({ body }) => {
      const { x, y } = body as { x: number; y: number };

      await currentPage.mouse.click(x, y);

      return {};
    },
    {
      body: t.Object({
        x: t.Number(),
        y: t.Number(),
      }),
    }
  )
  .post(
    "/openai",
    async ({ body }) => {
      await page.waitForTimeout(30);
      const area = await page.$("#prompt-textarea > p");

      await area?.type((body as { text: string }).text);
      await page.locator("#composer-submit-button").click();
      const response = await page.waitForResponse((response) =>
        response.url().endsWith("/conversation")
      );
      const res = await response.text();
      const data: string = JSON.parse(JSON.stringify(res));
      let str = "";
      data
        .split("\n")
        .filter((line) => line.trim() !== "")
        .forEach((line) => {
          if (!line.startsWith("data:")) return;
          if (!line.includes("data: {")) return;
          if (!line.includes(`"p": "/message/content`)) return;
          line = line.replace("data: ", "");
          let parsedLine = JSON.parse(line);
          str += parsedLine.v[2].v;
        });

      return { text: str };
    },
    {
      body: z.object({
        text: z.string(),
      }),
    }
  )
  .use(
    staticPlugin({
      assets: path.join(process.cwd(), "dist/client/assets"),
      prefix: "/assets",
    })
  )
  .get("/", ({ set }) => {
    set.headers["Content-Type"] = "text/html";
    return Bun.file("dist/client/index.html");
  })
  .listen(4001);

console.log(`🦊 Elysia is running on ${app.server?.url}`);

const wss = new WebSocketServer({ port: 4002 });

wss.on("connection", (ws) => {
  console.log("Client connected to WebSocket");

  ws.on("message", async (data) => {
    try {
      const message = JSON.parse(data.toString());

      if (message.type === "mousemove") {
        const { x, y } = message;
        await currentPage.mouse.move(x, y);
        return;
      }

      if (message.type === "keydown") {
        const { key, code } = message;

        // Handle special keys
        if (key === "Enter") {
          await currentPage.keyboard.press("Enter");
        } else if (key === "Backspace") {
          await currentPage.keyboard.press("Backspace");
        } else if (key === "Tab") {
          await currentPage.keyboard.press("Tab");
        } else if (key === "Escape") {
          await currentPage.keyboard.press("Escape");
        } else if (key === "ArrowUp") {
          await currentPage.keyboard.press("ArrowUp");
        } else if (key === "ArrowDown") {
          await currentPage.keyboard.press("ArrowDown");
        } else if (key === "ArrowLeft") {
          await currentPage.keyboard.press("ArrowLeft");
        } else if (key === "ArrowRight") {
          await currentPage.keyboard.press("ArrowRight");
        } else if (key === "Delete") {
          await currentPage.keyboard.press("Delete");
        } else if (key.length === 1) {
          // For regular characters, use page.type
          await currentPage.type("body", key);
        }
      }
    } catch (error) {
      console.error("Error processing WebSocket message:", error);
    }
  });

  ws.on("close", () => {
    console.log("Client disconnected from WebSocket");
  });
});

console.log("WebSocket server running on ws://localhost:4002");

setInterval(() => {
  try {
    currentPage.screenshot({ path: "screenshot.png" });

    wss.clients.forEach((client) => {
      if (client.readyState === client.OPEN) {
        client.send(
          JSON.stringify({
            type: "screenshot_updated",
            pages: browser.pages().map((page) => page.url()),
          })
        );
      }
    });
  } catch (error) {
    console.error("Screenshot error:", error);
  }
}, 200);
