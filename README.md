# Exedra

[**Enter the library**](https://exedra.chestnykh.net/) · [Just the typewriter](https://exedra.chestnykh.net/?mode=lite) · [Exedra Classic](https://exedra.chestnykh.net/classic/)

A reading room in your browser. Take a seat by the window, put a sheet of paper in the typewriter and start a letter. When you want a break, bring a book to the stand or go downstairs for a silent film.

[![A vintage typewriter and green glass lamp on the gallery, with a snowy village beyond the windows](media/desk.jpg)](https://exedra.chestnykh.net/)

## At the desk

**Write.** Click the typewriter and use your keyboard. Choose ivory, cotton, linen or kraft paper. Adjust the ribbon ink, take a page out of the carriage and file it in a folder. You can export the finished pages as a PDF.

**Read.** Bring in a PDF of your own. It becomes a bound volume you can pick up, put on the stand, leaf through and annotate in pencil or highlighter. Keep a book in a drawer until you want it again.

**Watch.** Downstairs, choose a film from the silent cinema collection or play a local video on the projector.

| [At the typewriter](https://exedra.chestnykh.net/?mode=full&view=type) | [The screening room](https://exedra.chestnykh.net/?mode=full&view=nook) |
| --- | --- |
| ![Keys, ink ribbon and a blank sheet under the desk lamp](media/typewriter.jpg) | ![A projector screen between two vintage film posters](media/film-corner.jpg) |

## Outside the windows

The first visit opens in winter. Choose a landscape in **Room decor** and the browser will remember it. These previews leave your saved choice alone.

[Snow in the Alps](https://exedra.chestnykh.net/?mode=full&view=window&vista=winter&weather=blizzard&time=14:00) · [Spring on the river](https://exedra.chestnykh.net/?mode=full&view=window&vista=spring&time=10:00) · [Autumn rain](https://exedra.chestnykh.net/?mode=full&view=window&vista=autumn&weather=rain&time=16:00) · [The Italian lake](https://exedra.chestnykh.net/?mode=full&view=window&vista=lake&time=17:00)

Clouds cross the skylights and the light follows your local clock. Set the time in the lighting panel, or [watch a whole day pass in 144 seconds](https://exedra.chestnykh.net/?mode=full&view=window&vista=winter&date=2026-03-20&time=03:00&speed=600).

[![The reading gallery beneath the frescoed skylight vault at winter dusk](media/hall.jpg)](https://exedra.chestnykh.net/?mode=full&view=hall)

## Finding your way

Use **↑** and **↓** to walk forward and back. Drag to turn, or hold **Shift** with the left and right arrow keys. Use the view buttons to go straight to the desk, a book or the projector. Open **?** for the guide.

Phones open the 3D hall with a reduced rendering budget. Swipe to turn, then hold a direction arrow to walk. Tap the typewriter to open the phone keyboard. The back arrow leaves the sheet in place, and the check mark takes it out. Tap **…** for more controls. Tap **Typewriter only** for the lightweight desk or **3D hall** to return. The lightweight desk keeps its own draft. Data saver, very limited hardware or missing WebGL 2 can start you at the lightweight desk.

The 3D room uses WebGL 2. Auto adjusts the resolution, shadows and weather effects when the frame rate drops. Economy and Maximum let you choose a fixed level. The [lightweight typewriter](https://exedra.chestnykh.net/?mode=lite) also works without WebGL.

## Keeping your work

Your desk, books and drafts live in this browser on this device. Export your desk before clearing browser data or moving to another computer. Importing a desk replaces the one you have open, so export the destination desk first if you want to keep it.

In the 3D room, **Room decor** also offers up to eight local text snapshots. Download one as a TXT file without changing the desk. These snapshots share the browser's storage and disappear if you clear site data. Keep a ZIP file outside the browser for a full backup, including books. If saving fails or another tab changes the desk, download your current text before reloading.

The [original library](https://exedra.chestnykh.net/classic/) has its own storage. If you used Exedra before the redesign, your existing desk stays at the [main address](https://exedra.chestnykh.net/).

## Run locally

```sh
git clone https://github.com/CorazonCruzo/exedra.git
cd exedra
python3 -B tools/serve.py 5240
```

Open [localhost on port 5240](http://127.0.0.1:5240/). The app uses native JavaScript modules and libraries in `vendor/`. There is no build step.

- [The gallery](src/loggia.js), [botany](src/botany.js) and [the screening room](src/lounge.js) are built with Three.js.
- [The landscape](src/vista.js) and [weather](src/weather.js) keep the windows in motion while the rest of the room is still.
- [The typewriter](src/typewriter.js) keeps a full-resolution page and updates only the area struck by each key, while [page physics](src/leaf.js) handles realistic leaf turns.
- Run `node --test tools/*.test.mjs` to run the full test suite and `node tools/i18n/check.mjs en ru es de fr pt ja zh el` to check translations.

## License

© 2026 Anastasiia Chestnykh.

- **Code** (`index.html`, `src/`, `tools/`) — [GNU AGPL-3.0-or-later](LICENSE): you may use, change and share it, but anything built on it must stay open under the same license.
- **The author's own texts and design** — [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- **Third-party models, photos, textures, sounds and films** keep their own licenses (CC0, CC BY, CC BY-SA, public domain) — attribution in [CREDITS.en.md](CREDITS.en.md) ([на русском](CREDITS.md)).
- **Libraries in `vendor/`** — under their own licenses: three.js (MIT), pdf.js (Apache-2.0), MuPDF (AGPL-3.0-or-later, Artifex), FFmpeg via libav.js (LGPL-2.1-or-later). Fonts — SIL Open Font License.

## Contact

Made by **Anastasiia Chestnykh** — [chestnykh.net](https://chestnykh.net/) · [exedra@chestnykh.net](mailto:exedra@chestnykh.net) · [GitHub](https://github.com/CorazonCruzo).
If you like Exedra, a ⭐ on GitHub means a lot.
