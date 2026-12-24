# Changelog

## 0.5.2

- The voice lists show the user's language by default, with the exact locale first. Other languages stay hidden until **Show all languages** is turned on.
- A compact language filter can show one locale, every voice in that language, or every language. The current voice stays in the list even when it sits outside the filter.
- Natural and Online voices are listed first. A Play button next to each voice picker speaks a short sample.
- If no voice is saved, or the saved voice is missing, the default is Google US English. That voice is pinned to the top of the list when it is present. A saved voice that is still available is left unchanged.
- The popup keeps the saved default and per-bot voices selected even when Edge has not loaded `speechSynthesis.getVoices()` yet. A missing voice list no longer resets the dropdown to Browser default.
- Self-learning and teach-me are not part of this version.

## 0.5.1

- Reads Grok Bot chats that use the newer `sand-message` layout, including pages that no longer use Streamdown paragraphs.
- Reply detection is layered: Streamdown, then sand-message, then `p[dir=auto]` bubbles, then ARIA or repeated-turn fallbacks. A class rename is less likely to hide every reply.
- User turns are recognized from several signals, including a short "You" label. Action cards and widgets in a reply are not spoken.
- The on-page toolbar still appears on a supported chat page when no replies are found, so a layout miss is visible.
- Gemini, the older Grok Streamdown layout, and cursor.com stay on the same detection path as before.

## 0.5.0

- Gemini chat reading, and the AI Chat Voice Reader name.
