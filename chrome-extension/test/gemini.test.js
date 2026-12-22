const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const puppeteer = require("puppeteer-core");

const root = path.join(__dirname, "..");

function loadBots() {
  const context = { console, URL };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root, "src/bots.js"), "utf8"), context, { filename: "src/bots.js" });
  return context.GrokVoice;
}

function userTurn(text) {
  return `<user-query>
    <user-query-content>
      <div class="query-text" dir="ltr">
        <h5 class="cdk-visually-hidden screen-reader-user-query-label">You said ${text}</h5>
        <p dir="auto" class="query-text-line">${text}</p>
      </div>
    </user-query-content>
  </user-query>`;
}

function modelTurn(id, inner, busy) {
  const state = busy ? "true" : "false";
  return `<model-response>
    <div class="response-content">
      <div class="model-response-label-announcer">
        <h6 class="cdk-visually-hidden screen-reader-model-response-label"> Gemini said </h6>
      </div>
      <message-content id="message-content-id-r_${id}">
        <div class="markdown markdown-main-panel" id="model-response-message-contentr_${id}" aria-busy="${state}" dir="ltr">
          ${inner}
        </div>
      </message-content>
      <button type="button">Copy</button>
    </div>
  </model-response>`;
}

const finished = `<h2 dir="ltr">Why Leaves Are Green</h2>
  <ul dir="ltr">
    <li><p dir="ltr"><b>Chlorophyll absorbs light:</b> Leaves contain chlorophyll.</p></li>
    <li><p dir="ltr"><b>Green light reflects:</b> Green wavelengths bounce off the leaf.</p></li>
  </ul>
  <p dir="ltr">Plants rely on sunlight to make sugars.</p>`;

const pageHtml = `<!DOCTYPE html>
<html>
<head>
  <title>Why Leaves Are Green - Google Gemini</title>
  <style>
    body { font-family: sans-serif; }
    chat-window { display: block; }
    .conversation-container { margin: 16px 0; }
    user-query { display: flex; justify-content: flex-end; }
    .query-text { background: #e8f0fe; padding: 8px 12px; border-radius: 16px; max-width: 70%; }
    model-response { display: block; }
    .markdown { max-width: 720px; }
  </style>
</head>
<body>
  <chat-window>
    <div class="conversation-container" id="turn-1">
      ${userTurn("Why are leaves green?")}
      ${modelTurn("turn1", finished, false)}
    </div>
    <div class="conversation-container" id="turn-2">
      ${userTurn("Now explain why the ocean is salty.")}
      ${modelTurn("turn2", `<p dir="ltr">Rainwater dissolves minerals from rocks.</p><p dir="ltr"><span>Those minerals stay in the sea.</span><span class="pending"> More words are still arriving.</span></p>`, true)}
    </div>
  </chat-window>
  <rich-textarea>
    <div contenteditable="true" role="textbox">Ask Gemini</div>
  </rich-textarea>
</body>
</html>`;

async function withPage(html, fn) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    for (const file of ["src/config.js", "src/text.js", "src/detect.js", "src/reader.js", "src/toolbar.js"]) {
      await page.addScriptTag({ path: path.join(root, file) });
    }
    return await fn(page);
  } finally {
    await browser.close().catch(() => {});
  }
}

test("Gemini identity is one bot named Gemini", () => {
  const GV = loadBots();
  const bot = GV.botFromLocation("https://gemini.google.com/app/3fb4d2eed50e590a", "Why Leaves Are Green - Google Gemini");
  assert.equal(bot.id, "gemini");
  assert.equal(bot.name, "Gemini");
  const grok = GV.botFromLocation("https://grok.com/bot/abc-123", "Moya");
  assert.equal(grok.id, "abc-123");
  assert.equal(grok.name, "Moya");
});

test("Gemini detection reads finished assistant replies and skips the prompt", { timeout: 30000 }, async () => {
  const result = await withPage(pageHtml, (page) => page.evaluate(() => {
    const report = globalThis.GrokVoice.inspectAssistant(document);
    const latest = globalThis.GrokVoice.latestAssistantReply(document);
    const body = latest && latest.body;
    const paras = body ? globalThis.GrokVoice.replyParagraphs(body).map((el) => globalThis.GrokVoice.visibleSpeech(el)) : [];
    return {
      mode: report.mode,
      blocks: report.blockCount,
      speeches: report.replies.map((reply) => reply.speech),
      roles: (report.groups || []).map((group) => group.role + ":" + group.reason),
      latest: latest ? latest.speech : "",
      paras
    };
  }));
  assert.equal(result.mode, "gemini");
  assert.equal(result.blocks, 2);
  assert.equal(result.speeches.length, 1);
  assert.equal(result.latest.includes("Why Leaves Are Green"), true);
  assert.equal(result.latest.includes("Chlorophyll absorbs light"), true);
  assert.equal(result.latest.includes("Plants rely on sunlight"), true);
  assert.equal(result.latest.includes("Why are leaves green?"), false);
  assert.equal(result.latest.includes("You said"), false);
  assert.equal(result.latest.includes("Gemini said"), false);
  assert.equal(result.latest.includes("Copy"), false);
  assert.equal(result.latest.includes("ocean is salty"), false);
  assert.equal(result.latest.includes("Rainwater dissolves"), false);
  assert.equal(result.roles.includes("user:gemini-user-query"), true);
  assert.equal(result.roles.includes("assistant:gemini-model-response"), true);
  assert.ok(result.paras.length >= 3);
});

test("a streaming Gemini reply is spoken only after it finishes", { timeout: 30000 }, async () => {
  const result = await withPage(pageHtml, (page) => page.evaluate(() => {
    const GV = globalThis.GrokVoice;
    const spoken = [];
    const keys = new WeakMap();
    let seq = 1;
    function keyFor(el) {
      const attr = (el && (el.getAttribute("data-message-id") || el.id)) || "";
      if (attr) return "id:" + attr;
      let key = keys.get(el);
      if (!key) {
        key = "el:" + (seq++);
        keys.set(el, key);
      }
      return key;
    }
    function records() {
      return GV.detectAssistantReplies(document).map((reply) => ({
        key: keyFor(reply.element),
        raw: reply.raw,
        speech: reply.speech
      }));
    }
    const session = GV.createSession({
      settleMs: 40,
      onSpeak: (text) => spoken.push(text)
    });
    session.arm(records());
    const before = GV.detectAssistantReplies(document).map((reply) => reply.speech);
    const markdown = document.getElementById("model-response-message-contentr_turn2");
    markdown.setAttribute("aria-busy", "false");
    markdown.innerHTML = "<p dir=\"ltr\">Rainwater dissolves minerals from rocks.</p><p dir=\"ltr\">Those minerals stay in the sea.</p>";
    const after = GV.latestAssistantReply(document);
    session.watch(records());
    return new Promise((resolve) => {
      setTimeout(() => resolve({
        before,
        after: after ? after.speech : "",
        spoken
      }), 120);
    });
  }));
  assert.deepEqual(result.before, [
    "Why Leaves Are Green. Chlorophyll absorbs light: Leaves contain chlorophyll. Green light reflects: Green wavelengths bounce off the leaf. Plants rely on sunlight to make sugars."
  ]);
  assert.equal(result.after.includes("Rainwater dissolves minerals from rocks."), true);
  assert.equal(result.after.includes("Those minerals stay in the sea."), true);
  assert.equal(result.after.includes("More words are still arriving"), false);
  assert.equal(result.spoken.length, 1);
  assert.equal(result.spoken[0].includes("Rainwater dissolves minerals from rocks."), true);
  assert.equal(result.spoken[0].includes("Why are leaves green?"), false);
});

test("the extension arms on gemini.google.com and outlines a finished reply", { timeout: 60000 }, async () => {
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
      if (request.url().startsWith("https://gemini.google.com/")) {
        request.respond({
          status: 200,
          contentType: "text/html; charset=utf-8",
          body: pageHtml
        }).catch(() => {});
        return;
      }
      request.continue().catch(() => {});
    });
    await page.goto("https://gemini.google.com/app/fixture", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("html[data-grok-voice-armed='1']", { timeout: 10000 });
    await page.waitForFunction(() => document.documentElement.getAttribute("data-grok-voice-detected") === "1", { timeout: 10000 });
    const snippet = await page.$eval("html", (el) => el.getAttribute("data-grok-voice-snippet") || "");
    assert.equal(snippet.includes("Why Leaves Are Green"), true);
    assert.equal(snippet.includes("Why are leaves green?"), false);
    await page.waitForSelector("[data-grok-voice-controls=bar]", { timeout: 10000 });
  } finally {
    await browser.close().catch(() => {});
  }
});

test("Grok streamdown detection still wins on a Grok-like page", { timeout: 30000 }, async () => {
  const html = `<!DOCTYPE html><body>
    <div style="display:flex;justify-content:flex-end"><div style="background:#6d28d9;color:#fff;padding:8px"><p dir="auto" class="streamdown-first-block:mt-0">User purple text.</p></div></div>
    <div style="display:flex;justify-content:flex-start"><div style="background:#2b2e36;color:#fff;padding:8px"><p dir="auto" class="streamdown-first-block:mt-0">Assistant Grok reply.</p></div></div>
  </body>`;
  const result = await withPage(html, (page) => page.evaluate(() => {
    const report = globalThis.GrokVoice.inspectAssistant(document);
    return { mode: report.mode, speeches: report.replies.map((reply) => reply.speech) };
  }));
  assert.equal(result.mode, "streamdown");
  assert.deepEqual(result.speeches, ["Assistant Grok reply."]);
});
