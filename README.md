# Sky Engine

A living sky Chrome New Tab extension with real-time day and night cycles, animated clouds, flocking birds, a digital clock, and a Spotlight command bar.

## Install in Chrome

1. Install dependencies and build the extension:

   ```bash
   npm install
   npm run build
   ```

2. Open `chrome://extensions` in Chrome, Edge, or Brave.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `dist` folder.
5. Open a new tab to use it.

## Development

```bash
npm run dev      # Start local dev server
npm test         # Run Spotlight unit tests
npm run build    # Type-check and build dist/
```

## Controls

- **Any letter or number**: Open Spotlight search with that character
- **`Ctrl+K` / `Cmd+K`**: Open Spotlight search
- **`/`**: Open Spotlight in command mode
- **`Tab`**: Autocomplete the highlighted command
- **`Up` / `Down`**: Move through suggestions
- **`Enter`**: Run command, calculate, or search (`Ctrl+Enter` opens in a new tab)
- **`Esc`**: Close Spotlight or Settings
- **Hover top-right corner**: Show Search, Fullscreen, and Settings buttons

## Spotlight Commands

- **Search & AI**: `g <query>`, `yt <query>`, `gpt <prompt>`, `claude <prompt>`, `rd <subreddit|query>`, `gh <query>`, `wiki <query>`, `x <query>`, `maps <place>`, `npm <pkg>`
- **Quick launch**: `mail [query]`, `drive [query]`, `cal`, `keep`, `music [query]`, `news`, `docs`, `sheets`
- **Sky controls**: `clouds [on|off]`, `birds [on|off]`, `intensity [1|2|3]`, `clock [on|off]`, `hud [on|off]`, `eggs [on|off]`, `timesky [on|off]`, `time [hour|reset]`, `settings`, `reset`
- **Actions**: `time`, `date`, `fs`, `meteor`, `timelapse`, `wish`, `burst`, `clear`, `help` (or `?`)
- **Calculator & URLs**: Type math expressions (such as `2+3*4` or `sqrt(144)`) or domains (`github.com`, `localhost:3000`).
- **Custom aliases**: Add your own shortcuts in Settings (supports `%s` for search queries).

## Easter Eggs

When Easter Eggs are enabled in Settings:

- Double-click empty sky for a shooting star.
- Click the sun or moon for a greeting.
- Click a hidden random cloud to reveal a rainbow.
- Enter the Konami code (`Up Up Down Down Left Right Left Right B A`) for a meteor shower.
