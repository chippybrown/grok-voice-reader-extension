/* global GrokVoice */
(function () {
  "use strict";

  var GV = globalThis.GrokVoice;
  var enabledInput = document.getElementById("enabled");
  var debugInput = document.getElementById("debug");
  var voiceSelect = document.getElementById("voice");
  var botVoiceSelect = document.getElementById("bot-voice");
  var voiceFilterSelect = document.getElementById("voice-filter");
  var showAllVoicesInput = document.getElementById("show-all-voices");
  var previewVoiceButton = document.getElementById("preview-voice");
  var previewBotVoiceButton = document.getElementById("preview-bot-voice");
  var botReadInput = document.getElementById("bot-read");
  var newBotsInput = document.getElementById("new-bots");
  var betaInput = document.getElementById("beta");
  var autoEndInput = document.getElementById("auto-end");
  var showBarInput = document.getElementById("show-bar");
  var continueInput = document.getElementById("continue-replies");
  var rateInput = document.getElementById("rate");
  var rateValue = document.getElementById("rate-value");
  var statusNode = document.getElementById("status");
  var updateNode = document.getElementById("update");
  var playButton = document.getElementById("play-pause");
  var saving = false;
  var currentBot = { id: "", name: "" };
  var storedBots = {};
  var piperInstalled = [];
  var piperDismissed = false;
  var showAllVoiceLanguages = false;
  var voiceLangFilter = "language";
  var previewAudio = null;
  var previewTicket = 0;
  // Keep the saved URIs even when Edge has not filled getVoices() yet.
  var storedVoiceURI = "";
  var storedBotVoiceURI = "";
  var voiceRetryTimer = null;
  var voiceRetryCount = 0;

  function setStatus(text) {
    statusNode.textContent = text;
  }

  function showRate(value) {
    rateValue.textContent = GV.clampRate(value).toFixed(1);
  }

  function systemVoices() {
    return window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
  }

  function voiceChoices() {
    var extra = piperInstalled.map(function (voice) {
      return {
        voiceURI: GV.piperVoiceURI(voice.id),
        name: voice.name + " (Piper)",
        lang: voice.lang
      };
    });
    return systemVoices().concat(extra);
  }

  function currentFilterMode() {
    return GV.voiceFilterMode({
      showAllVoiceLanguages: showAllVoiceLanguages,
      voiceLangFilter: voiceLangFilter
    });
  }

  function fillFilterChoices() {
    var choices = GV.voiceFilterChoices(GV.userVoiceLanguages(window.navigator));
    var previous = currentFilterMode();
    voiceFilterSelect.textContent = "";
    choices.forEach(function (choice) {
      var option = document.createElement("option");
      option.value = choice.value;
      option.textContent = choice.label;
      voiceFilterSelect.appendChild(option);
    });
    voiceFilterSelect.value = previous;
    showAllVoicesInput.checked = previous === "all";
  }

  function voicesReady() {
    return systemVoices().length > 0;
  }

  function displayVoiceURI(saved, includeDefault) {
    var uri = String(saved || "");
    if (uri) return uri;
    // Show the preferred default in the list, but do not write it to storage.
    if (includeDefault && voicesReady()) {
      return GV.resolveVoiceURI("", voiceChoices(), GV.userVoiceLanguages(window.navigator));
    }
    return "";
  }

  function ensureSelectedOption(select, uri) {
    if (!uri) return;
    for (var i = 0; i < select.options.length; i++) {
      if (select.options[i].value === uri) return;
    }
    var option = document.createElement("option");
    option.value = uri;
    option.textContent = uri;
    select.appendChild(option);
  }

  function voiceOptions(select, selected, includeDefault) {
    var previous = displayVoiceURI(selected, includeDefault);
    var groups = GV.prepareVoiceList(voiceChoices(), {
      mode: currentFilterMode(),
      languages: GV.userVoiceLanguages(window.navigator),
      selectedURI: previous
    });
    select.textContent = "";
    if (includeDefault) {
      var fallback = document.createElement("option");
      fallback.value = "";
      fallback.textContent = "Browser default";
      select.appendChild(fallback);
    } else {
      var inherit = document.createElement("option");
      inherit.value = "";
      inherit.textContent = "Default voice";
      select.appendChild(inherit);
    }
    groups.forEach(function (group) {
      var parent = select;
      if (group.label) {
        parent = document.createElement("optgroup");
        parent.label = group.label;
        select.appendChild(parent);
      }
      group.voices.forEach(function (voice) {
        var option = document.createElement("option");
        option.value = voice.voiceURI;
        option.textContent = voice.name + (voice.lang ? " (" + voice.lang + ")" : "");
        parent.appendChild(option);
      });
    });
    // Edge can open the popup before voices exist. Keep the stored URI
    // selected as a placeholder instead of falling back to Browser default.
    ensureSelectedOption(select, previous);
    select.value = previous;
    if (select.value !== previous) select.value = previous ? previous : "";
  }

  function refreshVoiceLists() {
    fillFilterChoices();
    voiceOptions(voiceSelect, storedVoiceURI, true);
    voiceOptions(botVoiceSelect, storedBotVoiceURI, false);
  }

  function scheduleVoiceRetry() {
    if (voicesReady() || voiceRetryCount >= 20) return;
    if (voiceRetryTimer) return;
    voiceRetryTimer = setTimeout(function () {
      voiceRetryTimer = null;
      voiceRetryCount += 1;
      refreshVoiceLists();
      scheduleVoiceRetry();
    }, 150);
  }

  function stopPreview() {
    previewTicket += 1;
    if (previewAudio) {
      try { previewAudio.pause(); } catch (err) { /* already quiet */ }
      previewAudio = null;
    }
    if (window.speechSynthesis && window.speechSynthesis.cancel) {
      try { window.speechSynthesis.cancel(); } catch (err) { /* already quiet */ }
    }
  }

  function previewVoiceURI(uri) {
    stopPreview();
    var ticket = previewTicket;
    var text = GV.VOICE_PREVIEW_TEXT;
    if (GV.isPiperVoice && GV.isPiperVoice(uri)) {
      chrome.runtime.sendMessage({
        type: "piper-synth",
        voiceId: GV.piperVoiceId(uri),
        text: text
      }, function (response) {
        void chrome.runtime.lastError;
        if (ticket !== previewTicket) return;
        if (!response || !response.ok || !response.wav) {
          setStatus("Could not play that Piper voice.");
          return;
        }
        var bytes = new Uint8Array(response.wav);
        var url = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
        var audio = new Audio(url);
        previewAudio = audio;
        audio.onended = function () {
          URL.revokeObjectURL(url);
          if (previewAudio === audio) previewAudio = null;
        };
        audio.play().catch(function () {
          setStatus("Click Play again if the preview stays quiet.");
        });
      });
      return;
    }
    var synth = window.speechSynthesis;
    var Utterance = window.SpeechSynthesisUtterance;
    if (!synth || !Utterance) return;
    var utterance = new Utterance(text);
    utterance.rate = GV.clampRate(rateInput.value);
    var voices = systemVoices();
    for (var i = 0; i < voices.length; i++) {
      if (voices[i].voiceURI === uri) {
        utterance.voice = voices[i];
        if (voices[i].lang) utterance.lang = voices[i].lang;
        break;
      }
    }
    synth.speak(utterance);
  }

  function askBackground(message) {
    return new Promise(function (resolve) {
      try {
        chrome.runtime.sendMessage(message, function (response) {
          void chrome.runtime.lastError;
          resolve(response || null);
        });
      } catch (err) {
        resolve(null);
      }
    });
  }

  function frameLine(frame) {
    var count = Number(frame.groups) || 0;
    var line = (frame.url || "frame") + " — " + count + (count === 1 ? " reply" : " replies");
    if (frame.snippet) line += ". Last: " + frame.snippet;
    if (frame.mode === "fallback") line += " (no streamdown class)";
    if (frame.mode === "sand") line += " (sand layout)";
    if (frame.mode === "aria" || frame.mode === "structure" || frame.mode === "blocks") {
      line += " (" + frame.mode + " fallback)";
    }
    if (!count) line += ". No replies found";
    return line;
  }

  function bestFrame(frames) {
    var best = null;
    (frames || []).forEach(function (frame) {
      if (!frame || !frame.botId) return;
      if (!best || Number(frame.groups) > Number(best.groups)) best = frame;
    });
    return best;
  }

  function paintPlay(mode) {
    var playing = mode === "playing";
    playButton.innerHTML = GV.controlIcon(playing ? "pause" : "play");
    var tips = GV.controlTooltips();
    var tip = playing ? tips.pause : tips.play;
    playButton.title = tip;
    playButton.setAttribute("aria-label", tip);
  }

  function showBot(stored) {
    var name = currentBot.name || "this bot";
    document.getElementById("bot-voice-label").textContent = "Voice for " + name;
    document.getElementById("bot-read-label").textContent = "Read " + name + " aloud";
    var record = currentBot.id && storedBots[currentBot.id] ? storedBots[currentBot.id] : null;
    var auto = record ? record.autoRead !== false : stored.newBotsAutoRead !== false;
    botReadInput.checked = auto;
    botReadInput.disabled = !currentBot.id;
    botVoiceSelect.disabled = !currentBot.id;
    storedBotVoiceURI = record && record.voiceURI ? record.voiceURI : "";
    voiceOptions(botVoiceSelect, storedBotVoiceURI, false);
  }

  function showUpdate(notice) {
    updateNode.hidden = !notice || !notice.url;
    updateNode.textContent = "";
    if (!notice || !notice.url) return;
    updateNode.appendChild(document.createTextNode(GV.updateNoticeLabel(notice.version || notice.tag) + " "));
    var link = document.createElement("a");
    link.href = notice.url;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "Download";
    updateNode.appendChild(link);
  }

  function refreshStatus() {
    askBackground({ type: "popup-status" }).then(function (response) {
      if (!response || !response.ok) {
        setStatus("This tab is not a Grok or Gemini chat.");
        return;
      }
      var lines = [response.enabled ? "On." : "Off."];
      var frames = response.frames || [];
      if (!frames.length) lines.push("0 replies detected. No frame has reported yet.");
      else frames.forEach(function (frame) { lines.push(frameLine(frame)); });
      setStatus(lines.join("\n"));
      var frame = bestFrame(frames);
      currentBot = frame ? { id: frame.botId, name: frame.botName || frame.botId } : { id: "", name: "" };
      var playing = "";
      frames.forEach(function (item) {
        if (item && item.playback) playing = item.playback;
      });
      paintPlay(playing);
      chrome.storage.local.get(GV.DEFAULTS, function (stored) {
        storedBots = stored.bots || {};
        showBot(stored);
        showUpdate(stored.updateNotice);
      });
    });
  }

  function save(partial) {
    saving = true;
    chrome.storage.local.set(partial, function () {
      saving = false;
      refreshStatus();
    });
  }

  function saveBot(partial) {
    if (!currentBot.id) return;
    chrome.storage.local.get(GV.DEFAULTS, function (stored) {
      var bots = GV.rememberBot(stored, { id: currentBot.id, name: currentBot.name || currentBot.id });
      bots[currentBot.id] = Object.assign({}, bots[currentBot.id], partial);
      save({ bots: bots });
    });
  }

  function labelButtons() {
    document.getElementById("stop").title = "Stop reading";
    document.getElementById("replay").title = "Replay the last reply";
    paintPlay("stopped");
  }

  enabledInput.addEventListener("change", function () {
    save({ enabled: enabledInput.checked });
  });

  debugInput.addEventListener("change", function () {
    save({ debug: debugInput.checked });
  });

  voiceFilterSelect.addEventListener("change", function () {
    voiceLangFilter = voiceFilterSelect.value || "language";
    showAllVoiceLanguages = voiceLangFilter === "all";
    save({ voiceLangFilter: voiceLangFilter, showAllVoiceLanguages: showAllVoiceLanguages });
    refreshVoiceLists();
  });

  showAllVoicesInput.addEventListener("change", function () {
    showAllVoiceLanguages = showAllVoicesInput.checked;
    if (showAllVoiceLanguages) voiceLangFilter = "all";
    else if (voiceLangFilter === "all") voiceLangFilter = "language";
    save({ showAllVoiceLanguages: showAllVoiceLanguages, voiceLangFilter: voiceLangFilter });
    refreshVoiceLists();
  });

  previewVoiceButton.addEventListener("click", function () {
    previewVoiceURI(voiceSelect.value);
  });

  previewBotVoiceButton.addEventListener("click", function () {
    previewVoiceURI(botVoiceSelect.value || voiceSelect.value);
  });

  voiceSelect.addEventListener("change", function () {
    storedVoiceURI = voiceSelect.value;
    save({ voiceURI: storedVoiceURI });
  });

  botVoiceSelect.addEventListener("change", function () {
    storedBotVoiceURI = botVoiceSelect.value;
    saveBot({ voiceURI: storedBotVoiceURI, name: currentBot.name });
  });

  botReadInput.addEventListener("change", function () {
    saveBot({ autoRead: botReadInput.checked, name: currentBot.name });
  });

  newBotsInput.addEventListener("change", function () {
    save({ newBotsAutoRead: newBotsInput.checked });
  });

  showBarInput.addEventListener("change", function () {
    save({ showToolbar: showBarInput.checked });
  });

  continueInput.addEventListener("change", function () {
    save({ continueReplies: continueInput.checked });
  });

  autoEndInput.addEventListener("change", function () {
    save({ autoEndOnBotSwitch: autoEndInput.checked });
  });

  betaInput.addEventListener("change", function () {
    save({ betaUpdates: betaInput.checked, updateCheckedAt: 0 });
    askBackground({ type: "check-update", force: true });
  });

  rateInput.addEventListener("input", function () {
    showRate(rateInput.value);
    save({ rate: GV.clampRate(rateInput.value) });
  });

  playButton.addEventListener("click", function () {
    askBackground({ type: "broadcast", command: "play-pause" }).then(function (response) {
      paintPlay(response && response.mode);
      refreshStatus();
    });
  });

  document.getElementById("stop").addEventListener("click", function () {
    askBackground({ type: "broadcast", command: "stop" }).then(function () {
      paintPlay("stopped");
      setStatus("Stopped.");
    });
  });

  document.getElementById("replay").addEventListener("click", function () {
    askBackground({ type: "broadcast", command: "replay" }).then(function (response) {
      if (response && response.text) setStatus("Replaying the last reply.");
      else setStatus("Nothing to replay yet.");
    });
  });

  try {
    document.getElementById("version").textContent = chrome.runtime.getManifest().version;
  } catch (err) {
    document.getElementById("version").textContent = "";
  }

  function paintPiperOffer() {
    var offer = document.getElementById("piper-offer");
    offer.hidden = !GV.shouldOfferPiper(systemVoices(), piperDismissed);
  }

  function paintPiperList() {
    var list = document.getElementById("piper-list");
    list.textContent = "";
    GV.PIPER_VOICES.forEach(function (voice) {
      var item = document.createElement("li");
      var installed = piperInstalled.some(function (row) { return row.id === voice.id; });
      item.textContent = voice.name + " (" + GV.formatBytes(voice.bytes) + ")";
      if (installed) {
        item.appendChild(document.createTextNode(" — downloaded"));
      } else {
        var button = document.createElement("button");
        button.type = "button";
        button.textContent = "Download";
        button.addEventListener("click", function () { downloadPiper(voice, button); });
        item.appendChild(document.createTextNode(" "));
        item.appendChild(button);
      }
      list.appendChild(item);
    });
  }

  function downloadPiper(voice, button) {
    button.disabled = true;
    setStatus("Downloading " + voice.name + " (" + GV.formatBytes(voice.bytes) + ")…");
    fetch(GV.piperModelUrl(voice, ".onnx.json")).then(function (response) {
      if (!response.ok) throw new Error("config " + response.status);
      return response.json();
    }).then(function (config) {
      return fetch(GV.piperModelUrl(voice, ".onnx")).then(function (response) {
        if (!response.ok) throw new Error("model " + response.status);
        return response.arrayBuffer();
      }).then(function (model) {
        return GV.savePiperVoice({
          id: voice.id,
          name: voice.name,
          lang: voice.lang,
          bytes: model.byteLength,
          config: config,
          model: model
        });
      });
    }).then(function () {
      return GV.listPiperVoices();
    }).then(function (rows) {
      piperInstalled = rows;
      paintPiperList();
      refreshStatus();
      setStatus(voice.name + " is ready.");
    }).catch(function () {
      button.disabled = false;
      setStatus("Could not download " + voice.name + ".");
    });
  }

  document.getElementById("piper-offer-yes").addEventListener("click", function () {
    piperDismissed = true;
    save({ piperPromptDismissed: true });
    document.getElementById("piper-offer").hidden = true;
    document.getElementById("piper-list-wrap").hidden = false;
    paintPiperList();
  });

  document.getElementById("piper-offer-no").addEventListener("click", function () {
    piperDismissed = true;
    save({ piperPromptDismissed: true });
    document.getElementById("piper-offer").hidden = true;
  });

  labelButtons();

  chrome.storage.local.get(GV.DEFAULTS, function (stored) {
    piperDismissed = stored.piperPromptDismissed === true;
    enabledInput.checked = stored.enabled !== false;
    debugInput.checked = stored.debug === true;
    newBotsInput.checked = stored.newBotsAutoRead !== false;
    betaInput.checked = stored.betaUpdates === true;
    autoEndInput.checked = stored.autoEndOnBotSwitch !== false;
    showBarInput.checked = stored.showToolbar !== false;
    continueInput.checked = stored.continueReplies !== false;
    showAllVoiceLanguages = stored.showAllVoiceLanguages === true;
    voiceLangFilter = stored.voiceLangFilter || "language";
    storedBots = stored.bots || {};
    storedVoiceURI = stored.voiceURI || "";
    rateInput.value = String(GV.clampRate(stored.rate));
    showRate(rateInput.value);
    fillFilterChoices();
    voiceOptions(voiceSelect, storedVoiceURI, true);
    showUpdate(stored.updateNotice);
    refreshStatus();
    scheduleVoiceRetry();
  });

  askBackground({ type: "check-update", force: false }).then(function (response) {
    if (response && response.notice) showUpdate(response.notice);
  });

  function refreshPiper() {
    GV.listPiperVoices().then(function (rows) {
      piperInstalled = rows;
      paintPiperOffer();
      paintPiperList();
      if (!saving) refreshVoiceLists();
      scheduleVoiceRetry();
    }).catch(function () {
      paintPiperOffer();
    });
  }

  if (window.speechSynthesis) {
    window.speechSynthesis.addEventListener("voiceschanged", function () {
      if (saving) return;
      paintPiperOffer();
      refreshVoiceLists();
    });
  }

  refreshPiper();
})();
