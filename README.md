# AI Chat Voice Reader

[![Download the newest version](https://img.shields.io/badge/Download%20the%20newest%20version-brightgreen?style=for-the-badge)](https://github.com/chippybrown/grok-voice-reader-extension/releases/latest/download/Grok-Voice-Reader-Extension.zip)

That button is always the newest release. It follows [releases/latest](https://github.com/chippybrown/grok-voice-reader-extension/releases/latest), so it does not stay on an old version.

This add-on reads a new Grok or Gemini reply out loud. It works in Chrome, Edge, and Brave.

Version 0.5.1 reads both the older Grok Streamdown chat and the newer Grok Bot `sand-message` chat. If a page is supported and no replies are found, the on-page toolbar still appears.

## Install from the Chrome Web Store

[![Coming soon to the Chrome Web Store](https://img.shields.io/badge/Coming%20soon%20to%20the%20Chrome%20Web%20Store-brightgreen?style=for-the-badge)](#coming-soon)

<!-- TODO: replace the badge link above with the Chrome Web Store listing URL after it is approved. -->

<a id="coming-soon"></a>

**Chrome:** Coming soon to the Chrome Web Store. The badge above will open the listing after it is approved.

**Edge:** Open that same listing, turn on **Allow extensions from other stores**, then click **Add**.

**Brave:** Open that same listing and click **Add**.

## Install from GitHub

On Windows, run [Grok-Voice-Reader-Setup.exe](https://github.com/chippybrown/grok-voice-reader-extension/releases/latest/download/Grok-Voice-Reader-Setup.exe). It copies the add-on to `%LOCALAPPDATA%\Grok Voice Reader\extension`.

On Linux, run [Grok-Voice-Reader-x86_64.AppImage](https://github.com/chippybrown/grok-voice-reader-extension/releases/latest/download/Grok-Voice-Reader-x86_64.AppImage). It copies the add-on to `~/.local/share/grok-voice-reader/extension`.

Or download [Grok-Voice-Reader-Extension.zip](https://github.com/chippybrown/grok-voice-reader-extension/releases/latest/download/Grok-Voice-Reader-Extension.zip), unzip it, turn on **Developer mode**, click **Load unpacked**, and pick the folder.

Each of those links uses `releases/latest`. Refresh the Grok tab, then click the page once.

## Playing a reply

Only one reply is outlined. Play mode is green. Pause mode is light orange, including a new reply the outline moves to while paused. A **Play/Pause** button sits in the lower-right corner of that box. Hold the pointer on it to see Play or Pause.

Click a different reply to move the outline there and read that reply from the beginning. That turns Play on. The outline and the button leave every other reply.

Click the outlined reply, the corner button, or press **Alt+Shift+P** to pause or to continue. If you paused in the middle of that same reply, Play continues from that place.

Play stays on until you pause. While paused, a new reply gets the outline and stays quiet until you press Play.

The sentence being read is tinted yellow-green. If you scroll away, the page waits a few seconds before following it.

**Alt+Shift+P** plays or pauses. **Alt+Left** and **Alt+Right** go to the previous or next reply from the keyboard.

## Each bot

Click the AI Chat Voice Reader icon. The popup has a voice and an on or off switch for the bot you have open. **Voice for this bot** picks the voice. **Read this bot aloud** turns reading on or off for that bot. The voice lists start with your language. **Play** tries the selected voice. **Show all languages** shows the rest.

If the browser has few English voices, the popup offers free Piper voices. A voice downloads once and stays on this computer. It shows up in the same voice list.

Privacy policy: [PRIVACY.md](PRIVACY.md).
