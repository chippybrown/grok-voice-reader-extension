// Assistant replies are the Streamdown blocks of the last bot message.
// The name label, timestamp, and buttons sit outside that markdown and are
// not spoken. A purple or right-aligned bubble is the person's, even when
// it uses the same renderer.
(function (root) {
  "use strict";

  var GV = root.GrokVoice || (root.GrokVoice = {});
  var EXTRA_TAG = { UL: 1, OL: 1, PRE: 1, TABLE: 1, BLOCKQUOTE: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1 };

  function mark() {
    return String(GV.STREAMDOWN_MARK || "streamdown").toLowerCase();
  }

  function classText(el) {
    if (!el || el.className == null) return "";
    return typeof el.className === "string" ? el.className : "";
  }

  function hasStreamdown(el) {
    return classText(el).toLowerCase().indexOf(mark()) !== -1;
  }

  function styleOf(el) {
    var view = el.ownerDocument && el.ownerDocument.defaultView;
    if (!view || !view.getComputedStyle) return null;
    try {
      return view.getComputedStyle(el);
    } catch (err) {
      return null;
    }
  }

  function parseRgb(color) {
    var match = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(color || "");
    if (!match) return null;
    var alpha = 1;
    if (String(color).indexOf("rgba") === 0) {
      var parts = String(color).split(",");
      alpha = parseFloat(parts[parts.length - 1]);
      if (!isFinite(alpha)) alpha = 1;
    }
    return { r: +match[1], g: +match[2], b: +match[3], a: alpha };
  }

  function isPurple(color) {
    var c = parseRgb(color);
    if (!c || c.a === 0) return false;
    return c.b > 120 && c.r > 70 && c.b > c.g + 40 && c.r > c.g + 20;
  }

  function ignored(el) {
    if (!el || el.nodeType !== 1) return true;
    var tag = el.tagName;
    if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT" || tag === "BUTTON") return true;
    if (el.isContentEditable) return true;
    var role = (el.getAttribute("role") || "").toLowerCase();
    if (role === "menu" || role === "menuitem" || role === "tooltip" || role === "listbox") return true;
    try {
      if (el.closest("textarea, input, select, button, [role='menu'], [role='menuitem'], [role='tooltip'], [role='listbox'], [contenteditable='true']")) {
        return true;
      }
    } catch (err) {
      return false;
    }
    return false;
  }

  function isStreamdownParagraph(el) {
    return el && el.tagName === "P" && el.getAttribute("dir") === "auto" && hasStreamdown(el);
  }

  function isContentBlock(el) {
    return isStreamdownParagraph(el) || EXTRA_TAG[el.tagName] === 1;
  }

  function deepElements(node) {
    var out = [];
    function visit(rootNode) {
      if (!rootNode || !rootNode.querySelectorAll) return;
      var all = rootNode.querySelectorAll("*");
      for (var i = 0; i < all.length; i++) {
        out.push(all[i]);
        if (all[i].shadowRoot) visit(all[i].shadowRoot);
      }
    }
    visit(node);
    return out;
  }

  function containsStreamdownParagraph(el) {
    if (isStreamdownParagraph(el)) return true;
    try {
      var nodes = el.querySelectorAll("p[dir='auto']");
      for (var i = 0; i < nodes.length; i++) {
        if (hasStreamdown(nodes[i])) return true;
      }
    } catch (err) {
      return false;
    }
    return false;
  }

  function isScrollList(el) {
    if (!el || !el.ownerDocument) return false;
    var doc = el.ownerDocument;
    if (el === doc.body || el === doc.documentElement) return false;
    var style = styleOf(el);
    if (!style) return false;
    var overflow = style.overflowY;
    if (overflow !== "auto" && overflow !== "scroll" && overflow !== "overlay") return false;
    var rect = el.getBoundingClientRect();
    return rect.width >= 180 && rect.height >= 80;
  }

  function findMessageList(doc) {
    var body = doc.body || doc.documentElement;
    if (!body) return null;
    var elements = deepElements(body);
    var best = null;
    var bestScore = -1;
    for (var i = 0; i < elements.length; i++) {
      var el = elements[i];
      if (!isScrollList(el)) continue;
      var count = 0;
      try {
        var paras = el.querySelectorAll("p[dir='auto']");
        for (var j = 0; j < paras.length; j++) {
          if (hasStreamdown(paras[j])) count += 1;
        }
      } catch (err) {
        count = 0;
      }
      var rect = el.getBoundingClientRect();
      var score = count * 1000 + rect.height;
      if (score > bestScore) {
        best = el;
        bestScore = score;
      }
    }
    return best;
  }

  // Sibling paragraphs are one reply. Sibling message rows are not.
  function separatesIntoDistinctMessages(parent) {
    var groups = [];
    var children = parent.children;
    var i;
    for (i = 0; i < children.length; i++) {
      if (containsStreamdownParagraph(children[i])) groups.push(children[i]);
    }
    if (groups.length < 2) return false;
    for (i = 0; i < groups.length; i++) {
      if (!isContentBlock(groups[i])) return true;
    }
    return false;
  }

  function plainText(el) {
    try {
      return String(el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    } catch (err) {
      return "";
    }
  }

  // A name, timestamp, or button next to the markdown means this parent is
  // the message shell, not the body.
  function hasForeignLabel(parent) {
    var children = parent.children;
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (isContentBlock(child) || containsStreamdownParagraph(child)) continue;
      if (child.tagName === "BUTTON") return true;
      if (child.querySelector && child.querySelector("button")) return true;
      if (plainText(child)) return true;
    }
    return false;
  }

  function hasMessageFromLabel(el) {
    if (!el || el.nodeType !== 1) return false;
    var text = plainText(el);
    if (/^Message from\b/i.test(text) && text.length < 240) return true;
    if (el.children && el.children.length && el.children.length < 8) {
      var nodes = el.querySelectorAll("*");
      for (var i = 0; i < nodes.length && i < 16; i++) {
        var inner = plainText(nodes[i]);
        if (/^Message from\b/i.test(inner) && inner.length < 240) return true;
      }
    }
    return false;
  }

  // Another assistant or user bubble, or a "Message from …" row, means this
  // parent holds several messages. Sibling paragraphs in one bubble do not.
  function boundaryParent(parent, branch) {
    var children = parent.children;
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (child === branch || child.contains(branch)) continue;
      if (isContentBlock(child)) continue;
      if (containsStreamdownParagraph(child)) return true;
      if (hasMessageFromLabel(child)) return true;
    }
    return false;
  }

  function messageRowOf(block, list) {
    var node = block;
    var doc = block.ownerDocument;
    var guard = 0;
    while (node.parentElement && guard < 30) {
      guard += 1;
      var parent = node.parentElement;
      if (parent === doc.body || parent === doc.documentElement) break;
      if (list && parent === list) break;
      if (boundaryParent(parent, node) || separatesIntoDistinctMessages(parent)) break;
      if (isScrollList(parent) && boundaryParent(parent, node)) break;
      node = parent;
    }
    return node;
  }

  function markdownBox(block) {
    var node = block;
    var doc = block.ownerDocument;
    var guard = 0;
    while (node.parentElement && guard < 24) {
      guard += 1;
      var parent = node.parentElement;
      if (parent === doc.body || parent === doc.documentElement) break;
      if (hasForeignLabel(parent) || separatesIntoDistinctMessages(parent) || isScrollList(parent)) break;
      node = parent;
    }
    return node;
  }

  function attrRole(el) {
    var keys = ["data-message-author-role", "data-role", "data-author", "data-message-role"];
    var i;
    for (i = 0; i < keys.length; i++) {
      var value = (el.getAttribute(keys[i]) || "").toLowerCase();
      if (value === "user" || value === "human") return "user";
      if (value === "assistant" || value === "bot" || value === "model" || value === "grok") return "assistant";
    }
    var label = (el.getAttribute("aria-label") || "").toLowerCase();
    if (/\b(user|you)\b/.test(label) && !/assistant|\bbot\b/.test(label)) return "user";
    if (/assistant|\bbot\b|\bgrok\b/.test(label)) return "assistant";
    var cls = classText(el).toLowerCase();
    if (/(\buser\b|user-message|from-user)/.test(cls) && cls.indexOf("assistant") === -1) return "user";
    if (/assistant|bot-message|model-message/.test(cls)) return "assistant";
    return "";
  }

  function pushedToEnd(el, container) {
    var bounds = container && container.getBoundingClientRect ? container : el.ownerDocument.documentElement;
    var box = el.getBoundingClientRect();
    var frame = bounds.getBoundingClientRect();
    if (box.width < 2 || frame.width < 2) return false;
    var leftGap = box.left - frame.left;
    var rightGap = frame.right - box.right;
    return rightGap + 16 < leftGap && box.width < frame.width * 0.92;
  }

  function parentHasOtherMessages(parent, branch) {
    var children = parent.children;
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (child === branch || child.contains(branch)) continue;
      if (isContentBlock(child)) continue;
      if (containsStreamdownParagraph(child)) return true;
      try {
        if (child.querySelector && child.querySelector('p[dir="auto"]')) return true;
      } catch (err) {
        // Ignore a node that cannot be queried.
      }
    }
    return false;
  }

  // The message root is the nearest ancestor that still holds only this
  // message. Stop when the parent also holds another message.
  function messageRoot(paragraph) {
    var node = paragraph;
    var doc = paragraph.ownerDocument;
    var guard = 0;
    while (node.parentElement && guard < 30) {
      guard += 1;
      var parent = node.parentElement;
      if (parent === doc.body || parent === doc.documentElement) break;
      if (parentHasOtherMessages(parent, node)) break;
      node = parent;
    }
    return node;
  }

  function coloredBox(paragraph, root) {
    var node = paragraph;
    var shaded = null;
    while (node) {
      if (node !== paragraph && hasOwnBackground(node)) shaded = node;
      if (node === root) break;
      node = node.parentElement;
    }
    return shaded || root;
  }

  function isDarkGray(color) {
    var c = parseRgb(color);
    if (!c || c.a === 0) return false;
    var max = Math.max(c.r, c.g, c.b);
    var min = Math.min(c.r, c.g, c.b);
    return max < 90 && max - min < 30;
  }

  // User only when THIS bubble is purple, or its own wrapper (not the chat
  // column above it) is justify-end / margin-left auto. Anything else is assistant.
  function classifyBubble(paragraph) {
    var root = messageRoot(paragraph);
    var box = coloredBox(paragraph, root);
    var style = styleOf(box);
    if (style && isPurple(style.backgroundColor)) {
      return { role: "user", reason: "bubble-purple", bubble: box, root: root };
    }
    if (style && (style.alignSelf === "flex-end" || style.alignSelf === "end")) {
      return { role: "user", reason: "bubble-align-end", bubble: box, root: root };
    }
    var wrapper = box.parentElement;
    if (wrapper && !parentHasOtherMessages(wrapper, box)) {
      var wrapperStyle = styleOf(wrapper);
      if (wrapperStyle && (wrapperStyle.justifyContent === "flex-end" || wrapperStyle.justifyContent === "end")) {
        return { role: "user", reason: "wrapper-justify-end", bubble: box, root: root };
      }
      if (pushedToEnd(box, wrapper)) {
        return { role: "user", reason: "bubble-right-aligned", bubble: box, root: root };
      }
    }
    if (style && isDarkGray(style.backgroundColor)) {
      return { role: "assistant", reason: "bubble-dark-gray", bubble: box, root: root };
    }
    return { role: "assistant", reason: "uncertain", bubble: box, root: root };
  }

  function nearestBubble(paragraph) {
    var node = paragraph;
    var shaded = null;
    var doc = paragraph.ownerDocument;
    var guard = 0;
    while (node.parentElement && guard < 30) {
      guard += 1;
      var parent = node.parentElement;
      if (parent === doc.body || parent === doc.documentElement) break;
      if (boundaryParent(parent, node) || separatesIntoDistinctMessages(parent)) break;
      node = parent;
      if (!shaded && hasOwnBackground(node)) shaded = node;
    }
    if (shaded && shaded.contains(paragraph)) return shaded;
    return node;
  }

  function hasOwnBackground(el) {
    var style = styleOf(el);
    if (!style) return false;
    var parsed = parseRgb(style.backgroundColor);
    return Boolean(parsed && parsed.a !== 0);
  }

  function includeBlock(el, row) {
    if (!el || ignored(el)) return false;
    if (el.tagName === "P") {
      var dir = (el.getAttribute("dir") || "").toLowerCase();
      return dir === "auto" && plainText(el).length > 0;
    }
    if (!EXTRA_TAG[el.tagName]) return false;
    var box = markdownBox(el);
    var paras = row.querySelectorAll("p[dir='auto']");
    for (var i = 0; i < paras.length; i++) {
      if (!hasStreamdown(paras[i])) continue;
      if (markdownBox(paras[i]) === box) return true;
    }
    return false;
  }

  // Spoken words of one assistant message: Streamdown paragraphs plus lists,
  // headings, and tables in that same markdown box. Name labels are not blocks.
  GV.replySpeech = function replySpeech(row) {
    if (!row || !row.querySelectorAll) return "";
    var nodes = row.querySelectorAll("p, ul, ol, pre, blockquote, h1, h2, h3, h4, h5, h6, table");
    var blocks = [];
    var i;
    for (i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!includeBlock(el, row)) continue;
      var nested = false;
      var j;
      for (j = 0; j < blocks.length; j++) {
        if (blocks[j].contains(el)) nested = true;
      }
      if (nested) continue;
      blocks = blocks.filter(function (other) { return !el.contains(other); });
      blocks.push(el);
    }
    var parts = [];
    for (i = 0; i < blocks.length; i++) {
      var text = GV.visibleSpeech(blocks[i]);
      if (text) parts.push(text);
    }
    return GV.speakableJoin(parts);
  };

  function collectParagraphs(rootNode, found, selector) {
    if (!rootNode || !rootNode.querySelectorAll) return;
    var nodes = [];
    try {
      nodes = rootNode.querySelectorAll(selector);
    } catch (err) {
      nodes = [];
    }
    var i;
    for (i = 0; i < nodes.length; i++) {
      if (!ignored(nodes[i]) && GV.visibleRaw(nodes[i])) found.push(nodes[i]);
    }
    var all = [];
    try {
      all = rootNode.querySelectorAll("*");
    } catch (err) {
      all = [];
    }
    for (i = 0; i < all.length; i++) {
      if (all[i].shadowRoot) collectParagraphs(all[i].shadowRoot, found, selector);
    }
  }

  function docHost(doc) {
    try {
      var view = doc && doc.defaultView;
      var host = view && view.location && view.location.hostname;
      return String(host || "").toLowerCase();
    } catch (err) {
      return "";
    }
  }

  function queryAllDeep(rootNode, selector) {
    var found = [];
    function visit(node) {
      if (!node || !node.querySelectorAll) return;
      var nodes = [];
      try {
        nodes = node.querySelectorAll(selector);
      } catch (err) {
        nodes = [];
      }
      var i;
      for (i = 0; i < nodes.length; i++) found.push(nodes[i]);
      var all = [];
      try {
        all = node.querySelectorAll("*");
      } catch (err) {
        all = [];
      }
      for (i = 0; i < all.length; i++) {
        if (all[i].shadowRoot) visit(all[i].shadowRoot);
      }
    }
    visit(rootNode);
    return found;
  }

  // Gemini chat uses custom elements. Hostname covers a live tab. The
  // tags also cover a saved fixture whose URL is not gemini.google.com.
  function isGeminiDocument(doc) {
    if (!doc) return false;
    if (docHost(doc) === "gemini.google.com") return true;
    try {
      return Boolean(doc.querySelector && doc.querySelector("chat-window, user-query, model-response"));
    } catch (err) {
      return false;
    }
  }

  function geminiMarkdown(response) {
    if (!response || !response.querySelector) return null;
    return response.querySelector("message-content .markdown")
      || response.querySelector(".markdown.markdown-main-panel")
      || response.querySelector("message-content")
      || null;
  }

  // A reply still being written keeps aria-busy and .pending tokens.
  // processing-state-visible stays on after the answer is done, so it is
  // not used here.
  function geminiStreaming(markdown) {
    if (!markdown) return false;
    var busy = "";
    try {
      busy = String(markdown.getAttribute("aria-busy") || "").toLowerCase();
    } catch (err) {
      busy = "";
    }
    if (busy === "true") return true;
    try {
      return Boolean(markdown.querySelector && markdown.querySelector(".pending"));
    } catch (err) {
      return false;
    }
  }

  function sortByDocument(replies) {
    replies.sort(function (a, b) {
      if (!a.element || !b.element || a.element === b.element) return 0;
      var pos = a.element.compareDocumentPosition(b.element);
      if (pos & 4) return -1;
      if (pos & 2) return 1;
      return 0;
    });
    return replies;
  }

  function inspectGemini(doc) {
    var body = doc.body || doc.documentElement;
    var empty = { blockCount: 0, replies: [], groups: [], mode: "gemini" };
    if (!body) return empty;
    var responses = queryAllDeep(body, "model-response");
    var users = queryAllDeep(body, "user-query");
    var groups = [];
    var replies = [];
    var i;
    for (i = 0; i < users.length; i++) {
      var userRoot = users[i];
      var userBox = null;
      try {
        userBox = userRoot.querySelector(".query-text, user-query-content") || userRoot;
      } catch (err) {
        userBox = userRoot;
      }
      groups.push({
        role: "user",
        reason: "gemini-user-query",
        speech: GV.visibleRaw ? GV.visibleRaw(userBox) : plainText(userBox),
        element: userRoot,
        body: userBox
      });
    }
    for (i = 0; i < responses.length; i++) {
      var response = responses[i];
      var markdown = geminiMarkdown(response);
      if (!markdown || geminiStreaming(markdown)) continue;
      var speech = GV.visibleSpeech ? GV.visibleSpeech(markdown) : plainText(markdown);
      if (!speech) continue;
      if (typingStatusText(speech) || isTypingPlaceholder(response, markdown)) continue;
      var message = markdown;
      try {
        if (markdown.closest) message = markdown.closest("message-content") || markdown;
      } catch (err) {
        message = markdown;
      }
      var group = {
        role: "assistant",
        reason: "gemini-model-response",
        speech: speech,
        element: message,
        body: markdown
      };
      groups.push(group);
      replies.push({
        element: group.element,
        body: group.body,
        speech: speech,
        raw: GV.visibleRaw ? GV.visibleRaw(markdown) : speech,
        reason: group.reason
      });
    }
    return {
      blockCount: responses.length,
      replies: sortByDocument(replies),
      groups: groups,
      mode: "gemini"
    };
  }

  function classTokens(el) {
    return classText(el).trim().split(/\s+/).filter(Boolean);
  }

  function hasClassToken(el, token) {
    var tokens = classTokens(el);
    var want = String(token || "").toLowerCase();
    for (var i = 0; i < tokens.length; i++) {
      if (tokens[i].toLowerCase() === want) return true;
    }
    return false;
  }

  function classHas(el, part) {
    return classText(el).toLowerCase().indexOf(String(part || "").toLowerCase()) !== -1;
  }

  function isSandMessage(el) {
    return Boolean(el && el.nodeType === 1 && hasClassToken(el, "sand-message"));
  }

  function sandProseOf(message) {
    if (!message || !message.querySelector) return message;
    try {
      return message.querySelector(".sand-message-prose, [class*='message-prose'], [class*='sand-prose']") || message;
    } catch (err) {
      return message;
    }
  }

  function shortLabelText(el) {
    var text = plainText(el);
    if (!text || text.length > 24) return "";
    return text;
  }

  // A person's turn is marked by a short "You" label outside the prose.
  // The word "you" inside a sentence does not count.
  function hasYouLabel(message) {
    if (!message || !message.querySelectorAll) return false;
    var prose = sandProseOf(message);
    var nodes = [message];
    try {
      var found = message.querySelectorAll("*");
      for (var i = 0; i < found.length && i < 40; i++) nodes.push(found[i]);
    } catch (err) {
      nodes = [message];
    }
    for (var n = 0; n < nodes.length; n++) {
      var node = nodes[n];
      if (prose && prose !== message && (node === prose || (prose.contains && prose.contains(node)))) continue;
      if (ignored(node)) continue;
      var label = shortLabelText(node);
      if (/^(you|you said)$/i.test(label)) return true;
      var aria = String(node.getAttribute && node.getAttribute("aria-label") || "");
      if (/^(you|you said|your message)$/i.test(aria.trim())) return true;
    }
    return false;
  }

  function turnBusy(body) {
    if (!body) return false;
    try {
      if (String(body.getAttribute("aria-busy") || "").toLowerCase() === "true") return true;
    } catch (err) {
      return false;
    }
    return false;
  }

  var PROSE_BODY = ".sand-message-prose, [class*='message-prose'], [class*='sand-prose']";

  function hasProseBody(el) {
    if (!el || !el.querySelector) return false;
    try {
      return Boolean(el.querySelector(PROSE_BODY));
    } catch (err) {
      return false;
    }
  }

  function typingStatusText(text) {
    if (GV.isTypingStatusText) return GV.isTypingStatusText(text);
    return /^\s*[\p{L}][\p{L} .'-]{0,40}\s+is (typing|thinking|working)\s*[.\u2026]{0,3}\s*$/iu.test(String(text || ""));
  }

  function nodeHasTypingCue(el) {
    if (!el || el.nodeType !== 1) return false;
    try {
      if (String(el.getAttribute("role") || "").toLowerCase() === "status") return true;
    } catch (err) {
      return false;
    }
    if (classText(el).toLowerCase().indexOf("typing") !== -1) return true;
    try {
      var attrs = el.attributes;
      if (!attrs) return false;
      for (var i = 0; i < attrs.length; i++) {
        var name = String(attrs[i].name || "").toLowerCase();
        if (name.indexOf("data-") !== 0) continue;
        if (name.indexOf("typing") !== -1) return true;
        if (String(attrs[i].value || "").toLowerCase().indexOf("typing") !== -1) return true;
      }
    } catch (err) {
      return false;
    }
    return false;
  }

  function treeHasTypingCue(el) {
    if (!el || el.nodeType !== 1) return false;
    if (nodeHasTypingCue(el)) return true;
    try {
      var nodes = el.querySelectorAll("*");
      for (var i = 0; i < nodes.length; i++) {
        if (nodeHasTypingCue(nodes[i])) return true;
      }
    } catch (err) {
      return false;
    }
    return false;
  }

  // A short line with no prose body is a status, not a reply. Keep this
  // tighter than "any short text": a one-line answer still has to be read.
  function isShortStatusLine(text) {
    var value = String(text || "").replace(/\s+/g, " ").trim();
    if (!value || value.length > 72) return false;
    if (typingStatusText(value)) return true;
    if (/^(typing|thinking|working)\s*[.\u2026]{0,3}$/iu.test(value)) return true;
    return false;
  }

  // Typing and thinking rows are not assistant replies. Match the visible
  // status line, a status role or typing marker, or a short status with no
  // prose body, so a markup change still drops the placeholder.
  function isTypingPlaceholder(message, body) {
    var host = message || body;
    if (!host) return false;
    var bodyText = plainText(body || host);
    var hostText = plainText(host);
    if (typingStatusText(bodyText) || typingStatusText(hostText)) return true;
    if (treeHasTypingCue(message) || (body && body !== message && treeHasTypingCue(body))) return true;
    if (!hasProseBody(host) && isShortStatusLine(hostText || bodyText)) return true;
    return false;
  }

  GV.isTypingPlaceholder = isTypingPlaceholder;

  function speechFromTurn(message, body) {
    var rootNode = body || message;
    if (!rootNode) return "";
    if (GV.visibleSpeech) return GV.visibleSpeech(rootNode);
    return plainText(rootNode);
  }

  // User vs assistant from several signals. A missing class name is not
  // enough to drop the turn.
  function classifyTurn(message) {
    if (!message || message.nodeType !== 1) return { role: "assistant", reason: "missing" };
    var role = attrRole(message);
    if (role) return { role: role, reason: "attr-role" };
    try {
      var labeled = message.querySelector("[data-message-author-role], [data-role], [data-author], [data-message-role]");
      if (labeled) {
        role = attrRole(labeled);
        if (role) return { role: role, reason: "child-attr-role" };
      }
    } catch (err) {
      role = "";
    }
    if (hasYouLabel(message)) return { role: "user", reason: "you-label" };
    var style = styleOf(message);
    if (style && isPurple(style.backgroundColor)) return { role: "user", reason: "bubble-purple" };
    if (style && (style.alignSelf === "flex-end" || style.alignSelf === "end")) {
      return { role: "user", reason: "turn-align-end" };
    }
    var parent = message.parentElement;
    if (parent) {
      var parentStyle = styleOf(parent);
      if (parentStyle && (parentStyle.justifyContent === "flex-end" || parentStyle.justifyContent === "end")) {
        return { role: "user", reason: "row-justify-end" };
      }
      if (pushedToEnd(message, parent)) return { role: "user", reason: "turn-right-aligned" };
    }
    if (style && isDarkGray(style.backgroundColor)) return { role: "assistant", reason: "bubble-dark-gray" };
    return { role: "assistant", reason: "turn-default" };
  }

  function collectTurns(messages, mode) {
    var groups = [];
    var replies = [];
    var seen = [];
    var i;
    for (i = 0; i < messages.length; i++) {
      var message = messages[i];
      if (!message || ignored(message)) continue;
      if (seen.indexOf(message) !== -1) continue;
      seen.push(message);
      var body = mode === "sand" ? sandProseOf(message) : messageBodyOf(message);
      if (turnBusy(body) || turnBusy(message)) continue;
      if (isTypingPlaceholder(message, body)) continue;
      var speech = speechFromTurn(message, body);
      if (!speech) continue;
      if (typingStatusText(speech)) continue;
      var info = classifyTurn(message);
      var group = {
        role: info.role,
        reason: info.reason,
        speech: speech,
        element: message,
        body: body || message
      };
      groups.push(group);
      if (info.role !== "user") {
        replies.push({
          element: group.element,
          body: group.body,
          speech: speech,
          raw: GV.visibleRaw ? GV.visibleRaw(body || message) : speech,
          reason: info.reason
        });
      }
    }
    return {
      blockCount: messages.length,
      replies: sortByDocument(replies),
      groups: groups,
      mode: mode
    };
  }

  function messageBodyOf(message) {
    if (!message || !message.querySelector) return message;
    try {
      return message.querySelector(".sand-message-prose, [class*='message-prose'], .markdown, [class*='prose']")
        || message;
    } catch (err) {
      return message;
    }
  }

  function inspectSand(doc) {
    var body = doc.body || doc.documentElement;
    var empty = { blockCount: 0, replies: [], groups: [], mode: "sand" };
    if (!body) return empty;
    var found = queryAllDeep(body, ".sand-message");
    var messages = [];
    for (var i = 0; i < found.length; i++) {
      if (isSandMessage(found[i]) && !ignored(found[i])) messages.push(found[i]);
    }
    if (!messages.length) return empty;
    return collectTurns(messages, "sand");
  }

  function inspectParagraphs(doc, selector, mode) {
    var body = doc.body || doc.documentElement;
    var empty = { blockCount: 0, replies: [], groups: [], mode: mode };
    if (!body) return empty;
    var paragraphs = [];
    collectParagraphs(body, paragraphs, selector);
    var seen = new Set();
    var groups = [];
    var replies = [];
    var i;
    for (i = 0; i < paragraphs.length; i++) {
      var info = classifyBubble(paragraphs[i]);
      var key = info.root || info.bubble;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      var speech = GV.replySpeech(key);
      if (!speech) continue;
      if (typingStatusText(speech) || isTypingPlaceholder(key, info.bubble || key)) continue;
      var group = {
        role: info.role,
        reason: info.reason,
        speech: speech,
        element: key,
        body: info.bubble || key
      };
      groups.push(group);
      if (info.role !== "user") {
        replies.push({
          element: group.element,
          body: group.body,
          speech: speech,
          raw: speech,
          reason: info.reason
        });
      }
    }
    return {
      blockCount: paragraphs.length,
      replies: sortByDocument(replies),
      groups: groups,
      mode: mode
    };
  }

  function inChromeRegion(el) {
    try {
      return Boolean(el.closest && el.closest("nav, header, footer, aside, form, [role='navigation'], [role='banner'], [role='contentinfo'], [data-grok-voice-controls]"));
    } catch (err) {
      return false;
    }
  }

  function inspectAriaTurns(doc) {
    var body = doc.body || doc.documentElement;
    var empty = { blockCount: 0, replies: [], groups: [], mode: "aria" };
    if (!body) return empty;
    var selector = "[role='article'], [data-message-author-role], [data-message-role], [data-author], [role='listitem'][class*='message']";
    var found = queryAllDeep(body, selector);
    var messages = [];
    for (var i = 0; i < found.length; i++) {
      var el = found[i];
      if (!el || ignored(el) || inChromeRegion(el)) continue;
      if (plainText(el).length < 2) continue;
      messages.push(el);
    }
    if (messages.length < 1) return empty;
    return collectTurns(messages, "aria");
  }

  var GENERIC_CLASS = {
    flex: 1, grid: 1, relative: 1, absolute: 1, container: 1, wrapper: 1, row: 1,
    col: 1, item: 1, content: 1, inner: 1, outer: 1, root: 1, main: 1, wrap: 1
  };

  function distinctiveClass(el) {
    var tokens = classTokens(el);
    for (var i = 0; i < tokens.length; i++) {
      var token = tokens[i];
      var lower = token.toLowerCase();
      if (GENERIC_CLASS[lower]) continue;
      if (lower.length < 4) continue;
      if (/message|turn|bubble|reply|chat|prose|assistant|bot/.test(lower)) return token;
    }
    for (var j = 0; j < tokens.length; j++) {
      var other = tokens[j];
      if (!GENERIC_CLASS[other.toLowerCase()] && other.length >= 6) return other;
    }
    return "";
  }

  function inspectSiblingTurns(doc) {
    var body = doc.body || doc.documentElement;
    var empty = { blockCount: 0, replies: [], groups: [], mode: "structure" };
    if (!body) return empty;
    var parents = deepElements(body);
    var best = [];
    var bestScore = 0;
    for (var i = 0; i < parents.length; i++) {
      var parent = parents[i];
      if (!parent.children || parent.children.length < 2) continue;
      if (inChromeRegion(parent)) continue;
      var buckets = {};
      for (var c = 0; c < parent.children.length; c++) {
        var child = parent.children[c];
        if (!child || ignored(child) || inChromeRegion(child)) continue;
        var text = plainText(child);
        if (text.length < 8) continue;
        var key = distinctiveClass(child) || (child.getAttribute("role") || "") || child.tagName;
        if (!buckets[key]) buckets[key] = [];
        buckets[key].push(child);
      }
      for (var name in buckets) {
        if (!Object.prototype.hasOwnProperty.call(buckets, name)) continue;
        var group = buckets[name];
        if (group.length < 2) continue;
        var score = group.length * 10;
        var you = 0;
        for (var g = 0; g < group.length; g++) {
          score += Math.min(plainText(group[g]).length, 80);
          if (hasYouLabel(group[g]) || classifyTurn(group[g]).role === "user") you += 1;
        }
        if (you) score += 20;
        if (score > bestScore) {
          bestScore = score;
          best = group;
        }
      }
    }
    if (best.length < 2) return empty;
    return collectTurns(best, "structure");
  }

  function inspectTextBlocks(doc) {
    var body = doc.body || doc.documentElement;
    var empty = { blockCount: 0, replies: [], groups: [], mode: "blocks" };
    if (!body) return empty;
    var list = findMessageList(body) || body;
    var nodes = [];
    try {
      nodes = list.querySelectorAll("p, [class*='prose'], [class*='markdown']");
    } catch (err) {
      nodes = [];
    }
    var messages = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el || ignored(el) || inChromeRegion(el)) continue;
      if (plainText(el).length < 12) continue;
      var turn = el.parentElement || el;
      if (messages.indexOf(turn) === -1) messages.push(turn);
    }
    if (messages.length < 2) return empty;
    return collectTurns(messages, "blocks");
  }

  function usable(report) {
    return Boolean(report && ((report.replies && report.replies.length) || (report.blockCount && report.groups && report.groups.length)));
  }

  // Layered detection. Known Grok markers first, then looser structure so a
  // class rename does not hide every reply. Gemini stays on its own path.
  GV.inspectAssistant = function inspectAssistant(doc) {
    if (isGeminiDocument(doc)) return inspectGemini(doc);
    var body = doc.body || doc.documentElement;
    var empty = { blockCount: 0, replies: [], groups: [], mode: "streamdown" };
    if (!body) return empty;

    var streamdown = inspectParagraphs(doc, 'p[dir="auto"][class*="streamdown"]', "streamdown");
    if (streamdown.blockCount) return streamdown;

    var sand = inspectSand(doc);
    if (sand.blockCount) return sand;

    var fallback = inspectParagraphs(doc, 'p[dir="auto"]', "fallback");
    if (fallback.blockCount) return fallback;

    var aria = inspectAriaTurns(doc);
    if (usable(aria)) return aria;

    var structure = inspectSiblingTurns(doc);
    if (usable(structure)) return structure;

    var blocks = inspectTextBlocks(doc);
    if (usable(blocks)) return blocks;

    return empty;
  };

  GV.detectAssistantReplies = function detectAssistantReplies(doc) {
    return GV.inspectAssistant(doc).replies;
  };

  GV.latestAssistantReply = function latestAssistantReply(doc) {
    var replies = GV.detectAssistantReplies(doc);
    return replies.length ? replies[replies.length - 1] : null;
  };

  function elementFrom(node) {
    if (!node) return null;
    if (node.nodeType === 1) return node;
    if (node.nodeType === 3 || node.nodeType === 8) return node.parentElement || null;
    return null;
  }

  function inReadingControls(el) {
    try {
      return Boolean(el.closest && el.closest("[data-grok-voice-controls]"));
    } catch (err) {
      return false;
    }
  }

  function inComposer(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT") return true;
    if (el.isContentEditable) return true;
    var role = (el.getAttribute("role") || "").toLowerCase();
    if (role === "textbox" || role === "searchbox") return true;
    try {
      return Boolean(el.closest("textarea, input, select, [contenteditable='true'], [contenteditable='plaintext-only'], [role='textbox'], [role='searchbox']"));
    } catch (err) {
      return false;
    }
  }

  // A user bubble's own edits are not a new assistant reply. A column that
  // also holds other messages is not itself a user bubble.
  function inGeminiUser(el) {
    if (!el || el.nodeType !== 1) return false;
    try {
      return Boolean(el.closest && el.closest("user-query, user-query-content"));
    } catch (err) {
      return false;
    }
  }

  function sandRootOf(el) {
    if (!el || el.nodeType !== 1) return null;
    try {
      if (el.closest) return el.closest(".sand-message");
    } catch (err) {
      return null;
    }
    return null;
  }

  function inUserBubble(el) {
    if (!el || el.nodeType !== 1) return false;
    if (inGeminiUser(el)) return true;
    var sand = sandRootOf(el);
    if (sand) return classifyTurn(sand).role === "user";
    var node = el;
    var guard = 0;
    while (node && node.nodeType === 1 && guard < 12) {
      if (node.tagName === "P" && (node.getAttribute("dir") || "").toLowerCase() === "auto") {
        return classifyBubble(node).role === "user";
      }
      node = node.parentElement;
      guard += 1;
    }
    if (!el.querySelectorAll) return false;
    var paras = [];
    try {
      paras = el.querySelectorAll('p[dir="auto"]');
    } catch (err) {
      return false;
    }
    if (paras.length !== 1) return false;
    return classifyBubble(paras[0]).role === "user";
  }

  // Typing in the composer, or a change inside a user bubble, is not a new reply.
  GV.ignoreMutation = function ignoreMutation(record) {
    if (!record) return false;
    var nodes = [record.target];
    var added = record.addedNodes;
    if (added) {
      for (var i = 0; i < added.length; i++) nodes.push(added[i]);
    }
    var saw = false;
    for (var n = 0; n < nodes.length; n++) {
      var el = elementFrom(nodes[n]);
      if (!el) continue;
      saw = true;
      if (!inComposer(el) && !inUserBubble(el) && !inGeminiUser(el) && !inReadingControls(el)) return false;
    }
    return saw;
  };

  GV.elementPath = function elementPath(el) {
    var parts = [];
    var node = el;
    while (node && node.nodeType === 1 && parts.length < 8) {
      var name = node.tagName.toLowerCase();
      if (node.id) {
        parts.unshift(name + "#" + node.id);
        break;
      }
      var cls = classText(node).trim().split(/\s+/).filter(Boolean).slice(0, 2);
      if (cls.length) name += "." + cls.join(".");
      var parent = node.parentElement;
      if (parent) {
        var same = [];
        var children = parent.children;
        for (var i = 0; i < children.length; i++) {
          if (children[i].tagName === node.tagName) same.push(children[i]);
        }
        if (same.length > 1) name += ":nth-of-type(" + (same.indexOf(node) + 1) + ")";
      }
      parts.unshift(name);
      node = parent;
    }
    return parts.join(" > ");
  };
})(globalThis);
