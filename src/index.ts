import { Elysia, t } from "elysia";
import { chromium } from "playwright-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import cors from "@elysiajs/cors";
import { staticPlugin } from "@elysiajs/static";
import { rateLimit } from "elysia-rate-limit";
import path from "path";
import z from "zod";

chromium.use(StealthPlugin());
console.log("first");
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
  },
);
console.log("first2");
const page = await browser.newPage();
let currentPage = page;
let currentPageIndex = 0;

page.setViewportSize({ width: 1280, height: 720 });

await page.goto("https://chatgpt.com/");
const app = new Elysia()
  .use(cors({ origin: true, allowedHeaders: true, credentials: true }))
  .get("/ss", () => Bun.file("screenshot.png"))
  .get("/pages", () => {
    const pages = browser.pages();
    return pages.map((page, index) => {
      return {
        index,
        url: page.url(),
      };
    });
  })
  .post(
    "/switch-page",
    async ({ body }) => {
      const { index } = body as { index: number };
      const pages = browser.pages();
      if (index >= 0 && index < pages.length) {
        currentPage = pages[index];
        currentPageIndex = index;
      }
      return {};
    },
    {
      body: t.Object({
        index: t.Number(),
      }),
    },
  )
  .post("/go-back", async () => {
    try {
      await currentPage.goBack();
      return { success: true };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  })
  .post(
    "/open-page",
    async ({ body }) => {
      const { url } = body as { url: string };
      try {
        const newPage = await browser.newPage();
        newPage.setViewportSize({ width: 1280, height: 720 });
        await newPage.goto(url);
        const pages = browser.pages();
        currentPage = newPage;
        currentPageIndex = pages.length - 1;
        return { success: true, index: currentPageIndex, url: newPage.url() };
      } catch (error) {
        return { success: false, error: String(error) };
      }
    },
    {
      body: t.Object({
        url: t.String(),
      }),
    },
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
    },
  )
  .post(
    "/mousemove",
    async ({ body }) => {
      const { x, y } = body as { x: number; y: number };
      await currentPage.mouse.move(x, y);
      return {};
    },
    {
      body: t.Object({
        x: t.Number(),
        y: t.Number(),
      }),
    },
  )
  .post(
    "/scroll",
    async ({ body }) => {
      const { deltaX, deltaY } = body as { deltaX: number; deltaY: number };
      await currentPage.mouse.wheel(deltaX, deltaY);
      return {};
    },
    {
      body: t.Object({
        deltaX: t.Number(),
        deltaY: t.Number(),
      }),
    },
  )
  .post(
    "/keydown",
    async ({ body }) => {
      const { key, code } = body as { key: string; code: string };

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

      return {};
    },
    {
      body: t.Object({
        key: t.String(),
        code: t.String(),
      }),
    },
  )
  .use(
    rateLimit({
      duration: 60000, // 1 minute
      max: 20, // 20 requests per minute
    }),
  )
  .post(
    "/openai",
    async ({ body, set }) => {
      const page = await browser.newPage();
      try {
        console.log("Opening new page");
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.goto(
          "https://chatgpt.com/c/6a427fbd-a228-83e8-8e39-5dc52b54f8c2",
        );
        console.log("Page opened");

        await page
          .getByRole("textbox", { name: "Chat with ChatGPT" })
          .getByRole("paragraph")
          .waitFor({ state: "visible" });
        console.log("Area found");

        await page
          .getByRole("textbox", { name: "Chat with ChatGPT" })
          .getByRole("paragraph")
          .click();
        console.log("Area clicked");

        await page
          .getByRole("textbox", { name: "Chat with ChatGPT" })
          .pressSequentially((body as { text: string }).text);
        await page.getByTestId("send-button").click();
        console.log("Clicked");
        const response = await page.waitForResponse((response) =>
          response.url().endsWith("/conversation"),
        );
        console.log("Response received");
        const res = await response.text();
        const data: string = JSON.parse(JSON.stringify(res));
        let str = "";
        const lines = data.split("\n");

        try {
          for (let i = 0; i < lines.length; i++) {
            let line = lines[i].trim();

            if (!line.startsWith("data: {")) continue;

            line = line.replace("data:", "").trim();

            const parsedLine = JSON.parse(line);
            if (typeof parsedLine.v === "string") str += parsedLine.v;
            if (Array.isArray(parsedLine.v)) {
              for (const v of parsedLine.v) {
                if (v.p.startsWith("/message/content")) str += v.v;
                else continue;
              }
            }
          }
        } catch (error) {
          console.log(error);
        }

        await page.close();
        return { text: str };
      } catch (error) {
        await page.close();
        console.log(error);
        set.status = 500;
        return { text: "" };
      }
    },
    {
      body: z.object({
        text: z.string(),
      }),
    },
  )
  .listen(4001);

console.log(`🦊 Elysia is running on http://localhost:${app.server?.port}`);

setInterval(async () => {
  try {
    await currentPage.screenshot({ path: "screenshot.png" });
  } catch (error) {
    // console.error("Screenshot error:", error);
  }
}, 300);
