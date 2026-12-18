// Four song collections of 500 each, generated from chord progressions and band styles:
// Andalusian cadence, blues, bluegrass and jazz. Every song is built on demand from its number (same song every time).
import { Song, rng, pick, melody, comp, bass, drumBar, fill, chordName, NOTE, QUAL } from './band.js';

// ───────── roman numerals → chords
const DEG = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 };
export function parseRoman(tok, tonic) {
  const m = tok.match(/^([b#]?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(maj7|mM7|m7b5|ø7|o7|sus4|m6|7|6|9)?(?:\/([b#]?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i))?$/);
  if (!m) throw new Error('bad chord ' + tok);
  const acc = m[1] === 'b' ? -1 : m[1] === '#' ? 1 : 0, lower = m[2] === m[2].toLowerCase(), root = tonic + DEG[m[2].toUpperCase()] + acc;
  let q = lower ? 'm' : 'M'; const sfx = m[3];
  if (sfx === '7') q = lower ? 'm7' : '7'; else if (sfx === 'maj7') q = 'maj7'; else if (sfx === 'ø7' || sfx === 'm7b5') q = 'm7b5'; else if (sfx === 'o7') q = 'dim';
  else if (sfx === '6') q = lower ? 'm6' : '6'; else if (sfx === 'm6') q = 'm6'; else if (sfx === '9') q = '9'; else if (sfx === 'sus4') q = 'sus4'; else if (sfx === 'mM7') q = 'mM7';
  const c = { root: ((root % 12) + 12) % 12, q }; if (m[5]) c.bass = (((tonic + DEG[m[5].toUpperCase()] + (m[4] === 'b' ? -1 : m[4] === '#' ? 1 : 0)) % 12) + 12) % 12;
  return c;
}
// "i bVII | bVI V" → per-bar chord lists
const bars = s => s.split('|').map(b => b.trim().split(/\s+/).filter(Boolean));

// ───────── instruments (GM program, app instrument is guessed from the name)
const I = { nylon: ['Nylon Guitar', 24], flamenco: ['Flamenco Guitar', 24], steel: ['Acoustic Guitar', 25], jazzgtr: ['Jazz Guitar', 26], clean: ['Clean Guitar', 27], drive: ['Lead Guitar', 29], dist: ['Rhythm Guitar', 30], distLead: ['Lead Guitar', 30],
  surf: ['Surf Guitar', 27], bass: ['Bass', 33], upright: ['Upright Bass', 32], dbass: ['Double Bass', 43], piano: ['Piano', 0], rhodes: ['Rhodes', 4], organ: ['Organ', 16], harpsi: ['Harpsichord', 6],
  violin: ['Violin', 40], fiddle: ['Fiddle', 110], cello: ['Cello', 42], strings: ['Strings', 48], trumpet: ['Trumpet', 56], mtrumpet: ['Muted Trumpet', 59], tsax: ['Tenor Sax', 66], asax: ['Alto Sax', 65], bsax: ['Baritone Sax', 67],
  flute: ['Flute', 73], celesta: ['Celesta', 8], harp: ['Harp', 46], choir: ['Choir', 52], churchorgan: ['Church Organ', 19], bandoneon: ['Bandoneon', 21], harmonica: ['Harmonica', 22], banjo: ['Banjo', 105], mandolin: ['Mandolin', 25], dobro: ['Dobro', 26], vibes: ['Vibraphone', 11], horns: ['Horns', 61], trombone: ['Trombone', 57], guitarron: ['Guitarron', 32], clarinet: ['Clarinet', 71] };

// ───────── drum grids
const G = {
  rock: { 36: 'x...x.x.x...x...', 38: '....x.......x...', 42: 'x.x.x.x.x.x.x.x.' },
  pop: { 36: 'x.......x.x.....', 38: '....x.......x...', 42: 'o.o.o.o.o.o.o.o.' },
  rumba: { 36: 'x.....x.x.....x.', 39: '....x.......x...', 42: 'x.oxx.oxx.oxx.ox' },
  surf: { 36: 'x.x...x.x.x...x.', 38: '....x.......x...', 42: 'x.x.x.x.x.x.x.x.' },
  metal: { 36: 'xxxxxxxxxxxxxxxx', 38: '....x.......x...', 52: 'x...............', 42: '..x...x...x...x.' },
  bolero: { 36: 'x.......x.......', 37: '...x..x....x..x.', 60: 'x.x.x.x.x.x.x.x.', 70: 'oooooooooooooooo' },
  tango: { 36: 'x...o...x...o...', 37: '..........x.....' },
  pop34: { 36: 'x.....', 38: '..o.o.', 42: 'x.x.x.' },
  sevillanas: { 85: 'xxx.x.', 39: 'x.x.x.', 36: 'x.....' },
  jazzwaltz: { 51: 'x..xx.', 44: '..x.x.', 36: 'g.....', 38: '...g..' },
  mariachi: { 36: 'x.....', 38: '..o.o.' },
  shuffle: { 36: 'x.....x.....', 38: '...x.....x..', 42: 'x.xx.xx.xx.x' },
  slow128: { 36: 'x.....x..x..', 38: '...x.....x..', 42: 'xxxxxxxxxxxx' },
  boogie: { 36: 'x..x..x..x..', 38: '...x.....x..', 51: 'x.xx.xx.xx.x' },
  funk: { 36: 'x..x..x...x..x..', 38: '....x..g.g..x..g', 42: 'xoxoxoxoxoxoxoxo' },
  swing: { 51: 'x..x.xx..x.x', 44: '...x.....x..', 36: 'g.....g.....', 38: '........g...' },
  bossa: { 36: 'x..xx..xx..xx..x', 37: 'x..x..x...x..x..', 42: 'xxxxxxxxxxxxxxxx' },
  ballad: { 51: 'o..o..o..o..', 44: '...o.....o..', 36: 'g...........' },
  bebop: { 51: 'x..x.xx..x.x', 44: '...x.....x..', 38: '..g....g..g.', 36: 'g.........g.' },
  latinjazz: { 36: 'x..x..x.x..x..x.', 37: '..x..x...x..x...', 51: 'x.x.x.x.x.x.x.x.' },
  twobeat: { 36: 'x...x...', 38: '..x...x.' },
  train: { 38: 'xooxxooxxooxxoox', 36: 'x.......x.......' },
  rumbablues: { 36: 'x.....x.x.......', 37: '....x.......x...', 42: 'x.x.x.x.x.x.x.x.' },
};

// ───────── styles: meter, tempo, the band and how each part plays
// parts: [instrument, role, kind, options]; role: lead | solo | comp | bass
const STY = {
  // Andalusian cadence
  rumba: { name: 'Rumba flamenca', meter: [4, 4], bpm: [100, 126], drums: 'rumba', parts: [['violin', 'lead'], ['flamenco', 'comp', 'strum', { pattern: [[0, 'D', 1], [.5, 'U', .6], [1, 'D', .9], [1.5, 'U', .7], [2, 'D', 1], [2.5, 'U', .6], [3, 'D', .9], [3.5, 'U', .7]] }], ['nylon', 'solo'], ['bass', 'bass', 'rumba']] },
  sevillanas: { name: 'Sevillanas', meter: [3, 4], bpm: [150, 176], drums: 'sevillanas', parts: [['nylon', 'lead'], ['flamenco', 'comp', 'strum', { pattern: [[0, 'D', 1], [1, 'D', .8], [1.5, 'U', .7], [2, 'D', .9]] }], ['bass', 'bass', 'waltz']] },
  surf: { name: 'Surf rock', meter: [4, 4], bpm: [150, 176], drums: 'surf', parts: [['surf', 'lead', null, { tremolo: true }], ['dist', 'comp', 'strum', { pattern: [[0, 'D', 1], [1, 'D', .8], [2, 'D', 1], [2.5, 'U', .7], [3, 'D', .9]] }], ['organ', 'comp', 'stabs'], ['bass', 'bass', 'eighths']] },
  metal: { name: 'Metal', meter: [4, 4], bpm: [104, 140], drums: 'metal', parts: [['distLead', 'lead'], ['dist', 'comp', 'power', { step: .25 }], ['bass', 'bass', 'eighths']] },
  bolero: { name: 'Bolero', meter: [4, 4], bpm: [80, 96], drums: 'bolero', parts: [['trumpet', 'lead'], ['nylon', 'comp', 'arp', { low: 48 }], ['strings', 'comp', 'pad'], ['upright', 'bass', 'root']] },
  tango: { name: 'Tango', meter: [4, 4], bpm: [108, 124], drums: null, parts: [['bandoneon', 'lead'], ['violin', 'solo'], ['piano', 'comp', 'piano', { pattern: [[0, .4], [1, .4], [2, .4], [3, .4]] }], ['dbass', 'bass', 'tango']] },
  chaconne: { name: 'Baroque chaconne', meter: [3, 4], bpm: [72, 90], drums: null, parts: [['violin', 'lead'], ['harpsi', 'comp', 'arp', { low: 52, step: .5, pattern: [0, 1, 2, 3, 2, 1] }], ['cello', 'bass', 'lament', { low: 36 }]] },
  jazzwaltzA: { name: 'Jazz waltz', meter: [3, 4], bpm: [132, 160], drums: 'jazzwaltz', swing: .17, parts: [['asax', 'lead'], ['piano', 'comp', 'waltz'], ['upright', 'bass', 'waltz']] },
  popballad: { name: 'Pop ballad', meter: [4, 4], bpm: [70, 84], drums: 'pop', parts: [['flute', 'lead'], ['piano', 'comp', 'arp', { low: 52, step: .5, pattern: [0, 2, 3, 2, 1, 2, 3, 2] }], ['strings', 'comp', 'pad'], ['bass', 'bass', 'root']] },
  mariachi: { name: 'Mariachi', meter: [3, 4], bpm: [160, 190], drums: 'mariachi', parts: [['trumpet', 'lead'], ['violin', 'solo'], ['steel', 'comp', 'strum', { pattern: [[1, 'D', .9], [2, 'D', .9]] }], ['guitarron', 'bass', 'waltz']] },
  bluesrock: { name: 'Blues rock (12/8)', meter: [12, 8], bpm: [96, 114], drums: 'slow128', parts: [['drive', 'lead'], ['dist', 'comp', 'strum', { pattern: [[0, 'D', 1], [1.5, 'D', .8], [3, 'D', .9], [4.5, 'D', .8]] }], ['organ', 'comp', 'pad'], ['bass', 'bass', 'six8']] },
  bossaA: { name: 'Bossa', meter: [4, 4], bpm: [124, 140], drums: 'bossa', parts: [['tsax', 'lead'], ['nylon', 'comp', 'strum', { pattern: [[0, 'D', .9], [.75, 'D', .7], [1.5, 'D', .8], [2.5, 'D', .7], [3.25, 'D', .7]] }], ['bass', 'bass', 'bossa']] },
  // blues
  shuffleB: { name: 'Chicago shuffle', meter: [4, 4], bpm: [112, 132], swing: .17, drums: 'shuffle', parts: [['harmonica', 'lead'], ['drive', 'solo'], ['clean', 'comp', 'power', { step: .5 }], ['piano', 'comp', 'stabs'], ['bass', 'bass', 'boogie']] },
  texas: { name: 'Texas shuffle', meter: [4, 4], bpm: [118, 140], swing: .17, drums: 'shuffle', parts: [['drive', 'lead'], ['clean', 'comp', 'power', { step: .5 }], ['organ', 'comp', 'pad'], ['bass', 'bass', 'boogie']] },
  slowblues: { name: 'Slow blues (12/8)', meter: [12, 8], bpm: [84, 100], drums: 'slow128', parts: [['drive', 'lead'], ['piano', 'comp', 'arp', { low: 52, step: .5, pattern: [0, 1, 2, 3, 2, 1] }], ['organ', 'comp', 'pad'], ['bass', 'bass', 'six8']] },
  boogieB: { name: 'Boogie-woogie', meter: [4, 4], bpm: [140, 168], swing: .17, drums: 'boogie', parts: [['piano', 'lead'], ['tsax', 'solo'], ['upright', 'bass', 'boogie']] },
  jump: { name: 'Jump blues', meter: [4, 4], bpm: [150, 180], swing: .17, drums: 'swing', parts: [['tsax', 'lead'], ['trumpet', 'solo'], ['horns', 'comp', 'stabs'], ['piano', 'comp', 'charleston'], ['upright', 'bass', 'walk']] },
  delta: { name: 'Delta acoustic', meter: [4, 4], bpm: [84, 104], swing: .17, drums: null, parts: [['harmonica', 'lead'], ['steel', 'comp', 'strum', { pattern: [[0, 'D', 1], [1, 'D', .8], [2, 'D', 1], [3, 'D', .8]] }], ['upright', 'bass', 'root']] },
  funkB: { name: 'Funk blues', meter: [4, 4], bpm: [92, 108], drums: 'funk', parts: [['clean', 'lead'], ['tsax', 'solo'], ['rhodes', 'comp', 'stabs', { pattern: [[.75, .2], [1.5, .2], [2.75, .2], [3.5, .2]] }], ['bass', 'bass', 'funk']] },
  bluesrockB: { name: 'Blues rock', meter: [4, 4], bpm: [116, 138], drums: 'rock', parts: [['drive', 'lead'], ['dist', 'comp', 'power', { step: .5 }], ['organ', 'comp', 'pad'], ['bass', 'bass', 'eighths']] },
  rumbablues: { name: 'Rumba blues', meter: [4, 4], bpm: [100, 120], drums: 'rumbablues', parts: [['drive', 'lead'], ['clean', 'comp', 'strum', { pattern: [[0, 'D', 1], [1.5, 'D', .8], [2.5, 'U', .7], [3, 'D', .9]] }], ['piano', 'comp', 'stabs'], ['bass', 'bass', 'rumba']] },
  minorjazzB: { name: 'Jazz blues', meter: [4, 4], bpm: [120, 160], swing: .17, drums: 'swing', parts: [['tsax', 'lead'], ['jazzgtr', 'solo'], ['piano', 'comp', 'charleston'], ['upright', 'bass', 'walk']] },
  // bluegrass
  breakdown: { name: 'Breakdown', meter: [4, 4], bpm: [120, 150], drums: null, parts: [['banjo', 'comp', 'arp', { low: 55, step: .5, pattern: [0, 2, 4, 1, 3, 4, 0, 2] }], ['fiddle', 'lead'], ['mandolin', 'solo'], ['mandolin', 'comp', 'strumHigh', { pattern: [[1, 'D', .9], [3, 'D', .9]] }, 'Mandolin Chop'], ['steel', 'comp', 'strum', { pattern: [[1, 'D', .8], [3, 'D', .8]] }], ['upright', 'bass', 'root']] },
  fiddletune: { name: 'Fiddle tune', meter: [4, 4], bpm: [104, 128], drums: null, parts: [['fiddle', 'lead'], ['steel', 'solo'], ['banjo', 'comp', 'arp', { low: 55, step: .5, pattern: [0, 2, 4, 0, 2, 4, 0, 2] }], ['mandolin', 'comp', 'strumHigh', { pattern: [[1, 'D', .9], [3, 'D', .9]] }, 'Mandolin Chop'], ['upright', 'bass', 'root']] },
  bgwaltz: { name: 'Bluegrass waltz', meter: [3, 4], bpm: [96, 120], drums: null, parts: [['fiddle', 'lead'], ['dobro', 'solo'], ['steel', 'comp', 'strum', { pattern: [[1, 'D', .8], [2, 'D', .8]] }], ['upright', 'bass', 'waltz']] },
  gospel: { name: 'Bluegrass gospel', meter: [4, 4], bpm: [96, 116], drums: null, parts: [['mandolin', 'lead'], ['dobro', 'solo'], ['steel', 'comp', 'strum', { pattern: [[1, 'D', .8], [2, 'D', .7], [3, 'D', .8]] }], ['banjo', 'comp', 'arp', { low: 55, step: .5, pattern: [0, 1, 2, 0, 1, 2, 0, 1] }], ['upright', 'bass', 'root']] },
  newgrass: { name: 'Newgrass', meter: [4, 4], bpm: [110, 136], drums: 'twobeat', parts: [['mandolin', 'lead'], ['fiddle', 'solo'], ['banjo', 'comp', 'arp', { low: 55, step: .5, pattern: [0, 2, 4, 1, 3, 4, 0, 2] }], ['steel', 'comp', 'strum', { pattern: [[0, 'D', .9], [1, 'D', .8], [1.5, 'U', .6], [2, 'D', .9], [3, 'D', .8], [3.5, 'U', .6]] }], ['upright', 'bass', 'root']] },
  flatpick: { name: 'Flatpicking', meter: [4, 4], bpm: [116, 140], drums: null, parts: [['steel', 'lead'], ['mandolin', 'solo'], ['steel', 'comp', 'strum', { pattern: [[1, 'D', .8], [3, 'D', .8]] }, 'Rhythm Guitar'], ['banjo', 'comp', 'arp', { low: 55, step: .5, pattern: [0, 2, 4, 0, 2, 4, 0, 2] }], ['upright', 'bass', 'root']] },
  // carols
  musicbox: { name: 'Music box', meter: [4, 4], bpm: [84, 104], drums: null, parts: [['celesta', 'lead'], ['harp', 'comp', 'arp', { low: 48, step: .5, pattern: [0, 2, 4, 2, 1, 3, 4, 3] }], ['strings', 'comp', 'pad'], ['dbass', 'bass', 'root']] },
  choirorgan: { name: 'Choir & organ', meter: [4, 4], bpm: [72, 90], drums: null, parts: [['choir', 'lead'], ['churchorgan', 'comp', 'pad', { low: 52 }], ['dbass', 'bass', 'root', { low: 36 }]] },
  pianosolo: { name: 'Solo piano', meter: [4, 4], bpm: [76, 96], drums: null, parts: [['piano', 'lead'], ['piano', 'comp', 'arp', { low: 43, step: .5, pattern: [0, 2, 4, 2, 0, 2, 4, 2] }, 'Piano Left Hand']] },
  rockxmas: { name: 'Rock', meter: [4, 4], bpm: [120, 140], drums: 'rock', parts: [['drive', 'lead'], ['dist', 'comp', 'power', { step: .5 }], ['organ', 'comp', 'pad'], ['bass', 'bass', 'eighths']] },
  // jazz
  swingJ: { name: 'Medium swing', meter: [4, 4], bpm: [128, 168], swing: .17, drums: 'swing', parts: [['tsax', 'lead'], ['trumpet', 'solo'], ['piano', 'comp', 'charleston'], ['upright', 'bass', 'walk']] },
  bebop: { name: 'Bebop', meter: [4, 4], bpm: [190, 236], swing: .12, drums: 'bebop', parts: [['asax', 'lead'], ['trumpet', 'solo'], ['piano', 'comp', 'charleston'], ['upright', 'bass', 'walk']] },
  ballad: { name: 'Ballad', meter: [4, 4], bpm: [60, 76], drums: 'ballad', parts: [['tsax', 'lead'], ['piano', 'comp', 'arp', { low: 50, step: .5, pattern: [0, 2, 3, 4, 3, 2, 1, 2] }], ['upright', 'bass', 'root']] },
  bossaJ: { name: 'Bossa nova', meter: [4, 4], bpm: [124, 144], drums: 'bossa', parts: [['flute', 'lead'], ['nylon', 'comp', 'strum', { pattern: [[0, 'D', .9], [.75, 'D', .7], [1.5, 'D', .8], [2.5, 'D', .7], [3.25, 'D', .7]] }], ['bass', 'bass', 'bossa']] },
  jwaltz: { name: 'Jazz waltz', meter: [3, 4], bpm: [140, 170], swing: .15, drums: 'jazzwaltz', parts: [['vibes', 'lead'], ['piano', 'comp', 'waltz'], ['upright', 'bass', 'waltz']] },
  gypsy: { name: 'Gypsy jazz', meter: [4, 4], bpm: [170, 210], swing: .12, drums: null, parts: [['violin', 'lead'], ['jazzgtr', 'solo'], ['steel', 'comp', 'strum', { pattern: [[0, 'D', 1], [1, 'D', .8], [2, 'D', 1], [3, 'D', .8]] }, 'Rhythm Guitar'], ['upright', 'bass', 'root']] },
  organtrio: { name: 'Organ trio', meter: [4, 4], bpm: [120, 150], swing: .17, drums: 'swing', parts: [['jazzgtr', 'lead'], ['organ', 'comp', 'charleston', { low: 52 }], ['organ', 'bass', 'walk', {}, 'Organ Pedals']] },
  fusion: { name: 'Fusion', meter: [4, 4], bpm: [96, 116], drums: 'funk', parts: [['clean', 'lead'], ['rhodes', 'comp', 'pad', { low: 52 }], ['bass', 'bass', 'funk']] },
  latinJ: { name: 'Latin jazz', meter: [4, 4], bpm: [180, 210], drums: 'latinjazz', parts: [['trumpet', 'lead'], ['tsax', 'solo'], ['piano', 'comp', 'stabs', { pattern: [[0, .3], [1.5, .3], [2.5, .3], [3.5, .3]] }], ['bass', 'bass', 'bossa']] },
};

// ───────── progressions
const PROG = {
  andalusian: [
    ['Classic cadence', 'i | bVII | bVI | V'], ['Two chords a bar', 'i bVII | bVI V | i bVII | bVI V'], ['With sevenths', 'i7 | bVII | bVImaj7 | V7'],
    ['From the dominant (Phrygian)', 'V | bVI | bVII | bVI'], ['Extended', 'i | bVII | bVI | V | iv | i | bVI | V7'], ['Lament bass', 'i | v/bVII | iv/bVI | V'],
  ],
  blues: [
    ['12-bar blues', 'I7 | I7 | I7 | I7 | IV7 | IV7 | I7 | I7 | V7 | IV7 | I7 | V7'], ['Quick-change 12-bar', 'I7 | IV7 | I7 | I7 | IV7 | IV7 | I7 | I7 | V7 | IV7 | I7 | V7'],
    ['12-bar with ii–V turnaround', 'I7 | IV7 | I7 | I7 | IV7 | IV7 | I7 | vi7 | ii7 | V7 | I7 vi7 | ii7 V7'], ['Minor blues', 'i7 | i7 | i7 | i7 | iv7 | iv7 | i7 | i7 | bVI7 | V7 | i7 | V7'],
    ['8-bar blues', 'I7 | V7 | IV7 | IV7 | I7 | V7 | I7 IV7 | I7 V7'], ['16-bar blues', 'I7 | I7 | I7 | I7 | I7 | I7 | I7 | I7 | IV7 | IV7 | I7 | I7 | V7 | IV7 | I7 | V7'],
    ['Jazz blues', 'I7 | IV7 | I7 | v7 I7 | IV7 | #ivo7 | I7 | VI7 | ii7 | V7 | I7 VI7 | ii7 V7'], ['Stop-time blues', 'I7 | I7 | I7 | I7 | IV7 | IV7 | I7 | I7 | V7 | V7 | I7 | I7'],
  ],
  bluegrass: [
    ['I–IV–V breakdown', 'I | I | IV | I | I | I | V | V | I | I | IV | I | I | V | I | I'], ['Salty dog changes', 'I | I | VI7 | VI7 | II7 | II7 | V7 | V7 | I | I | VI7 | VI7 | II7 | V7 | I | I'],
    ['Fiddle tune A part', 'I | IV | I | V | I | IV | I V | I'], ['Gospel changes', 'I | I7 | IV | I | I | V | I | I'],
    ['Minor mountain', 'i | i | bVII | bVII | i | i | bVII | i'], ['Nine-pound changes', 'I | I | IV | I | I | V | I | I'], ['Old-time two-chord', 'I | I | V | V | I | I | V | I'],
  ],
  jazz: [
    ['Major ii–V–I', 'ii7 | V7 | Imaj7 | Imaj7'], ['Minor ii–V–i', 'iiø7 | V7 | i6 | i6'], ['I–vi–ii–V turnaround', 'Imaj7 vi7 | ii7 V7 | Imaj7 vi7 | ii7 V7'], ['iii–vi–ii–V', 'iii7 | vi7 | ii7 | V7 | Imaj7 | Imaj7'],
    ['Cycle of fourths (Autumn style)', 'ii7 | V7 | Imaj7 | IVmaj7 | viiø7 | III7 | vi7 | vi7'], ['Rhythm changes A', 'Imaj7 vi7 | ii7 V7 | iii7 VI7 | ii7 V7 | I7 | IV7 #ivo7 | Imaj7 vi7 | ii7 V7'],
    ['Rhythm changes bridge', 'III7 | III7 | VI7 | VI7 | II7 | II7 | V7 | V7'], ['Tritone substitution', 'ii7 | bII7 | Imaj7 | Imaj7'], ['Backdoor ii–V', 'iv7 | bVII7 | Imaj7 | Imaj7'],
    ['Modal (Dorian vamp)', 'i7 | i7 | i7 | i7 | bii7 | bii7 | i7 | i7'], ['Minor swing', 'i6 | i6 | iv6 | iv6 | V7 | V7 | i6 | i6'],
  ],
};
const KEYS = { andalusian: [9, 4, 2, 11, 7, 0, 5, 10, 3, 8, 1, 6], blues: [9, 4, 7, 2, 0, 10, 5, 3, 11, 6, 8, 1], bluegrass: [7, 9, 2, 0, 4, 10, 5, 11, 3, 8, 1, 6], jazz: [5, 10, 3, 0, 7, 8, 1, 2, 9, 4, 6, 11] };
const STYLES_OF = { andalusian: ['rumba', 'sevillanas', 'surf', 'metal', 'bolero', 'tango', 'chaconne', 'jazzwaltzA', 'popballad', 'mariachi', 'bluesrock', 'bossaA'],
  blues: ['shuffleB', 'texas', 'slowblues', 'boogieB', 'jump', 'delta', 'funkB', 'bluesrockB', 'rumbablues', 'minorjazzB'],
  bluegrass: ['breakdown', 'fiddletune', 'bgwaltz', 'gospel', 'newgrass', 'flatpick'],
  jazz: ['swingJ', 'bebop', 'ballad', 'bossaJ', 'jwaltz', 'gypsy', 'organtrio', 'fusion', 'latinJ'] };
const MINORISH = { andalusian: () => true, blues: p => /^Minor/.test(p), bluegrass: p => /^Minor/.test(p), jazz: p => /Minor|Modal/.test(p) };

const PLACE = ['Granada', 'Sevilla', 'Córdoba', 'Málaga', 'Cádiz', 'Ronda', 'Jerez', 'Almería', 'Triana', 'the Alhambra', 'Toledo', 'Huelva', 'Nerja', 'Jaén', 'Mijas', 'Úbeda'];
const NOUN = ['Moon', 'Rose', 'Fountain', 'Candle', 'Courtyard', 'Fan', 'Road', 'Heart', 'Lantern', 'Shawl', 'Bell', 'Window', 'Orange Tree', 'Wind', 'River', 'Dancer', 'Matador', 'Balcony', 'Olive Grove', 'Guitar', 'Night', 'Mirror', 'Veil', 'Well'];
const ADJ = ['Falling', 'Burning', 'Silver', 'Gypsy', 'Moorish', 'Midnight', 'Dark', 'Golden', 'Quiet', 'Old', 'Red', 'Lost', 'Distant', 'Hidden', 'Crimson', 'Last'];
const BLUES_N = ['Rain', 'Train', 'Highway', 'River', 'Crossroads', 'Porch', 'Whiskey', 'Moon', 'Delta', 'Levee', 'Night', 'Smoke', 'Cotton', 'Mojo', 'Bayou', 'Juke Joint', 'Dust', 'Midnight', 'Rooster', 'Lantern'];
const BLUES_A = ['Lowdown', 'Muddy', 'Rolling', 'Lonesome', 'Cold', 'Long', 'Hard', 'Blue', 'Midnight', 'Shaky', 'Crawling', 'Empty', 'Sweet', 'Southbound', 'Broken', 'Stormy'];
const GRASS_N = ['Holler', 'Ridge', 'Creek', 'Hollow', 'Mountain', 'Cabin', 'Mill', 'Pine', 'Valley', 'Bluebird', 'Fox', 'Rail', 'Breakdown', 'Ramble', 'Reel', 'Hoedown', 'Banks', 'Sparrow', 'Harvest', 'Moonshine'];
const GRASS_A = ['Kentucky', 'Clinch', 'Cumberland', 'Blue Ridge', 'Shady', 'Old', 'Lonesome', 'Little', 'Rocky', 'Whippoorwill', 'Smoky', 'High', 'Big', 'Sunny', 'Red Clay', 'Tennessee'];
const JAZZ_N = ['Blue', 'Avenue', 'Café', 'Corner', 'Lights', 'Steps', 'Skyline', 'Groove', 'Bounce', 'Strut', 'Changes', 'Riff', 'Serenade', 'Waltz', 'Hour', 'Swing', 'Line', 'Talk', 'Bop', 'Cool'];
const JAZZ_A = ['Late', 'Velvet', 'Uptown', 'Smoky', 'Indigo', 'Basement', 'Midtown', 'Rainy', 'Silver', 'Quiet', 'Lazy', 'Bright', 'Eastside', 'After-Hours', 'Neon', 'Autumn'];

export const PROG_COLLECTIONS = {
  andalusian: { name: 'Andalusian cadence songs', count: 500 },
  blues: { name: 'Blues progressions', count: 500 },
  bluegrass: { name: 'Bluegrass progressions', count: 500 },
  jazz: { name: 'Jazz progressions', count: 500 },
};
// catalog entry (cheap: no notes) for song n (0-based) of a collection
export function progEntry(col, n) {
  const ps = PROG[col], ss = STYLES_OF[col], ks = KEYS[col];
  const prog = ps[n % ps.length], style = ss[Math.floor(n / ps.length) % ss.length], key = ks[(n * 5 + Math.floor(n / (ps.length * ss.length))) % 12];
  const minor = MINORISH[col](prog[0]);
  const r = rng(n * 7919 + col.length * 131), num = String(n + 1).padStart(3, '0');
  const tName = col === 'andalusian' ? pick(r, [() => `The ${pick(r, NOUN)} of ${pick(r, PLACE)}`, () => `${pick(r, ADJ)} ${pick(r, NOUN)}`, () => `Four Steps Down to the ${pick(r, NOUN)}`, () => `${pick(r, PLACE)} ${pick(r, NOUN)}`])()
    : col === 'blues' ? pick(r, [() => `${pick(r, BLUES_A)} ${pick(r, BLUES_N)} Blues`, () => `${pick(r, BLUES_N)} ${pick(r, ['Shuffle', 'Stomp', 'Boogie', 'Moan', 'Ramble', 'Walk'])}`, () => `${pick(r, BLUES_A)} ${pick(r, BLUES_N)}`])()
    : col === 'bluegrass' ? pick(r, [() => `${pick(r, GRASS_A)} ${pick(r, GRASS_N)}`, () => `${pick(r, GRASS_N)} ${pick(r, ['Breakdown', 'Special', 'Reel', 'Rag', 'Stomp'])}`, () => `Down at ${pick(r, GRASS_A)} ${pick(r, GRASS_N)}`])()
    : pick(r, [() => `${pick(r, JAZZ_A)} ${pick(r, JAZZ_N)}`, () => `${pick(r, JAZZ_N)} for ${pick(r, ['Monk', 'Bird', 'Trane', 'Dizzy', 'Ella', 'Mingus', 'Bags', 'Wes', 'Django', 'Lady Day'])}`, () => `${pick(r, JAZZ_A)} ${pick(r, JAZZ_N)} ${pick(r, ['Blues', 'Waltz', 'Samba', 'Strut', 'Bop'])}`])();
  const keyName = NOTE[key] + (minor ? ' minor' : ' major');
  return { col, n, title: `${num} ${tName}`, sub: `${prog[0]} · ${STY[style].name} · ${keyName}`, key, minor, style, prog };
}
// sections: intro, head, solos, head, ending, sized so songs run about 1½–3 minutes
export function buildProg(e) {
  const st = STY[e.style], r = rng(e.n * 104729 + 17), bpm = Math.round(st.bpm[0] + r() * (st.bpm[1] - st.bpm[0]));
  const [num, den] = st.meter, tonic = e.key + (e.key < 4 ? 12 : 0);
  const S = new Song({ title: e.title, artist: `${PROG_COLLECTIONS[e.col].name} · ${st.name}`, bpm: den === 8 ? bpm * 1.5 : bpm, num, den, tonic: e.key, minor: e.minor, subtitle: e.sub });
  if (st.swing) S.swing = st.swing;
  const P = bars(e.prog[1]).map(b => b.map(t => parseRoman(t, e.key)));
  const loop = P.length, reps = Math.max(1, Math.round(16 / loop));        // a "chorus" is the progression played to ~16 bars (12 for a blues)
  const chorus = e.col === 'blues' ? 1 : reps;
  const plan = [['intro', loop <= 4 ? 1 : 0.5], ['head', chorus], ['solo', chorus], ['solo2', e.col === 'jazz' || e.col === 'blues' ? chorus : 0], ['head', chorus], ['outro', loop <= 4 ? 1 : 0.5]];
  const barsList = [];
  for (const [sec, times] of plan) { const n = Math.round(times * loop); for (let k = 0; k < n; k++) barsList.push({ sec, chords: P[k % loop] }); }
  barsList.push({ sec: 'end', chords: [parseRoman(e.minor ? 'i' : (e.col === 'blues' ? 'I7' : 'I'), e.key)] });
  // chord list with positions
  const all = []; barsList.forEach((b, i) => { const d = S.barQ / b.chords.length; b.chords.forEach((c, k) => all.push({ q: i * S.barQ + k * d, d, chord: c, sec: b.sec, bar: i })); });
  const last = all[all.length - 1]; last.d = S.barQ;
  // tracks
  const names = new Set(), tracks = st.parts.map(([ik, role, kind, opt, label]) => { let [nm, prog] = I[ik]; nm = label || nm; while (names.has(nm)) nm += ' 2'; names.add(nm); return { tr: S.track(nm, prog), role, kind, opt: opt || {}, ik }; });
  // scales for melody
  const tonePcs = c => QUAL[c.q].map(i => (c.root + i) % 12);
  const keyScale = e.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  const scale = c => {
    let base;
    if (e.col === 'blues') base = [0, 3, 5, 6, 7, 10].map(i => (e.key + i) % 12).concat(c.root % 12 === e.key % 12 && !e.minor ? [(e.key + 4) % 12] : []);
    else if (e.col === 'bluegrass') base = (e.minor ? [0, 2, 3, 5, 7, 9, 10] : [0, 2, 4, 7, 9]).map(i => (e.key + i) % 12);
    else base = keyScale.map(i => (e.key + i) % 12);
    if (e.col === 'andalusian' && c.root === (e.key + 7) % 12) base = base.map(p => p === (e.key + 10) % 12 ? (e.key + 11) % 12 : p);   // raised 7th over V
    if (e.col === 'jazz') { const t = tonePcs(c); base = [...new Set([...t, ...base.filter(p => !t.some(x => Math.abs(x - p) === 1 || Math.abs(x - p) === 11))])]; }
    return base;
  };
  const range = ik => ({ violin: [62, 86], fiddle: [62, 86], flute: [67, 91], trumpet: [60, 82], mtrumpet: [60, 82], tsax: [52, 76], asax: [58, 81], bsax: [45, 66], harmonica: [60, 84], bandoneon: [60, 84], vibes: [60, 86],
    mandolin: [62, 86], banjo: [55, 79], dobro: [55, 79], piano: [60, 84], organ: [60, 84], clean: [57, 81], drive: [57, 84], distLead: [55, 84], surf: [57, 81], nylon: [55, 79], flamenco: [55, 79], steel: [55, 79], jazzgtr: [55, 79] }[ik] || [55, 79]);
  const secChords = name => all.filter(c => c.sec === name);
  const barsOf = name => { const l = secChords(name); return l.length ? [l[0].bar, l[l.length - 1].bar - l[0].bar + 1] : null; };
  for (const t of tracks) {
    const o = { r: rng(e.n * 31 + t.tr.name.length), vel: 80, ...t.opt };
    if (t.role === 'lead' || t.role === 'solo') {
      const plays = t.role === 'lead' ? [['head', false], ['solo', !tracks.some(x => x.role === 'solo')], ['outro', false]] : [['solo', true], ['solo2', true]];
      for (const [sec, solo] of plays) { const bs = barsOf(sec); if (!bs) continue;
        for (const [hs] of [[sec]]) { }
        // both head sections
        const ranges = sec === 'head' ? groupRuns(all.filter(c => c.sec === 'head').map(c => c.bar)) : [bs];
        for (const [b0, n] of ranges) melody(S, t.tr, all, { r: rng(e.n * 13 + b0), range: range(t.ik), scale, solo, startBar: b0, bars: n, vel: 92, legato: t.opt.tremolo ? .5 : .95 });
      }
      if (t.opt.tremolo) { const add = []; for (const n of t.tr.notes) { const L = n.t1 - n.t0; for (let x = n.t0 + .09; x < n.t1 - .05; x += .09) add.push({ ...n, t0: x, t1: Math.min(n.t1, x + .08), v: n.v * .85 }); } t.tr.notes.push(...add); }
      // final note
      S.note(t.tr, (barsList.length - 1) * S.barQ, S.barQ, closest(range(t.ik), e.key), 96);
    } else if (t.role === 'comp') {
      const ch = all.filter(c => c.sec !== 'intro' || ['arp', 'pad', 'strum', 'strumHigh', 'waltz'].includes(t.kind));
      comp(S, t.tr, ch, t.kind, o);
    } else if (t.role === 'bass') bass(S, t.tr, all.filter(c => c.sec !== 'intro' || t.kind !== 'walk'), t.kind, { ...o, low: t.opt.low ?? (t.ik === 'cello' ? 36 : 28) });
  }
  S.setChords(all);
  // drums
  if (st.drums) { const dr = S.track('Drums', 0, { drum: true }), grid = G[st.drums];
    barsList.forEach((b, i) => { if (b.sec === 'intro' && i < 2) return; if (b.sec === 'end') { S.note(dr, i * S.barQ, 1, 49, 110); S.note(dr, i * S.barQ, 1, 36, 110); return; }
      const first = i === 0 || barsList[i - 1].sec !== b.sec; drumBar(S, dr, i, grid, b.sec === 'solo' || b.sec === 'solo2' ? 1.05 : .95);
      if (first) S.note(dr, i * S.barQ, 1, 49, 105);
      const lastOfSec = i + 1 < barsList.length && barsList[i + 1].sec !== b.sec; if (lastOfSec && i > 2) fill(S, dr, i, 1); });
    dr.notes.forEach(n => { if (n.p === 70 || n.p === 60) n.v *= .7; });
  }
  return S.finish();
}
function groupRuns(barsArr) { const u = [...new Set(barsArr)].sort((a, b) => a - b), out = []; for (const b of u) { const l = out[out.length - 1]; if (l && l[0] + l[1] === b) l[1]++; else out.push([b, 1]); } return out; }
function closest([lo, hi], pc) { let p = lo; while (p % 12 !== pc % 12) p++; if (p + 12 <= (lo + hi) / 2 + 6) p += 12; return p; }
export { chordName, STY, I as INSTR, G as GRIDS };
