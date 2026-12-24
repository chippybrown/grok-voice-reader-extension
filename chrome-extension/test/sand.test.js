const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const puppeteer = require("puppeteer-core");

const root = path.join(__dirname, "..");
const sandFixture = fs.readFileSync(path.join(__dirname, "sand-fixture.html"), "utf8");
const renamedFixture = fs.readFileSync(path.join(__dirname, "renamed-fixture.html"), "utf8");
const oldFixture = fs.readFileSync(path.join(__dirname, "fixture.html"), "utf8");

async function withPage(html, fn) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    for (const file of ["src/config.js", "src/text.js", "src/detect.js", "src/toolbar.js"]) {
      await page.addScriptTag({ path: path.join(root, file) });
    }
    return await fn(page);
  } finally {
    await browser.close().catch(() => {});
  }
}

test("sand layout reads assistant prose and skips You, cards, and widgets", { timeout: 30000 }, async () => {
  const result = await withPage(sandFixture, (page) => page.evaluate(() => {
    const report = globalThis.GrokVoice.inspectAssistant(document);
    const latest = globalThis.GrokVoice.latestAssistantReply(document);
    return {
      mode: report.mode,
      blocks: report.blockCount,
      speeches: report.replies.map((reply) => reply.speech),
      roles: (report.groups || []).map((group) => group.role + ":" + group.reason),
      latest: latest ? latest.speech : "",
      bodyClass: latest && latest.body ? latest.body.className : ""
    };
  }));
  assert.equal(result.mode, "sand");
  assert.equal(result.blocks, 4);
  assert.deepEqual(result.speeches, [
    "The leak is over the kitchen. I can send a crew tomorrow morning. They will tarp first, then replace the damaged decking.",
    "Morning works. The crew will arrive around 8."
  ]);
  assert.equal(result.latest.includes("You"), false);
  assert.equal(result.latest.includes("Morning is better"), false);
  assert.equal(result.speeches.join(" ").includes("Choose a time"), false);
  assert.equal(result.speeches.join(" ").includes("Morning"), true);
  assert.equal(result.roles.includes("user:you-label"), true);
  assert.equal(result.bodyClass.includes("sand-message-prose"), true);
});

test("old Streamdown fixture still wins on the previous Grok layout", { timeout: 30000 }, async () => {
  const result = await withPage(oldFixture, (page) => page.evaluate(() => {
    const report = globalThis.GrokVoice.inspectAssistant(document);
    return {
      mode: report.mode,
      speeches: report.replies.map((reply) => reply.speech)
    };
  }));
  assert.equal(result.mode, "streamdown");
  assert.equal(result.speeches.some((speech) => speech.includes("This old answer should stay quiet.")), true);
  assert.equal(result.speeches.join(" ").includes("What was already asked"), false);
});

test("renamed turn classes still yield assistant replies", { timeout: 30000 }, async () => {
  const result = await withPage(renamedFixture, (page) => page.evaluate(() => {
    const report = globalThis.GrokVoice.inspectAssistant(document);
    return {
      mode: report.mode,
      speeches: report.replies.map((reply) => reply.speech),
      roles: (report.groups || []).map((group) => group.role)
    };
  }));
  assert.equal(["aria", "structure", "blocks"].includes(result.mode), true, result.mode);
  assert.deepEqual(result.speeches, [
    "Inspection is booked for Thursday after lunch.",
    "I will send the confirmation to your email."
  ]);
  assert.equal(result.roles.includes("user"), true);
});

test("the extension arms on the sand layout, shows the toolbar, and speaks a new reply", { timeout: 60000 }, async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
    headless: true,
    pipe: true,
    enableExtensions: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  try {
    await browser.installExtension(root);
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      if (request.url().startsWith("https://grok.com/")) {
        request.respond({
          status: 200,
          contentType: "text/html; charset=utf-8",
          body: sandFixture
        }).catch(() => {});
        return;
      }
      request.continue().catch(() => {});
    });
    await page.goto("https://grok.com/bot/sand-fixture", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("html[data-grok-voice-armed='1']", { timeout: 10000 });
    await page.waitForFunction(() => document.documentElement.getAttribute("data-grok-voice-detected") === "2", { timeout: 10000 });
    const snippet = await page.$eval("html", (el) => el.getAttribute("data-grok-voice-snippet") || "");
    assert.equal(snippet.includes("Morning works"), true);
    assert.equal(snippet.includes("Can you outline"), false);
    await page.waitForSelector("[data-grok-voice-controls=bar]", { timeout: 10000 });
  } finally {
    await browser.close().catch(() => {});
  }
});

test("the toolbar still appears on a supported page with no replies", { timeout: 60000 }, async () => {
  const empty = `<!DOCTYPE html><html><body>
    <h1>Moya</h1>
    <p>Chat is still loading.</p>
    <form><textarea placeholder="Message"></textarea></form>
  </body></html>`;
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
    headless: true,
    pipe: true,
    enableExtensions: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  try {
    await browser.installExtension(root);
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      if (request.url().startsWith("https://grok.com/")) {
        request.respond({
          status: 200,
          contentType: "text/html; charset=utf-8",
          body: empty
        }).catch(() => {});
        return;
      }
      request.continue().catch(() => {});
    });
    await page.goto("https://grok.com/bot/empty-fixture", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("html[data-grok-voice-armed='1']", { timeout: 10000 });
    await page.waitForSelector("[data-grok-voice-controls=bar]", { timeout: 10000 });
    const detected = await page.$eval("html", (el) => el.getAttribute("data-grok-voice-detected"));
    assert.equal(detected, "0");
  } finally {
    await browser.close().catch(() => {});
  }
});
