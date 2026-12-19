# TankTrouble Classic

An unofficial WebAssembly port of TankTrouble Classic, with solo play against
Laika and local multiplayer for two or three players.

## Play

Open **`dist/index.html`** after building, or serve the contents of `dist/`
on a static HTTPS host such as GitHub Pages. The engine runs in the browser.

On the first visit, follow the instructions in the game area for each missing
file. Download the file from [TankTrouble Classic](https://classic.tanktrouble.com/),
then select it in the page or drop it onto the setup panel. If the browser
opens a new tab, use **Save link as…** on the download link. You can also
select an existing copy. You don't need Flash or a browser extension.

The engine expects `TankTrouble_v4.03.swf`, `GameTank.swf`, `Tank.swf`,
`Crate.swf` and `Laika.swf`. It checks the size and SHA-256 fingerprint of
each file before use. Renamed files work. Other versions will be rejected.
All files stay on your device. The page saves verified files in IndexedDB
and checks them again on each visit. Clearing site data, switching browsers
or using a different site may require setup again. If storage is unavailable,
you can play for the current visit.

Player one uses **E S D F** to move and **Q** to fire. Player two uses the **arrow
keys** and **M**. The third player uses the **mouse** and **click**. Solo mode
uses the arrow keys and M. Choose a mode and press each player's fire control
to join. The gear opens settings; the speaker toggles sound. Settings reset
when the page reloads.

The build contains engine code and the page layout. It reads the artwork,
font, sounds and animation frames from the selected files in memory without
running ActionScript. The browser requests the favicon and navigation images
directly from the Classic site. Sound decoding starts on first interaction.
The GitHub link opens this repository for source and creator credits.

## Fixes and differences

Testing the Classic game with a few Flash emulator extensions, I found that
Laika stayed still instead of moving. This port restores a moving computer
opponent for solo play.

Those emulator runs also showed a thin grid across the arena. I do not remember
that grid in the original game, so it was removed here; the actual maze walls
remain.

## Build and test

Install Node.js 20 or newer, Clang and LLVM lld. Build and test the engine with

```sh
npm ci
npm run build
npm test
```

Set `CLANG` and `WASM_LD` if the compiler and WebAssembly linker are not on PATH.
For browser checks, install Chromium once with `npx playwright install chromium`,
then run `npm run test:browser`. This checks setup and invalid files for both
direct HTML opening and static hosting under a repository subpath. For the
full import, storage recovery, gameplay, audio and layout checks, point the
tests at a separate local folder containing the five files with their
original names. The tests never download the movies.

```sh
CLASSIC_SWF_DIR=/path/to/local/files npm run test:browser
```

Keep downloaded files outside the repository. If the original site changes
a movie, verify compatibility of its symbols, frames and sound formats before
updating the expected fingerprint in `src/web/setup.js`.

## Source layout

- `src/engine/` contains the C simulation and geometry.
- `src/runtime/` decodes the verified Flash data.
- `src/web/` handles setup, input, rendering and audio.
- `scripts/` builds the single HTML file in `dist/`.
- `tests/` contains the engine and browser checks.

## Credits and license

Original game © 2007 Sublab Games, Mads Purup and the TankTrouble contributors.
This port is unofficial and is not affiliated with or endorsed by the creators.
The artwork, audio, characters, fonts and name belong to their original rights
holders, including contributor Brian B. Christensen.

**I do not own TankTrouble or any of its content.** All credit and ownership
belong to the original creators and respective rights holders. This repository
claims no ownership and grants no license to the original material. See
[LICENSE](LICENSE) and [NOTICE](NOTICE).

If you believe this repository infringes your intellectual property, contact me on
[LinkedIn](https://www.linkedin.com/in/nlevi-dev), by [email](mailto:nagyleventezsolt@gmail.com), or [open a GitHub issue](https://github.com/nlevi-dev/TankTrouble/issues/new).
