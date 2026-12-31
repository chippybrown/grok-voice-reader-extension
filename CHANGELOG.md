# Changelog

## 0.5.3

- Grok Bot chats that show a typing or thinking placeholder, such as "Gideon is typing", no longer stall the reader or get spoken. The real reply is read once after it settles.
- A reply whose text merely mentions typing in a longer sentence is still read.
- A finished reply is picked up as soon as `aria-busy` clears, without waiting for the 1 s backup scan.

## 0.5.1

- Reads Grok Bot chats that use the newer `sand-message` layout, including pages that no longer use Streamdown paragraphs.
- Reply detection is layered: Streamdown, then sand-message, then `p[dir=auto]` bubbles, then ARIA or repeated-turn fallbacks. A class rename is less likely to hide every reply.
- User turns are recognized from several signals, including a short "You" label. Action cards and widgets in a reply are not spoken.
- The on-page toolbar still appears on a supported chat page when no replies are found, so a layout miss is visible.
- Gemini, the older Grok Streamdown layout, and cursor.com stay on the same detection path as before.

## 0.5.0

- Gemini chat reading, and the AI Chat Voice Reader name.
