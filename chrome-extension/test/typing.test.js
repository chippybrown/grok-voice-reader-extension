const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const puppeteer = require("puppeteer-core");

const root = path.join(__dirname, "..");
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const SAND_STYLE = `
  body { margin: 0; background: #111; color: #eee; font-family: system-ui, sans-serif; }
  #thread { overflow-y: auto; height: 520px; display: flex; flex-direction: column; gap: 16px; padding: 16px; }
  .sand-message { display: flex; flex-direction: column; gap: 6px; max-width: 720px; }
  .sand-who { font-size: 12px; color: #9aa4ad; }
  .sand-message-prose { line-height: 1.45; }
`;

function sandPage(inner) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${SAND_STYLE}</style></head>
<body><div id="thread">${inner}</div>
<form class="composer"><textarea placeholder="Message"></textarea></form>
</body></html>`;
}

const SAND_HISTORY = `
  <div class="sand-message from-person" role="group">
    <div class="sand-who">You</div>
    <div class="sand-message-prose"><p>Can you outline the roof repair?</p></div>
  </div>
  <div class="sand-message" role="group">
    <div class="sand-message-prose"><p>The leak is over the kitchen. I can send a crew tomorrow morning.</p></div>
  </div>
`;

const BLOCK = "break-words last:mb-0 max-md:leading-[155%] streamdown-first-block:mt-0";
const streamdownPage = `<!DOCTYPE html><html><head><style>
  #thread { overflow-y: auto; height: 480px; display: flex; flex-direction: column; gap: 16px; }
  .turn { display: flex; width: 100%; }
  .start { justify-content: flex-start; }
  .end { justify-content: flex-end; }
  .card { display: flex; flex-direction: column; max-width: 75%; }
  .pad { border-radius: 16px; padding: 10px 14px; }
  .gray { background: #2b2e36; color: #f3f3f3; }
  .purple { background: #6d28d9; color: #fff; }
</style></head><body><div id="thread">
  <div class="turn end"><div class="pad purple"><p dir="auto" class="${BLOCK}">What was already asked?</p></div></div>
  <div class="turn start"><div class="card"><div class="pad gray">
    <p dir="auto" class="${BLOCK}">The console tab lists running scripts.</p>
  </div></div></div>
  <div class="turn start" id="typing"><div class="card"><div class="pad gray">
    <p dir="auto" class="${BLOCK}">Gideon is typing...</p>
  </div></div></div>
</div></body></html>`;

const renamedPage = `<!DOCTYPE html><html><head><style>
  #thread { overflow-y: auto; height: 480px; display: flex; flex-direction: column; gap: 14px; padding: 16px; }
  .chat-turn { display: flex; flex-direction: column; gap: 4px; }
  .who { font-size: 12px; color: #666; }
</style></head><body><div id="thread">
  <div class="chat-turn" role="group"><div class="who">You</div><div class="body-copy">Please confirm the inspection window.</div></div>
  <div class="chat-turn" role="group"><div class="body-copy">Inspection is booked for Thursday after lunch.</div></div>
  <div class="chat-turn" role="group" id="typing"><div class="body-copy">Moya is thinking…</div></div>
</div></body></html>`;

async function withDetect(html, fn) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    for (const file of ["src/config.js", "src/text.js", "src/detect.js"]) {
      await page.addScriptTag({ path: path.join(root, file) });
    }
    return await fn(page);
  } finally {
    await browser.close().catch(() => {});
  }
}

const VOICE = `(() => { let cur = null; globalThis.__said = [];
  const fin = (u, err) => { if (cur !== u) return; cur = null; setTimeout(() => { if (err && u.onerror) u.onerror({ error: err }); if (u.onend) u.onend({}); }, 5); };
  const sp = function (u) { cur = u; __said.push(u.text); setTimeout(() => { if (cur !== u) return; if (u.onstart) u.onstart(); }, 10); setTimeout(() => fin(u), 40); };
  SpeechSynthesis.prototype.speak = sp; speechSynthesis.speak = sp;
  Object.defineProperty(speechSynthesis, "speaking", { get: () => Boolean(cur) });
  const cn = function () { if (cur) fin(cur, "interrupted"); }; SpeechSynthesis.prototype.cancel = cn; speechSynthesis.cancel = cn;
  speechSynthesis.pause = function () {}; speechSynthesis.resume = function () {}; return true; })()`;

async function openChat(html) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
    headless: true,
    pipe: true,
    enableExtensions: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  await browser.installExtension(root);
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    if (request.url().startsWith("https://grok.com/")) {
      request.respond({ status: 200, contentType: "text/html; charset=utf-8", body: html }).catch(() => {});
      return;
    }
    request.continue().catch(() => {});
  });
  await page.goto("https://grok.com/bot/typing-fixture", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("html[data-grok-voice-armed='1']", { timeout: 10000 });
  const client = await page.createCDPSession();
  const ctx = [];
  client.on("Runtime.executionContextCreated", (event) => ctx.push(event.context));
  await client.send("Runtime.enable");
  await delay(300);
  let world = null;
  for (const context of ctx.filter((item) => item.auxData && item.auxData.type === "isolated")) {
    const result = await client.send("Runtime.evaluate", {
      contextId: context.id,
      expression: "typeof globalThis.GrokVoice",
      returnByValue: true
    });
    if (result.result.value === "object") world = context.id;
  }
  const evalw = async (expression) => (await client.send("Runtime.evaluate", {
    contextId: world,
    expression,
    returnByValue: true
  })).result.value;
  await evalw(VOICE);
  return { browser, page, evalw };
}

async function waitForSpeech(evalw, snippet, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const said = await evalw("__said");
    if (said.some((line) => String(line).includes(snippet))) return said;
    await delay(100);
  }
  return evalw("__said");
}

test("sand layout skips typing placeholders and still reads a sentence that mentions typing", { timeout: 30000 }, async () => {
  const html = sandPage(`${SAND_HISTORY}
    <div class="sand-message" role="group" id="typing">Gideon is typing</div>
    <div class="sand-message" role="group">
      <div class="sand-message-prose"><p>The banner says Gideon is typing while the crew is scheduled.</p></div>
    </div>
  `);
  const result = await withDetect(html, (page) => page.evaluate(() => {
    const report = globalThis.GrokVoice.inspectAssistant(document);
    const typing = document.getElementById("typing");
    return {
      mode: report.mode,
      speeches: report.replies.map((reply) => reply.speech),
      placeholder: globalThis.GrokVoice.isTypingPlaceholder(typing, typing)
    };
  }));
  assert.equal(result.mode, "sand");
  assert.equal(result.placeholder, true);
  assert.equal(result.speeches.some((speech) => /is typing$/i.test(speech)), false);
  assert.equal(result.speeches.some((speech) => speech.includes("The leak is over the kitchen")), true);
  assert.equal(result.speeches.some((speech) => speech.includes("The banner says Gideon is typing while the crew is scheduled.")), true);
});

test("status role, typing class, and data-typing markup are treated as placeholders", { timeout: 30000 }, async () => {
  const html = sandPage(`${SAND_HISTORY}
    <div class="sand-message" role="status">Working on it</div>
    <div class="sand-message bot-typing">Please wait</div>
    <div class="sand-message" data-state="typing">Almost ready</div>
    <div class="sand-message"><span class="typing-dots">...</span></div>
  `);
  const result = await withDetect(html, (page) => page.evaluate(() => {
    const report = globalThis.GrokVoice.inspectAssistant(document);
    return report.replies.map((reply) => reply.speech);
  }));
  assert.deepEqual(result, ["The leak is over the kitchen. I can send a crew tomorrow morning."]);
});

test("Streamdown and renamed fallback layouts skip a typing placeholder turn", { timeout: 30000 }, async () => {
  const streamdown = await withDetect(streamdownPage, (page) => page.evaluate(() => {
    const report = globalThis.GrokVoice.inspectAssistant(document);
    return { mode: report.mode, speeches: report.replies.map((reply) => reply.speech) };
  }));
  assert.equal(streamdown.mode, "streamdown");
  assert.equal(streamdown.speeches.join(" ").includes("console tab"), true);
  assert.equal(streamdown.speeches.join(" ").includes("is typing"), false);

  const renamed = await withDetect(renamedPage, (page) => page.evaluate(() => {
    const report = globalThis.GrokVoice.inspectAssistant(document);
    return { mode: report.mode, speeches: report.replies.map((reply) => reply.speech) };
  }));
  assert.equal(["aria", "structure", "blocks"].includes(renamed.mode), true, renamed.mode);
  assert.deepEqual(renamed.speeches, ["Inspection is booked for Thursday after lunch."]);
});

test("a sand reply held with aria-busy is ignored until the attribute clears", { timeout: 30000 }, async () => {
  const html = sandPage(`${SAND_HISTORY}
    <div class="sand-message" role="group" id="busy" aria-busy="true">
      <div class="sand-message-prose"><p>The crew will arrive around 8.</p></div>
    </div>
  `);
  const result = await withDetect(html, (page) => page.evaluate(() => {
    const before = globalThis.GrokVoice.detectAssistantReplies(document).map((reply) => reply.speech);
    document.getElementById("busy").removeAttribute("aria-busy");
    const after = globalThis.GrokVoice.detectAssistantReplies(document).map((reply) => reply.speech);
    return { before, after };
  }));
  assert.equal(result.before.some((speech) => speech.includes("arrive around 8")), false);
  assert.equal(result.after.some((speech) => speech.includes("arrive around 8")), true);
});

test("content.js observes aria-busy so a finished reply is not left to the backup scan", () => {
  const source = fs.readFileSync(path.join(root, "src/content.js"), "utf8");
  assert.equal(source.includes('attributeFilter: ["aria-busy"]'), true);
});

test("a placeholder that animates and stays above the real reply is not spoken", { timeout: 60000 }, async () => {
  const { browser, page, evalw } = await openChat(sandPage(SAND_HISTORY));
  try {
    await page.evaluate(() => {
      const thread = document.getElementById("thread");
      thread.insertAdjacentHTML("beforeend", '<div class="sand-message" role="group" id="typing">Gideon is typing</div>');
    });
    for (const frame of ["Gideon is typing.", "Gideon is typing..", "Gideon is typing..."]) {
      await delay(200);
      await page.evaluate((text) => {
        document.getElementById("typing").textContent = text;
      }, frame);
    }
    await delay(1800);
    assert.deepEqual(await evalw("__said"), [], "placeholder must stay quiet while it animates");
    await page.evaluate(() => {
      document.getElementById("thread").insertAdjacentHTML("beforeend",
        '<div class="sand-message" role="group"><div class="sand-message-prose"><p>The crew will tarp first, then replace the damaged decking.</p></div></div>');
    });
    const said = await waitForSpeech(evalw, "tarp first", 5000);
    assert.equal(said.some((line) => /is typing/i.test(line)), false);
    assert.deepEqual(said, ["The crew will tarp first, then replace the damaged decking."]);
    await delay(1800);
    assert.deepEqual(await evalw("__said"), ["The crew will tarp first, then replace the damaged decking."]);
  } finally {
    await browser.close().catch(() => {});
  }
});

test("a placeholder that is replaced by the real reply is not spoken", { timeout: 60000 }, async () => {
  const { browser, page, evalw } = await openChat(sandPage(SAND_HISTORY));
  try {
    await page.evaluate(() => {
      document.getElementById("thread").insertAdjacentHTML("beforeend",
        '<div class="sand-message" role="group" id="typing">Moya is thinking</div>');
    });
    await delay(250);
    await page.evaluate(() => {
      document.getElementById("typing").textContent = "Moya is thinking...";
    });
    await delay(1800);
    assert.deepEqual(await evalw("__said"), []);
    await page.evaluate(() => {
      const turn = document.getElementById("typing");
      turn.removeAttribute("id");
      turn.innerHTML = '<div class="sand-message-prose"><p>Morning works. The crew will arrive around 8.</p></div>';
    });
    const said = await waitForSpeech(evalw, "arrive around 8", 5000);
    assert.equal(said.some((line) => /is thinking/i.test(line)), false);
    assert.equal(said.join(" ").includes("Morning works."), true);
    assert.equal(said.join(" ").includes("The crew will arrive around 8."), true);
    await delay(1800);
    const again = await evalw("__said");
    assert.deepEqual(again, said);
  } finally {
    await browser.close().catch(() => {});
  }
});

test("a new reply whose sentence contains is typing is still spoken once after settling", { timeout: 60000 }, async () => {
  const { browser, page, evalw } = await openChat(sandPage(SAND_HISTORY));
  try {
    await page.evaluate(() => {
      document.getElementById("thread").insertAdjacentHTML("beforeend",
        '<div class="sand-message" role="group"><div class="sand-message-prose"><p>The status line says Gideon is typing while the answer is prepared.</p></div></div>');
    });
    const said = await waitForSpeech(evalw, "status line", 5000);
    assert.deepEqual(said, ["The status line says Gideon is typing while the answer is prepared."]);
    await delay(1800);
    assert.deepEqual(await evalw("__said"), ["The status line says Gideon is typing while the answer is prepared."]);
  } finally {
    await browser.close().catch(() => {});
  }
});
