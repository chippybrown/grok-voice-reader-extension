const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const root = path.join(__dirname, "..");

function loadVoices() {
  const context = { console, Intl };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root, "src/voices.js"), "utf8"), context, { filename: "src/voices.js" });
  return context.GrokVoice;
}

const GV = loadVoices();

const voices = [
  { voiceURI: "fr-1", name: "Microsoft Denise Online (Natural) - French (France)", lang: "fr-FR" },
  { voiceURI: "en-gb-1", name: "Microsoft Sonia Online (Natural) - English (United Kingdom)", lang: "en-GB" },
  { voiceURI: "en-us-plain", name: "Microsoft David - English (United States)", lang: "en-US" },
  { voiceURI: "en-us-nat", name: "Microsoft Aria Online (Natural) - English (United States)", lang: "en-US" },
  { voiceURI: "google-us", name: "Google US English", lang: "en-US" },
  { voiceURI: "en-au-1", name: "Microsoft Natasha Online (Natural) - English (Australia)", lang: "en-AU" },
  { voiceURI: "de-1", name: "Microsoft Katja Online (Natural) - German (Germany)", lang: "de-DE" }
];

test("default language filter keeps English and puts en-US first", () => {
  const groups = GV.prepareVoiceList(voices, {
    mode: "language",
    languages: ["en-us"],
    selectedURI: ""
  });
  assert.equal(groups.length, 1);
  assert.deepEqual(Array.from(groups[0].voices.map((voice) => voice.voiceURI)), [
    "google-us",
    "en-us-nat",
    "en-us-plain",
    "en-au-1",
    "en-gb-1"
  ]);
});

test("exact locale filter hides other English regions", () => {
  const groups = GV.prepareVoiceList(voices, {
    mode: "locale",
    languages: ["en-US"],
    selectedURI: ""
  });
  assert.deepEqual(Array.from(groups[0].voices.map((voice) => voice.voiceURI)), [
    "google-us",
    "en-us-nat",
    "en-us-plain"
  ]);
});

test("a selected voice outside the filter stays visible", () => {
  const groups = GV.prepareVoiceList(voices, {
    mode: "locale",
    languages: ["en-US"],
    selectedURI: "fr-1"
  });
  assert.equal(groups[0].voices.some((voice) => voice.voiceURI === "fr-1"), true);
  assert.equal(groups[0].voices.some((voice) => voice.voiceURI === "en-gb-1"), false);
});

test("show all languages groups voices and keeps the user language first", () => {
  const groups = GV.prepareVoiceList(voices, {
    mode: "all",
    languages: ["en-US"],
    selectedURI: ""
  });
  assert.equal(groups[0].label, "English");
  assert.equal(groups.some((group) => group.label === "French"), true);
  assert.equal(groups.some((group) => group.label === "German"), true);
  assert.equal(groups[0].voices[0].voiceURI, "google-us");
});

test("Natural and Online voices sort ahead of other voices with the same locale", () => {
  assert.equal(GV.isNaturalVoice(voices[3]), true);
  assert.equal(GV.isNaturalVoice(voices[2]), false);
  const groups = GV.prepareVoiceList(voices, {
    mode: "locale",
    languages: ["en-US"]
  });
  assert.equal(groups[0].voices[0].voiceURI, "google-us");
  assert.equal(groups[0].voices[1].name.includes("Natural"), true);
});

test("Google US English is the default when nothing is saved or the saved voice is gone", () => {
  assert.equal(GV.resolveVoiceURI("", voices, ["en-US"]), "google-us");
  assert.equal(GV.resolveVoiceURI("missing-voice", voices, ["en-US"]), "google-us");
  assert.equal(GV.resolveVoiceURI("en-gb-1", voices, ["en-US"]), "en-gb-1");
  assert.equal(GV.resolveVoiceURI("Google US English", [], ["en-US"]), "Google US English");
  const withoutGoogle = voices.filter((voice) => voice.voiceURI !== "google-us");
  assert.equal(GV.resolveVoiceURI("", withoutGoogle, ["en-US"]), "en-us-nat");
  const frenchOnly = voices.filter((voice) => voice.lang.indexOf("fr") === 0);
  assert.equal(GV.preferredDefaultVoice(frenchOnly, ["fr-FR"]).voiceURI, "fr-1");
});

test("filter choices follow navigator.language", () => {
  const choices = GV.voiceFilterChoices(["en-US"]);
  assert.equal(choices[0].value, "locale");
  assert.match(choices[0].label, /English/);
  assert.equal(choices[1].label, "All English");
  assert.equal(choices[2].value, "all");
  assert.equal(GV.voiceFilterMode({}), "language");
  assert.equal(GV.voiceFilterMode({ showAllVoiceLanguages: true }), "all");
  assert.equal(GV.voiceFilterMode({ voiceLangFilter: "locale" }), "locale");
});

test("popup has the language filter, show-all switch, and preview buttons", () => {
  const html = fs.readFileSync(path.join(root, "popup.html"), "utf8");
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  assert.ok(doc.getElementById("voice-filter"));
  assert.ok(doc.getElementById("show-all-voices"));
  assert.equal(doc.getElementById("show-all-voices").checked, false);
  assert.ok(doc.getElementById("preview-voice"));
  assert.ok(doc.getElementById("preview-bot-voice"));
  assert.ok(doc.getElementById("voice"));
  assert.ok(doc.getElementById("bot-voice"));
});
