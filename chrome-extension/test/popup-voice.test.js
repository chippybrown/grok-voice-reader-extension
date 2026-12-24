const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { JSDOM } = require("jsdom");

const root = path.join(__dirname, "..");
const GOOGLE = "Google US English";

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function openPopup(options) {
  const html = fs.readFileSync(path.join(root, "popup.html"), "utf8")
    .replace(/<script src="[^"]+"><\/script>/g, "");
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/popup.html" });
  const window = dom.window;
  const store = Object.assign({
    enabled: true,
    voiceURI: "",
    bots: {},
    rate: 1
  }, options.store || {});
  const writes = [];
  let voices = options.voices ? options.voices.slice() : [];

  window.speechSynthesis = {
    getVoices: () => voices.slice(),
    speak: () => {},
    cancel: () => {},
    addEventListener: (type, fn) => window.addEventListener(type, fn),
    removeEventListener: (type, fn) => window.removeEventListener(type, fn)
  };
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };

  window.chrome = {
    runtime: {
      lastError: null,
      getManifest: () => ({ version: "0.5.2" }),
      sendMessage: (message, cb) => {
        if (message && message.type === "popup-status") {
          cb({
            ok: true,
            enabled: true,
            frames: [{ botId: "bot-1", botName: "Moya", groups: 1, url: "https://grok.com/bot/bot-1" }]
          });
          return;
        }
        if (cb) cb({ ok: true });
      }
    },
    storage: {
      local: {
        get: (defaults, cb) => cb(Object.assign({}, defaults, store)),
        set: (partial, cb) => {
          writes.push(partial);
          Object.assign(store, partial);
          if (partial.bots) store.bots = partial.bots;
          if (cb) cb();
        }
      }
    }
  };

  for (const file of ["src/config.js", "src/text.js", "src/bots.js", "src/controls.js", "src/piper.js", "src/voices.js", "popup.js"]) {
    window.eval(fs.readFileSync(path.join(root, file), "utf8"));
  }
  await delay(30);
  return {
    window,
    store,
    writes,
    setVoices(next) {
      voices = next.slice();
      window.dispatchEvent(new window.Event("voiceschanged"));
    }
  };
}

test("a saved default voice stays selected when Edge has not loaded voices yet", { timeout: 10000 }, async () => {
  const popup = await openPopup({
    store: { voiceURI: GOOGLE, bots: {} },
    voices: []
  });
  const select = popup.window.document.getElementById("voice");
  assert.equal(select.value, GOOGLE);
  assert.equal(popup.store.voiceURI, GOOGLE);
  assert.equal(popup.writes.some((row) => Object.prototype.hasOwnProperty.call(row, "voiceURI") && row.voiceURI !== GOOGLE), false);

  popup.setVoices([
    { voiceURI: "Microsoft David - English (United States)", name: "Microsoft David - English (United States)", lang: "en-US" },
    { voiceURI: GOOGLE, name: "Google US English", lang: "en-US" }
  ]);
  await delay(20);
  assert.equal(select.value, GOOGLE);
  assert.equal(popup.store.voiceURI, GOOGLE);
});

test("choosing a default voice writes voiceURI and survives a rebuilt list", { timeout: 10000 }, async () => {
  const popup = await openPopup({
    store: { voiceURI: "", bots: {} },
    voices: [
      { voiceURI: GOOGLE, name: "Google US English", lang: "en-US" },
      { voiceURI: "other", name: "Microsoft David - English (United States)", lang: "en-US" }
    ]
  });
  const select = popup.window.document.getElementById("voice");
  select.value = GOOGLE;
  select.dispatchEvent(new popup.window.Event("change"));
  await delay(20);
  assert.equal(popup.store.voiceURI, GOOGLE);

  popup.setVoices([
    { voiceURI: GOOGLE, name: "Google US English", lang: "en-US" },
    { voiceURI: "other", name: "Microsoft David - English (United States)", lang: "en-US" }
  ]);
  await delay(20);
  assert.equal(select.value, GOOGLE);
  assert.equal(popup.store.voiceURI, GOOGLE);
});

test("a per-bot voice override saves and falls back to the default voice", { timeout: 10000 }, async () => {
  const popup = await openPopup({
    store: {
      voiceURI: GOOGLE,
      bots: { "bot-1": { name: "Moya", voiceURI: "", autoRead: true } }
    },
    voices: [
      { voiceURI: GOOGLE, name: "Google US English", lang: "en-US" },
      { voiceURI: "en-gb-1", name: "Google UK English Female", lang: "en-GB" }
    ]
  });
  await delay(40);
  const botSelect = popup.window.document.getElementById("bot-voice");
  assert.equal(botSelect.value, "");

  botSelect.value = "en-gb-1";
  botSelect.dispatchEvent(new popup.window.Event("change"));
  await delay(30);
  assert.equal(popup.store.bots["bot-1"].voiceURI, "en-gb-1");

  botSelect.value = "";
  botSelect.dispatchEvent(new popup.window.Event("change"));
  await delay(30);
  assert.equal(popup.store.bots["bot-1"].voiceURI, "");
  assert.equal(popup.store.voiceURI, GOOGLE);
});
