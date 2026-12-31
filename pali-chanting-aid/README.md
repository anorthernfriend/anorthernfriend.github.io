# Akaliko — Pāli Chanting Aid (Project 02)

Offline-first Pāli reading and pitch-confidence chanting companion, branched out on `feat/pali-chanting-aid`.

## Structure
- `index-pali-chanting-aid.html` — Main offline PWA shell (`connect-src 'none'`).
- `styles.css` — Zen Inkstone (`zenSuzuri`) & Zen Washi (`zenWashi`) themes, 5-band `±2` pitch horizon, and syllable-level inflection styling.
- `chants-data.js` — Structured chant stanzas with syllable-level underline/macron/colon markers.
- `app.js` — Web Audio YIN pitch detection, baseline tone synthesis (`A2` / `A3` and lower), `fadeOutBells`, `HomeostasisController`, `Catch Leader`, `Follow: Voice`, and local familiarity marks.
- `manifest.webmanifest`, `icon.svg`, `sw.js` — Installable offline PWA assets.

## Local Preview
Serve `pali-chanting-aid/` over `localhost` (required for microphone access and Service Worker registration):

```powershell
python -m http.server 8092 --directory pali-chanting-aid
```

Then open `http://localhost:8092/index-pali-chanting-aid.html`.
