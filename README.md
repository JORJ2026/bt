# Chalk Band

A web app that turns MIDI and Guitar Pro files into videos where **every track is drawn as its real instrument** — fretboards with the actual strings and frets, keyboards with the real keys, violin fingerings with a moving bow, trumpet and horn valves, sax and flute fingering charts, harmonica holes (blow/draw/bends), harp strings with pedals, a drum kit, a bandoneon button field and a scrolling score for choirs — animated in sync with the music, on a classroom blackboard or in 98 other looks. Export finished MP4 videos straight from the browser, one song or a whole folder.

Everything runs in the browser. Nothing is uploaded anywhere.

## Built-in library: 4,596 songs and lessons

Pick a collection under **Built-in library** and press **Add**. Each item is generated in the browser from its number (the same song every time), so the site stays small.

| Collection | 500 of | What varies |
|---|---|---|
| Andalusian cadence songs | i–♭VII–♭VI–V in 6 forms (classic, two chords a bar, sevenths, Phrygian, extended, lament bass) | 12 keys × 12 styles: rumba flamenca, sevillanas, surf, metal, bolero, tango, baroque chaconne, jazz waltz, pop ballad, mariachi, 12/8 blues rock, bossa |
| Blues progressions | 12-bar, quick change, ii–V turnaround, minor, 8-bar, 16-bar, jazz blues, stop-time | Chicago and Texas shuffle, slow 12/8, boogie-woogie, jump, Delta acoustic, funk, blues rock, rumba blues, jazz blues |
| Bluegrass progressions | I–IV–V breakdown, salty-dog changes, fiddle-tune A part, gospel, minor mountain, two-chord old-time | breakdown, fiddle tune, waltz, gospel, newgrass, flatpicking — banjo rolls, mandolin chop, boom-chuck guitar, fiddle |
| Jazz progressions | ii–V–I major and minor, I–vi–ii–V, iii–vi–ii–V, cycle of fourths, rhythm changes A and bridge, tritone sub, backdoor, Dorian vamp, minor swing | medium swing, bebop, ballad, bossa nova, jazz waltz, gypsy jazz, organ trio, fusion, Latin jazz |
| Rock, Pop, Funk & soul, Reggae & ska, Latin, Country, Gospel, Celtic & folk, Film & cinematic, Classical & baroque (50 each) | Common progressions of each style (I–V–vi–IV, Mixolydian I–bVII–IV, one-chord funk, ska I–V, montuno, train beat, canon…) | 41 band styles |
| Christmas carols (96) | 12 public-domain carols written out note by note (Jingle Bells, Silent Night, Joy to the World, We Wish You a Merry Christmas, Deck the Halls, Hark! The Herald Angels Sing, Good King Wenceslas, We Three Kings, What Child Is This, Auld Lang Syne, Carol of the Bells, O Come All Ye Faithful), harmonised automatically | 8 arrangements each: solo piano, music box, choir & organ, pop ballad, swing, bossa, bluegrass, rock (waltz-time carols: jazz waltz, bluegrass waltz, baroque, mariachi, sevillanas) |
| Melodic patterns through scales | 12 patterns (groups of 3 and 4, thirds, fourths, triads, sevenths, 1-3-2-4…) | 14 scales × 3 positions, up and down the box |
| Guitar scale lessons | 14 scales (pentatonics, blues, the modes, harmonic/melodic minor, Phrygian dominant…) | 12 keys × 3 positions (root on the 6th, 5th, 4th string). Up and down the box, groups of three, then 8 bars of phrases over a backing band |
| Guitar interval lessons | 12 intervals from minor 2nd to octave on three string pairs, plus the major scale in 2nds, 3rds, 4ths, 5ths, 6ths and octaves | melodic up, down, then together, over a drone |
| Guitar chord lessons | 14 chord types (major … dominant 9, augmented) | 12 roots × root on the 6th, 5th or 4th string; strum, arpeggio, then in a progression |

Scale and pattern lessons end with four **Your turn** bars: the band keeps playing, the shape stays lit, and you play. A scrolling **guitar tab** sits under the lesson guitar (or under every guitar: *Tracks → Guitar tab*). *Tracks → Include instruments* chooses which kinds of instruments appear and sound (guitars, basses, tab, keys, strings, winds, drums, voices). Lessons draw the whole shape on the fretboard (rings, roots double-ringed) and play it with exact strings and frets. **Export a reel of this collection** makes one video per collection: a title card, clips from across the collection, then a scrolling list of every title.

## Use it

1. Open the page (see *Publish on GitHub Pages* below, or run it locally).
2. Drop files or a whole folder on the left: `.mid`, `.gp3`, `.gp4`, `.gp5`, `.gp` (Guitar Pro 7/8). Recordings (`.mp3`, `.wav`, `.ogg`, `.m4a`, `.flac`) with the **same file name** as a song are picked up as its soundtrack automatically.
   - When a folder has the same song as MIDI **and** Guitar Pro (like `MIDI/001 Song.mid` + `Guitar Pro/001 Song.gp3` + `MP3/001 Song.mp3`), the app uses the MIDI's timing (tempo changes, ritardandos), the Guitar Pro file's exact string-and-fret fingering, and the recording as the sound.
3. Pick a song, press ▶ (or Space). Choose a **Look** at the top right.
4. **Sound** panel — choose the soundtrack:
   - the matched or added recording (with an offset slider to line it up),
   - **Built-in instruments** played from the notes, with the EasyMix Studio "make MIDI sound real" treatments (human timing/velocity/length, smoothing EQ, instrument body, human volume drift, a real room, ensemble width, analog drift, glue) and a *Human feel* amount,
   - a **SoundFont** (`.sf2`) you load, for sampled instruments,
   - or silent.
5. **Tracks** panel — change which instrument a track is drawn as, or hide it. A piano's left-hand track is joined to the right hand on one keyboard (second hand in a second colour).
6. **Arrange** (under the picture) — drag instruments to move them, drag a corner to resize. The arrangement is remembered for every song with the same band. *Reset layout* goes back to the automatic one.
7. **Video** panel — size, frame rate, quality, intro (the board draws itself). The default size, **Auto · ≤ 5 min each**, times your computer on the song first and picks the largest size and frame rate that will finish within five minutes. **Export this song**, **Export all listed songs** (respects the collection filter and search), or **Export a reel of this collection**.
   - In Chrome/Edge, *Export all* asks for a folder once and writes every MP4 into it. Elsewhere each video downloads in turn.
   - Videos longer than 15 minutes are streamed straight to disk in Chrome/Edge (you pick where to save first), so very long pieces don't fill memory.

### Browser support

MP4 export needs WebCodecs: current **Chrome, Edge, Opera** (desktop) and **Safari 17+** work best; Firefox support depends on its version. Sound is AAC where the browser can encode it, otherwise Opus. Preview works in every modern browser.

## Instruments and what is accurate

| Drawn as | Used for | Detail |
|---|---|---|
| Guitar family | nylon/classical, steel, electric, archtop, resonator (dobro), mandolin, 5-string banjo, ukulele, guitarrón | real fret spacing (12th root of 2), any tuning and string count (7-string, drop D, half-step, B♭…) from the Guitar Pro file, finger on the fret, vibrating string to the bridge, bends, dead notes, open strings |
| Bass | 4/5/6-string electric, fretless | same; low B added automatically if a MIDI part goes below E |
| Bowed strings | violin, fiddle, viola, cello, double bass (arco or pizz.), string section | finger positions on a fretless fingerboard, string chosen by a fingering solver, the bow changes direction note by note and crosses strings |
| Keyboards | grand/upright piano, electric piano, drawbar organ, harpsichord (reversed key colours), synths | real key layout and range; two hands in two colours |
| Mallets | glockenspiel, vibraphone, marimba, xylophone | bars in two rows |
| Harp | concert pedal harp, 47 strings | C strings red, F strings blue; seven pedals follow the spelled notes (key-aware) |
| Drums | GM drum map | kick, snare, toms, hi-hat (open/closed/pedal), crash, ride, bell, china, splash, plus pads for any percussion used |
| Trumpet / flugelhorn | B♭ | standard valve fingering for every note (written pitch) |
| Horn, tuba | horn in F, tuba in B♭ | valve fingering from the instrument's harmonic series |
| Trombone | tenor | slide positions 1–7 |
| Flute, piccolo | Boehm system | key chart for every note C4–A6 |
| Saxophones | soprano, alto, tenor, baritone | full fingering chart incl. octave, palm and side keys (written pitch) |
| Harmonica | 10-hole diatonic, Richter | harp key chosen to fit the part; blow/draw and bends |
| Bandoneon / accordion | chromatic C-system buttons | button per pitch, breathing bellows |
| Score | choir, voices and anything else | scrolling grand staff with correctly spelled notes |

**Version 2.0** — 118 upgrades, 10 new song categories, a Board panel that configures everything on the board, and easier-to-read text. See [UPGRADES.md](UPGRADES.md).

## Looks

All 99 styles of the [Lemo-Opuscar](https://github.com/lemomo-ai/lemo-opuscar) library can be chosen. **Chalkboard** is a port of that style's slate, wood frame, chalk tray, chalk colours and the slate's grain that decides where chalk sticks. The other 98 are built from each style's published colour rules and medium (paper and ink, phosphor glow, risograph misregistration, halftone, engraving lines, pixels, 1-bit dither, film flicker, CRT scanlines…): faithful palettes and materials, not the full film engines of each style. Adding a look is one line in `js/styles/library.js`.

## Publish on GitHub Pages

1. Put these files at the root of a repository (keep the folders).
2. On GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, branch `main`, folder `/ (root)`. Save.
3. The page appears at `https://<user>.github.io/<repository>/` after a minute.

No build step. The only things loaded from the internet are Google Fonts for the looks; everything else (including the MP4 muxer) is in the repository.

### Run locally

Any static server works, e.g. `python3 -m http.server` in this folder, then open `http://localhost:8000`. (Opening `index.html` directly from disk does not work because browsers block JavaScript modules on `file://`.)

## Files

```
index.html            the app
css/app.css           its look
js/main.js            interface, preview, arrange editor, export queue
js/engine.js          the board: instruments, automatic layout, intro, frames
js/instruments.js     instrument detection, fingering and drawing
js/theory.js          key, note spelling, string/fret solver, valve fingering
js/pen.js             hand-drawn strokes
js/audio.js           built-in sound engine, realism chain, SoundFont player
js/export.js          WebCodecs → MP4
js/songs.js           import, matching files by name, MIDI + Guitar Pro merge, library entries
js/gen/band.js        arranger: chord shapes, melody, comping, bass lines, drum grids
js/gen/progressions.js  Andalusian, blues, bluegrass and jazz collections
js/gen/lessons.js     scale, pattern, interval and chord lessons
js/gen/carols.js      Christmas carols
js/reel.js            collection reels
js/parse-midi.js      Standard MIDI Files
js/parse-gp.js        Guitar Pro 3/4/5
js/parse-gpif.js      Guitar Pro 7/8 (.gp)
js/styles/            Chalkboard + the style library
vendor/mp4-muxer.mjs  MP4 muxer (MIT, Vanilagy)
```

## Credits

- Looks after the Lemo-Opuscar style library by Lemomo / LemoLab (code MIT; style names theirs). Chalkboard slate, frame, chalk and grain ported from its Chalkboard style.
- "Make MIDI sound real" treatment and instrument models after EasyMix Studio by Jack Orville Rose Jr.
- [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) by Vanilagy (MIT), in `vendor/`.
- Guitar Pro format knowledge from the PyGuitarPro and alphaTab projects (re-written here).
- Fonts from Google Fonts (SIL Open Font License).
