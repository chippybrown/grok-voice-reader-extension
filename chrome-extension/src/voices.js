// Voice-picker helpers. The popup lists hundreds of Edge Online voices, so
// the default view keeps the user's language and puts the exact locale first.
(function (root) {
  "use strict";

  var GV = root.GrokVoice || (root.GrokVoice = {});

  GV.VOICE_PREVIEW_TEXT = "This is a sample of the selected voice.";

  GV.normalizeVoiceLang = function normalizeVoiceLang(lang) {
    return String(lang || "").replace(/_/g, "-").trim().toLowerCase();
  };

  GV.voiceLangBase = function voiceLangBase(lang) {
    var normalized = GV.normalizeVoiceLang(lang);
    return normalized ? normalized.split("-")[0] : "";
  };

  GV.userVoiceLanguages = function userVoiceLanguages(nav) {
    nav = nav || (typeof navigator !== "undefined" ? navigator : null);
    var out = [];
    function add(value) {
      var lang = GV.normalizeVoiceLang(value);
      if (lang && out.indexOf(lang) === -1) out.push(lang);
    }
    if (nav) {
      var list = nav.languages;
      if (list && list.length) {
        for (var i = 0; i < list.length; i++) add(list[i]);
      }
      add(nav.language);
    }
    if (!out.length) out.push("en-us");
    return out;
  };

  GV.isNaturalVoice = function isNaturalVoice(voice) {
    var text = String(voice && voice.name || "") + " " + String(voice && voice.voiceURI || "");
    return /natural|online/i.test(text);
  };

  GV.isGoogleUsEnglish = function isGoogleUsEnglish(voice) {
    return /google us english/i.test(String(voice && voice.name || ""));
  };

  function voiceAvailable(voices, uri) {
    if (!uri) return null;
    for (var i = 0; i < (voices || []).length; i++) {
      if (voices[i] && voices[i].voiceURI === uri) return voices[i];
    }
    return null;
  }

  // Used only when nothing is saved, or the saved voice is gone.
  GV.preferredDefaultVoice = function preferredDefaultVoice(voices, languages) {
    var list = voices || [];
    var langs = languages && languages.length ? languages : GV.userVoiceLanguages();
    var primary = GV.normalizeVoiceLang(langs[0] || "en-us");
    var i;
    for (i = 0; i < list.length; i++) {
      if (GV.isGoogleUsEnglish(list[i])) return list[i];
    }
    var locale = [];
    var language = [];
    for (i = 0; i < list.length; i++) {
      var lang = GV.normalizeVoiceLang(list[i] && list[i].lang);
      if (lang === "en-us") locale.push(list[i]);
      if (GV.voiceLangBase(lang) === GV.voiceLangBase(primary)) language.push(list[i]);
    }
    locale.sort(function (a, b) { return compareVoices(a, b, "en-us"); });
    if (locale.length) return locale[0];
    language.sort(function (a, b) { return compareVoices(a, b, primary); });
    if (language.length) return language[0];
    return list[0] || null;
  };

  GV.resolveVoiceURI = function resolveVoiceURI(saved, voices, languages) {
    var uri = String(saved || "");
    if (voiceAvailable(voices, uri)) return uri;
    // Voices often arrive after the popup opens. Keep the saved URI until
    // the list is actually populated.
    if (uri && !(voices && voices.length)) return uri;
    var fallback = GV.preferredDefaultVoice(voices, languages);
    return fallback && fallback.voiceURI ? fallback.voiceURI : uri;
  };

  GV.voiceFilterMode = function voiceFilterMode(stored) {
    if (stored && stored.showAllVoiceLanguages) return "all";
    var mode = stored && stored.voiceLangFilter;
    if (mode === "locale" || mode === "language" || mode === "all") return mode;
    return "language";
  };

  function languageLabel(base) {
    try {
      if (typeof Intl !== "undefined" && Intl.DisplayNames) {
        var names = new Intl.DisplayNames(["en"], { type: "language" });
        var label = names.of(base);
        if (label) return label;
      }
    } catch (err) {
      // Fall through to the language code.
    }
    return String(base || "Other").toUpperCase();
  }

  function localeLabel(lang) {
    var normalized = GV.normalizeVoiceLang(lang) || "en-us";
    var parts = normalized.split("-");
    var language = languageLabel(parts[0]);
    if (parts.length < 2) return language;
    try {
      if (typeof Intl !== "undefined" && Intl.DisplayNames) {
        var regions = new Intl.DisplayNames(["en"], { type: "region" });
        var region = regions.of(parts[1].toUpperCase());
        if (region) return language + " (" + region + ")";
      }
    } catch (err) {
      // Use the raw locale if the region name is unavailable.
    }
    return language + " (" + parts[1].toUpperCase() + ")";
  }

  GV.voiceFilterChoices = function voiceFilterChoices(languages) {
    var langs = languages && languages.length ? languages : GV.userVoiceLanguages();
    var primary = langs[0] || "en-us";
    var base = GV.voiceLangBase(primary) || "en";
    return [
      { value: "locale", label: localeLabel(primary) },
      { value: "language", label: "All " + languageLabel(base) },
      { value: "all", label: "All languages" }
    ];
  };

  function matchesFilter(voice, mode, languages) {
    if (mode === "all") return true;
    var lang = GV.normalizeVoiceLang(voice && voice.lang);
    if (!lang) return mode !== "locale";
    var primary = GV.normalizeVoiceLang((languages && languages[0]) || "en-us");
    if (mode === "locale") return lang === primary;
    var base = GV.voiceLangBase(primary);
    return GV.voiceLangBase(lang) === base;
  }

  function compareVoices(left, right, primary) {
    var leftGoogle = GV.isGoogleUsEnglish(left) ? 0 : 1;
    var rightGoogle = GV.isGoogleUsEnglish(right) ? 0 : 1;
    if (leftGoogle !== rightGoogle) return leftGoogle - rightGoogle;
    var leftExact = GV.normalizeVoiceLang(left.lang) === primary ? 0 : 1;
    var rightExact = GV.normalizeVoiceLang(right.lang) === primary ? 0 : 1;
    if (leftExact !== rightExact) return leftExact - rightExact;
    var leftNatural = GV.isNaturalVoice(left) ? 0 : 1;
    var rightNatural = GV.isNaturalVoice(right) ? 0 : 1;
    if (leftNatural !== rightNatural) return leftNatural - rightNatural;
    return String(left.name || "").localeCompare(String(right.name || ""), undefined, { sensitivity: "base" });
  }

  // Returns groups for <optgroup>. The selected voice stays in the list even
  // when it sits outside the current language filter.
  GV.prepareVoiceList = function prepareVoiceList(voices, options) {
    options = options || {};
    var languages = options.languages && options.languages.length ? options.languages : GV.userVoiceLanguages();
    var primary = GV.normalizeVoiceLang(languages[0] || "en-us");
    var mode = options.mode || GV.voiceFilterMode(options);
    var selected = String(options.selectedURI || "");
    var list = [];
    var seen = {};
    var i;
    for (i = 0; i < (voices || []).length; i++) {
      var voice = voices[i];
      if (!voice || !voice.voiceURI || seen[voice.voiceURI]) continue;
      seen[voice.voiceURI] = true;
      list.push(voice);
    }
    var visible = [];
    var selectedVoice = null;
    for (i = 0; i < list.length; i++) {
      if (list[i].voiceURI === selected) selectedVoice = list[i];
      if (matchesFilter(list[i], mode, languages)) visible.push(list[i]);
    }
    if (selectedVoice && visible.indexOf(selectedVoice) === -1) visible.push(selectedVoice);
    visible.sort(function (a, b) { return compareVoices(a, b, primary); });

    if (mode !== "all") {
      return [{ label: "", voices: visible }];
    }

    var groups = [];
    var byBase = {};
    for (i = 0; i < visible.length; i++) {
      var base = GV.voiceLangBase(visible[i].lang) || "other";
      if (!byBase[base]) {
        byBase[base] = { label: languageLabel(base), voices: [] };
        groups.push(byBase[base]);
      }
      byBase[base].voices.push(visible[i]);
    }
    var userBase = GV.voiceLangBase(primary);
    groups.sort(function (a, b) {
      var aUser = GV.voiceLangBase(a.voices[0] && a.voices[0].lang) === userBase ? 0 : 1;
      var bUser = GV.voiceLangBase(b.voices[0] && b.voices[0].lang) === userBase ? 0 : 1;
      if (aUser !== bUser) return aUser - bUser;
      return String(a.label).localeCompare(String(b.label), undefined, { sensitivity: "base" });
    });
    return groups;
  };
})(globalThis);
