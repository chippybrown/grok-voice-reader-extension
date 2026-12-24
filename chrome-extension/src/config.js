// Pages the extension may read. Copy this same array into manifest.json
// under host_permissions and content_scripts[0].matches. npm test fails
// if the three copies drift.
//
// https://grok.com/* covers grok.com/bot/<id>. Paths narrower than /* cannot
// be used together with match_origin_as_fallback, which is what lets the
// script run in about:blank and srcdoc frames.
// Chrome ignores the path on a host permission and grants the whole host.
// Do not add https://x.com/* unless the extension should read all of X.
// https://gemini.google.com/* covers the Gemini chat at /app and /app/<id>.
//
// Reply detection does not depend on a data-testid. On Grok, Streamdown
// blocks (class names containing STREAMDOWN_MARK) are the primary signal.
// Alignment and color decide user vs assistant when both use Streamdown.
// The newer Grok Bot layout uses sand-message groups and sand-message-prose
// bodies. A short "You" label marks the person's turns. Action cards and
// widgets inside a reply are not spoken.
// If those known markers are missing, detection falls through looser
// layers: p[dir=auto] bubbles, ARIA/role message nodes, repeated sibling
// turns, then visible text blocks. A class rename should not zero it out.
// On Gemini, user-query is the person's prompt and model-response is the
// assistant reply. Speech comes from message-content .markdown, and a
// reply is held back while that markdown is still aria-busy.
(function (root) {
  "use strict";

  var GV = root.GrokVoice || (root.GrokVoice = {});

  GV.MATCHES = [
    "https://grok.com/*",
    "https://*.grok.com/*",
    "https://x.ai/*",
    "https://*.x.ai/*",
    "https://grok.x.ai/*",
    "https://*.grok.x.ai/*",
    "https://cursor.com/*",
    "https://*.cursor.com/*",
    "https://gemini.google.com/*"
  ];

  // Substring on the renderer class, as in streamdown-first-block:mt-0.
  GV.STREAMDOWN_MARK = "streamdown";

  // Quiet period after the newest reply stops changing, before it is spoken.
  GV.SETTLE_MS = 1500;

  GV.REPO = "chippybrown/grok-voice-reader-extension";
  GV.UPDATE_INTERVAL_MS = 24 * 60 * 60 * 1000;
  GV.EXTRA_HOSTS = [
    "https://api.github.com/*",
    "https://huggingface.co/*",
    "https://*.hf.co/*"
  ];

  // Shown in hover tooltips. The same chords are suggested in the manifest.
  GV.SHORTCUTS = {
    previous: "Alt+Left",
    playPause: "Alt+Shift+P",
    next: "Alt+Right"
  };

  // On-page control bar (src/toolbar.js). These are page keys, not
  // manifest commands, so they work only while the Grok tab has focus.
  // Alt+Shift+P stays the manifest play/pause command.
  GV.BAR_SHORTCUTS = {
    back: "Alt+Shift+,",
    forward: "Alt+Shift+.",
    stop: "Alt+Shift+S",
    end: "Alt+Shift+E",
    live: "Alt+Shift+L",
    collapse: "Alt+Shift+H"
  };

  GV.DEFAULTS = {
    enabled: true,
    voiceURI: "",
    rate: 1,
    debug: false,
    readMode: "play",
    newBotsAutoRead: true,
    betaUpdates: false,
    piperPromptDismissed: false,
    autoEndOnBotSwitch: true,
    showToolbar: true,
    continueReplies: true,
    showAllVoiceLanguages: false,
    voiceLangFilter: "language",
    toolbar: { x: -1, y: -1, collapsed: false },
    bots: {}
  };

  GV.clampRate = function clampRate(value) {
    var n = Number(value);
    if (!isFinite(n)) return 1;
    n = Math.round(n * 10) / 10;
    if (n < 0.5) return 0.5;
    if (n > 2) return 2;
    return n;
  };
})(globalThis);
