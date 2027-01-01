# PianPiano

A web app for learning to play the keyboard and the piano: profile, optional initial
assessment, progressive lessons, a library of pieces, import of your own files and a practice
screen with a guided keyboard, interactive sheet music or both.

It runs entirely in the browser, with no server: data stays on the device. The reference
instrument is the Yamaha PSR-E383, but the app works with any keyboard the browser sees as a
MIDI input; with an acoustic piano or a keyboard without MIDI output it listens to the notes
[through the microphone](#microphone). It can also be used without an instrument, in demo mode.

> **Hardware status: no real keyboard and no real microphone have been tested.**
> The MIDI connection is covered by automated tests with simulated devices; listening through
> the microphone has been measured on simulated performances and tried in Chrome with an audio
> file in place of the microphone. The procedure for testing the PSR-E383 is in
> [Manual check on the Yamaha](#manual-check-on-the-yamaha-psr-e383); what to check with the
> microphone is in [Microphone](#microphone).

## Running locally

You need Node.js 22.22 (or 24.15) or later (developed and tested with Node 24.22 and npm 11.19 on Windows 11).

```
npm install
npm run dev
```

Then open `http://localhost:5173` in **Chrome** or **Edge**. Web MIDI requires a secure
context: `localhost` already is one; if you publish the app elsewhere you need HTTPS.

| Command | What it does |
| --- | --- |
| `npm run dev` | development server on `http://localhost:5173` |
| `npm test` | all automated tests (Vitest), a single run |
| `npm run test:watch` | tests in watch mode |
| `npm run typecheck` | TypeScript type check |
| `npm run build` | type check and production build in `dist/` |
| `npm run check` | types, tests and build in sequence: the same check that runs on GitHub on every push |
| `npm run preview` | serves the production build locally |
| `npm run audio` | service that turns audio into notes (needs Python 3.10–3.13) |
| `npm run test:e2e` | browser tests with Playwright (the first time: `npx playwright install chromium`) |
| `npm run content:build` | regenerates the MusicXML files and the manifest of the base pack |

## Online version

`.github/workflows/pages.yml` publishes the app to GitHub Pages on every push to `main`, after repeating
types, tests and build. It has to be switched on once: **Settings → Pages → Build and deployment → Source:
“GitHub Actions”**, then Actions → “Pubblicazione” → “Run workflow”. Until it is switched on, the job
ends with a warning and publishes nothing. The address is `https://<user>.github.io/PianPiano/`.

From the online version the app can also be installed on a phone. Everything works except the Python audio
service, which stays on the computer: in its place, audio is converted [on the device](#on-the-device-phones-included).
A phone connected by cable to a MIDI keyboard needs Android with Chrome; on iPhone the browser does not
offer Web MIDI, which leaves the microphone.

## What is included

- **Profiles**: several profiles on the same device, with separate data. The app asks for a name or
  nickname, age group (4–6 years, 7–11, 12–17, adult), experience, goal and minutes
  available. It does not ask for the date of birth.
- **A path shaped by age**: the age group decides how the course is built. Children have a
  journey in stages of their own; teenagers and adults have the full app, with milestones. See
  [Ages and the children's journey](#ages-and-the-childrens-journey).
- **Optional initial assessment** (2–5 minutes): find some keys, imitate a
  sequence, follow the beat. You can skip it or choose “I am starting from scratch”.
- **Course**: 64 lessons in 32 units, from the groups of black keys to pieces by the great composers. Each lesson has
  a goal, a short explanation, an example to listen to, a guided exercise, a mini-check and a suggestion
  for what to do next.
- **Program by levels**: eight levels, each with its own lessons, a choice of repertoire
  pieces, technique, reading and ear training, and “The teacher’s advice”. It says what is missing to
  move to the next level, without locking anything. Passing a level earns a certificate to
  download. See [The course](#the-course-levels-and-method).
- **Repeats, first and second endings, Da Capo al Fine**: they are played in the right order, and on the
  sheet music the cursor jumps back.
- **Written dynamics** (p, mf, f, hairpins): you hear them in “Watch and listen” and, with a cable, they are measured.
- **Legato and staccato**: slurs and dots are written on the sheet music, you hear them in “Watch and
  listen” and, with the keyboard connected by cable, they are measured (“Touch”).
- **Library**: 70 pieces and studies, 19 of them from verified editions of the composers' works; search, favorites, filters by difficulty, hands, duration
  and skill, audio preview.
- **Import** of MusicXML and MIDI files from the device. MIDI files are transcribed into sheet music.
- **From audio to sheet music** (MP3, WAV, M4A, FLAC, OGG…): three versions by difficulty, directly on the
  device (phones included) or, more accurately, with a Python service on the computer.
- **Catalog by difficulty**: every piece has a level from 1 to 10, with the reason.
- **Hands on the keyboard** and **“Watch and listen”**: you see which finger presses which key.
- **Two ways to be heard**: with a cable (Web MIDI) or with the [microphone](#microphone),
  for acoustic pianos and keyboards without MIDI output.
- Optional **LED strip** above the keys, with a Raspberry Pi and a code that protects it,
  and a [path of lessons](#the-path-of-lights) in which the light helps less and less.
- **Theory you can play**: ten short chapters and an interactive [circle of fifths](#theory-you-can-play),
  heard, lit up on the keys and answered by playing.
- **Piano sound**: a grand piano recorded note by note, with two touch layers;
  alternatively the synthetic sound, which downloads nothing.
- **Practice** with three views (keys, sheet music, both) and two modes (“Waits for you”
  and “In time”), loops between measures, adjustable tempo and metronome, separate hands.
- **Today's session**: a schedule that fits in the minutes you chose and ticks itself off.
- **Learn in parts**: the piece split into phrases, one hand at a time, then together, then in full.
- **Aids that fade away**: “All”, “Keys”, “Few”, “None”.
- **Targeted review**: passages you got wrong come back after 1, 3, 7, 16 and 35 days.
- **Training**: sight-reading, ear training, scales/chords/arpeggios, accompaniment,
  soft and loud, rhythm, recordings.
- **Backing track** in “In time”: drums, bass and chords.
- **Children's journey**: a map of short stages with the mascot Nomo, a voice, stars,
  stickers, a concert with a diploma to print and the “For grown-ups” area.
- **Milestones** for teenagers and adults: fifteen, tied to what you have learned and to the days
  you have played. They do not expire.
- **Instruments**: any brand and number of keys, calibration, several instruments per profile, MIDI diagnostics.
- **Weekly rhythm**: how many days you have played, with a goal you choose. Every week
  starts afresh; there are no streaks to keep alive.
- **Delay calibration** for headphones, speakers and input, in “Keyboard”.
- **Recordings** to download as MIDI or WAV.
- **Full screen** for playing, a bottom bar on phones, and a screen that stays on while you play.
- **About**: version, privacy, credits and licenses, what the app cannot do.
- **Progress**, data backup and restore, profile deletion.
- **One address per screen**: the browser's Back button works, and reloading
  the page keeps you where you were.
- **Installable**: in Chrome or Edge, installing PianPiano opens it in its own window, with
  its own icon.
- **Offline**: the version built with `npm run build` caches all its
  files and tells you when a new version is ready. See [Offline use](#offline-use).
- **Six languages**: Italian, English, Spanish, French, German and Portuguese, with note
  names, Nomo's voice and piece titles in the chosen language. See [Languages](#languages).

## How learning works

The logic is in `src/training/`, with no dependencies on the interface, and is covered by
`tests/training.test.ts` and `tests/recordings.test.ts`.

| File | What it decides |
| --- | --- |
| `daily.ts` | the schedule for the day: it is fixed the first time you open it and stays the same until the evening |
| `learn.ts` | the phrases (1 to 4 measures) and the stages; when a stage is passed |
| `excerpt.ts` | cuts out some measures as a piece of their own, ties included |
| `aids.ts` | what is shown at each aid level and when to suggest changing it |
| `review.ts` | the review intervals; a mistake takes you back to the next day |
| `sight.ts`, `ear.ts`, `technique.ts`, `rhythm.ts` | the generated exercises and their levels |
| `harmony.ts` | the chords of a piece, the backing track and the accompaniment |
| `dynamics.ts` | how hard you play, measured against your own soft and loud |
| `recorder.ts` | the recordings: notes, duration and velocity, not audio |

Limits to be aware of: the chords of a piece are derived from its notes, one per measure, so
they may differ from the original ones; soft and loud require a keyboard with touch
response switched on; the voice in the children's journey uses the voices installed on the computer.

The local database moves to version 2 (recordings) and keeps the data already there.

## The course: levels and method

The course is designed for people studying without a teacher, at any age. All lessons stay
open; direction comes from the **program by levels** (`src/course/levels.ts`), built
like the syllabus of a foundation course: finishing the lessons is not enough to pass a level,
you also need pieces played through to the end, technique, reading and ear training.

| Level | Units | By the end | To pass it, besides the 8 lessons |
| --- | --- | --- | --- |
| 1 · First steps | 1–4 | you find your way around the keys, play with five fingers, read the first notes | 2 pieces of your choice out of 5; sight-reading level 2 |
| 2 · Rhythm and two hands | 5–8 | you keep the beat, count rests, play hands together, first chords | 3 pieces of your choice out of 11, in “In time”; reading 3; ear 2 |
| 3 · Scales, keys and chords | 9–12 | C scale, G major, three chords, triple time | 3 pieces of your choice out of 10, in “In time”; C scale at 72 BPM; reading 5; ear 3 |
| 4 · Expression and style | 13–16 | legato and staccato, A minor, F major, broken chords and Alberti bass | 3 pieces of your choice out of 9, in “In time”; F scale at 80 BPM; reading 6; ear 4 |
| 5 · Lively rhythm | 17–20 | sixteenth notes, dotted rhythm, syncopation, six-eight time, triplets | 3 pieces out of 9; G scale at 88 BPM; reading 7; ear 4 |
| 6 · New keys | 21–24 | D and B-flat major, G, D and E minor, inversions and cadences | 3 pieces out of 7; D scale at 88 BPM; reading 7; ear 5 |
| 7 · Two voices and form | 25–28 | independent hands, canon, held note, repeats and Da Capo, written dynamics | 3 pieces out of 9; E minor scale at 88 BPM; reading 8; ear 5 |
| 8 · Speed and style | 29–32 | scales hands together, arpeggios, ornaments, leaps, seventh chords, how to study | 3 pieces out of 9; B-flat scale at 96 BPM; reading 8; ear 5 |

**Where it takes you, and where it does not.** By the end you can tackle pieces such as the first part of “Für Elise”, a sonatina by
Clementi, Bach's Prelude in C and Burgmüller's op. 100 studies: an intermediate level. The course
**does not teach the pedal** (it appears only where the app has to say it is not measured) and does not replace a
teacher for posture, tone and interpretation.

The scale tempo follows the age group (it is lower for children, like the other tempos) and
one hand is enough. A level you have passed stays passed, with its date, even if the
database later discards the oldest attempts. “Today” shows the current level and the next thing
to do; “Lessons” is divided by level, each with its own program.

The teaching choices, and where they come from:

- **A program with several strands, not just lessons.** This is the structure of the foundation
  courses at Italian conservatories and of graded exams (pieces, scales, sight-reading,
  ear tests): being able to play is not the same as having finished a book.
- **A choice of repertoire.** Choosing what to play is the simplest way to support
  autonomy, which research on motivation in instrumental study links to
  how much, and how willingly, people practice. Every level offers more pieces than it requires.
- **Ear and hands first, then reading** for the youngest: in their journey, written notes
  arrive in the eighth world, after seven worlds of imitation, songs, rhythm and a
  first invented melody. This is the order
  used by early-childhood methods (listening, small steps, repetition; notes off the staff before
  the staff).
- **Little and often, in rotation.** Today's session mixes warm-up, a new lesson,
  reading and review instead of repeating the same thing at length: in a study of ten
  advanced clarinetists, where the judges saw a difference, the performances prepared by
  alternating pieces were better than those prepared in blocks (the ratings were not
  uniform, and it concerns experienced musicians: for beginners it is a hint, not proof).
- **The order of topics** after the first chords is that of beginner methods and of the
  first classical studies: articulation, the minor mode, a new key with one flat, then
  moving accompaniments, up to the Alberti bass of the sonatinas.
- **Inventing.** The children's journeys include stages where you compose a melody: analysis,
  creativity and expression go together from the start.

All of this comes from published methods and studies, not from trials with real students: the new
course has not been tried by people who are learning.

Sources consulted:

- syllabuses of the foundation and preparatory piano courses at the conservatories of Potenza,
  “L. Perosi” and Perugia (scales, studies, Bach, sonatinas, sight-reading);
- ABRSM, piano exam syllabus 2025 and 2026 (three pieces, scales and arpeggios,
  sight-reading, aural tests);
- Faber Piano Adventures, method pages: different courses by age group and the “ACE” principle
  (analysis, creativity, expression);
- Frances Clark (intervallic reading, landmark notes, off-staff notation) and the
  Suzuki method (listening, small steps, repetition, delayed reading);
- C. E. Carter and J. A. Grahn, “Optimizing Music Learning: Exploring How Blocked and Interleaved
  Practice Schedules Affect Advanced Performance”, *Frontiers in Psychology*, 2016;
- P. Evans, “Self-determination theory: An approach to motivation in music education”,
  *Musicae Scientiae*, 2015, and A. Bonneville-Roussy and P. Evans, 2024, on autonomy
  support in instrumental study.

### Repeats and dynamics

The internal model contains the piece **unfolded**, in the order it is played; each measure remembers which
written measure it is and which pass it belongs to (`Measure.written`, `Measure.pass`), and the sheet music shows the
compact form (`src/music/form.ts`). This way loops, grading and review do not need to know anything about
repeats. Segno and Coda are not handled: the piece is played in the written order, with a warning.

“Dynamics” (`src/engine/dynamics.ts`) compares the average velocity of passages marked soft and loud and
the shape of the hairpins. It needs a cable, touch response switched on and at least three notes per passage. It is a
separate measurement: it does not change the other results. The thresholds were chosen on paper.

### Legato and staccato: “Touch”

Sheet music can carry **slurs** and **staccato dots**. In the app's own content
they are written in the text notation of `src/content/dsl.ts`: `(C4:q D4:q E4:h)` is a
slur, `G4:q!` a staccato note. From imported MusicXML files the app reads first-level slurs
(`<slur number="1">`) and `<staccato/>`. “Watch and listen” and the lesson examples play
staccato notes for 40% of their value.

With the keyboard connected by cable the app also receives the moment a key is
released, and can measure what the sheet music asks for (`src/engine/touch.ts`):

- **under a slur**, two notes are joined if no more than 70 ms pass between the release of the
  first and the attack of the second (a key still held down counts as joined). Repeated notes
  and passages with a rest in between do not count;
- **with a dot**, a note is short if it is held for at most half its value at the
  chosen tempo, and in any case never less than 220 ms is required.

The result appears under “Touch”, with advice when less than 80% of the passages
succeed. At least three measured passages are needed. It is a separate measurement: it does not change the count
of correct notes or the rhythm result, and a lesson is completed even if the touch did
not succeed. With the microphone, the on-screen keyboard or the computer keys nothing is
measured, and the app says so. The thresholds are in `TOUCH_CONFIG` and were chosen
on paper: they have not been tuned on performances by real people.

### Lessons that fit your keyboard

Any brand and any size from 13 to 108 keys. Setup and the “Keyboard” screen ask for the brand and model (optional, free text),
the number of keys, the first key on the left, the kind of keys (mini, light, semi-weighted, weighted, acoustic, organ), whether
they respond to touch and whether there is a pedal; or you measure the range by pressing the outermost keys. Lessons, technique, sight-reading, the path of lights and today's session
take it into account (`src/instruments/fit.ts`, `src/content/instrument-tips.ts`):

- **Number of keys.** The sheet music never changes. If some notes are missing you play the same notes one or more octaves
  away; if both hands do not fit you do them one at a time, and the exercise counts once both are done. On very
  small keyboards (fewer than about 25 keys) the notes that are still missing move one by one to the nearest octave you have: the
  melody jumps a little, the note names are right. Pieces adapt the same way while you learn them; on their own page you choose
  between that and a transposed version, and today's session only suggests new pieces that fit as written.

  | Keys | Lessons as written (of 64) | Library pieces that fit (of 70) |
  | --- | --- | --- |
  | 18 | 25 | — |
  | 25 | 36 | 29 |
  | 32 | 27 | 15 |
  | 37 | 42 | 37 |
  | 44 | 63 | — |
  | 49 | 64 | 61 |
  | 54 | 64 | 64 |
  | 61 and up | 64 | 70 |

- **Type of keys.** The advice changes: where middle C is counting from the left, hand posture, legato, soft and loud (when the
  keyboard has no touch response the lesson says so), pedal. If you do not know the type, no advice is made up.
- The range is worked out from the number of keys (the usual one for that size): measure yours to be sure. A test checks that on
  every size from 13 to 108 keys, with different first keys, every note of every lesson falls on a key you have
  (`src/instruments/choice.ts`). This was checked on simulated ranges, not on real keyboards.

### Theory you can play

Training → “Theory you can play”: whole and half steps, accidentals, the major scale, the three minor scales,
intervals, the circle of fifths, scale degrees, chords, time signatures, fermata and tempo words. Each chapter has a few
lines of text, examples that sound and light up on the keys (and on the LED strip), and a quiz with new questions every time.
Scales and key signatures are computed (`src/training/theory.ts`), never typed in by hand. In the quiz any octave counts, and
after two mistakes the light shows the answer; those answers do not count toward the stars. The chapter text is hidden during the quiz.

### Three study habits

The ideas come from Chuan C. Chang, *Fundamentals of Piano Practice*, rewritten for the app. They rest on teaching
experience, not on measurements (`src/training/study.ts`).

- **Chord first, then notes** (in “Learn in parts”): neighboring notes are pressed together to find the hand position, then
  one at a time. Each group starts from the last note of the previous one.
- **Cold start** (Training): a random phrase, never the first, of a piece you have already finished, with the sheet music or from
  memory. Only the first attempt counts; weak spots go into the review.
- **Slow ending**: the last item of today's session is a piece at half speed. That tempo does not replace your usual one.

## Ages and the children's journey

The age group is chosen in the profile and can be changed at any time. What changes is
written in a single place, `src/course/ages.ts`:

| Age group | What they find | Session | Exercise tempo |
| --- | --- | --- | --- |
| 4–6 years | children's journey with no text to read: voice, colors, imitation | 5 minutes | 85% |
| 7–11 years | children's journey with the 64 lessons, sheet music and pieces | 10 minutes | 90% |
| 12–17 years | full app, direct tone, milestones | 15 minutes | 100% |
| Adult | full app, longer explanations, milestones | 20 minutes | 100% |

**The journey.** `src/course/journey.ts` describes the two journeys as data: worlds, stages and what
you do in each stage. The map is a staff and each stage is a note of a melody: once the stages are
finished, “Listen to your song” plays it. For the youngest there are 45 stages in 9 worlds (black and
white keys, high and low sounds, echo, rhythm, finger numbers, first songs on eight colored
keys; then steps and skips, the first notes on the staff and a big concert, with two melodies to
invent); for ages 7–11 there are 133 stages in 32 worlds, with all the lessons of the course in short
form (discover, try, challenge), notes on the staff, the library pieces and melodies to invent.
In the lessons on legato and staccato, after the attempt Nomo says how many notes held
hands and how many bounced (only with the keyboard connected by cable).

**Stars and stickers.** Each stage gives one to three stars, which never decrease when you play it again.
Stickers (`src/course/rewards.ts`) reward what has been learned and the *different* days on which
the child has played: there is no streak of consecutive days to keep alive, and skipping a
day takes nothing away. This is deliberate, so as not to make a child anxious.

**Nomo** is the mascot (a metronome), drawn for the app. Nomo reads the instructions with the browser's
voice: a voice for the chosen language must be installed in the system. In “For grown-ups” you choose which voice
to use and its speed (slow, normal, fast), try it or turn it off. In Edge the
“Online (Natural)” voices are usually the most pleasant.

**The break.** Once the session minutes are over, at the end of a stage Nomo suggests stopping.
You can continue, but the suggestion stays.

**For grown-ups.** Behind a multiplication: what the child is learning, how many days
they have played this week, session length, age group, voice, “Open all stages”,
keyboard connection and the switch to the full app. To return to the journey:
Settings → “Children’s journey”.

**Milestones** (teenagers and adults). They are in “Progress” and, in short form, in “Today”. A milestone
you reach is written to the profile with its date: it stays reached even when the database
discards the oldest attempts.

Limits to be aware of: the app hears the keys, not the hands, so posture and fingers need to be watched by
an adult; the journey for the youngest uses only the eight keys from middle C to the C above; the voice
depends on the browser and the system.

## The practice screen

**Views.** “Keys”, “Sheet music” or “Both”. Changing view does not affect the position in the
piece, the loop or the tempo: all views read the same position from the session.

**Guided keyboard.** The next key has a dashed outline, the keys you are
pressing are filled: two different signs, not just two colors. Right hand: blue circle
with “R”. Left hand: terracotta rounded square with “L”. Mistake: “×”. The
labels can be Do/Re/Mi, C/D/E, scale degrees 1–7 or hidden. Degrees
are available only if the piece declares a major or minor key that does not change;
otherwise note names are used. Fingering (fingers 1–5) appears in a different
position and with its own legend, so it is not confused with the degrees.

**Hands on the keys.** On the on-screen keyboard two hands show which finger goes on which key; the waiting
hand is more transparent and gets ready on the next note. If the piece does not indicate fingering,
`src/music/fingering.ts` works it out, reducing leaps and crossings: it is a suggestion, not a
teacher's fingering. You can turn the hands off in “More settings”.

The hands are a 3D model (`src/ui/hands3d/`): `rig.ts` calculates how much each finger bends so that the
fingertip lands on the key, `skin.ts` adds tendons, knuckles and creases. The 3D engine (three.js)
loads only when the hands are needed; if the browser has no WebGL the app falls back to drawn hands.

**“Watch and listen”.** Plays the piece at the chosen tempo, moving hands, keys, cursor and LEDs.

**Sheet music.** Rendered with OpenSheetMusicDisplay, always from the piece's internal
model: if you accept a transposition, sheet music, keys, preview and grading use the
same version. The cursor follows the expected event and the page scrolls only when needed.
Eighth and sixteenth notes are joined by beams, beat by beat: the renderer works them out,
because the internal model does not store them. Slurs and staccato dots come from the
model.

**“Waits for you”.** You move forward only when you play the expected pitches. A wrong note
is flagged and does not move you forward. In chords, each note must have its attack within
250 ms of the others; a note held over from the previous event does not count; a repeated note
requires releasing the key and pressing it again. Rests are passed automatically: this mode
trains pitches and does not grade rhythm.

**“In time”.** Count-in, metronome, cursor tied to the timeline: it keeps
going even if you make mistakes. At the end you see correct notes, missed notes, extra attacks,
early and late attacks separately, plus one to three passages to try again, with a button
to practice that passage right away (loop and speed already set). The length of
rests is trained here.

**What is not measured.** Pedal use, fingering and posture; dynamics, legato and
staccato only where the sheet music asks for them and only with the keyboard connected by cable (see
[“Touch”](#legato-and-staccato-touch)). MIDI does not say which finger you used: the app
explains fingers and posture but never claims to have assessed them.

**Which hand plays.** In files with two staves the hand is inferred from the staff, in files with one
staff from the clef. The app says so and you can correct it in the practice options.

**Full screen.** Removes everything except sheet music, keys and controls. On a phone held sideways the sheet music
shrinks and the hands disappear, to leave room for the notes. While you play the screen stays on,
if the browser allows it.

**The delay.** Bluetooth headphones and speakers can delay the click by a few tenths of a second. In
“Keyboard” → “Delay calibration” you play along with twelve clicks and the app works out the correction, separately for
cable, microphone and screen (`src/engine/latency.ts`). If the notes are too irregular it suggests nothing.

### Demo mode

Without an instrument (neither by cable nor through the microphone) you can use the virtual keyboard (mouse or
touch) and the computer keys.
The demo goes through the same practice engine and is always labeled as a demo.

| Computer keys | Note |
| --- | --- |
| `A S D F G H J K` | white keys starting from a C |
| `W E T Y U` | black keys |
| `Z` / `X` | octave down / up |

What counts is the position of the keys, not the letter: on a German keyboard (where Y and Z are
swapped) or a French one (where Q, Z and W replace A, W and Z) you press the same physical
keys. Chrome and Edge can tell the app which letters are printed on the keys, and the
instructions show them correctly; in other browsers the letters above are shown.

With the mouse you press one key at a time, so **chords cannot be played with
the mouse**: use the computer keys or a multitouch screen.

## Supported formats

| Format | Extensions | What you get |
| --- | --- | --- |
| MusicXML, compressed too | `.musicxml`, `.xml`, `.mxl` | interactive sheet music and guided keyboard |
| Standard MIDI (format 0 and 1) | `.mid`, `.midi` | transcribed sheet music, guided keyboard and track selection |

Not supported, with a message explaining why: PDFs, photos
and scans (they would need optical music recognition, OMR), format 2 MIDI files or those with SMPTE timing.

Files are read and validated on the device and are not sent anywhere.

**Import limits** (in `src/config.ts`): 10 MB per file, 400 measures, 12,000 notes,
8 parts in the file, 2 selected MIDI tracks (one per hand).

### MusicXML subset

Handled: notes, chords, rests, accidentals, dotted values, ties, measures,
standard time signature changes, keys, several voices per staff, fingering 1–5 when
written, staccato, slurs (one level: nested ones are not carried over), up to
two staves in the piano part.

| Element | What happens |
| --- | --- |
| Repeats, first and second endings, D.C. and Fine | unfolded in playing order, with an informational note |
| Segno and Coda | **warning to confirm before practice**: measures stay in the written order |
| Dynamic marks and hairpins | read, shown and, with a cable, measured |
| Several parts | only one part is used, with a warning |
| More than two staves | the first two are used, with a warning |
| Ornaments and grace notes | neither shown nor graded, with a warning |
| Tuplets (triplets) | graded; their notation on the sheet music may be simplified |
| Key, clef and tempo changes | the piece stays playable, with a warning about what changes |
| Clefs other than treble and bass, transposing instruments, unpitched notes, microtones | warning; simplified handling |

Blocking errors with a readable message: invalid or truncated XML, a file that is not
MusicXML, a score with no parts or no notes, a file over the limits.

### MIDI

A MIDI file contains the notes played, not a score: the app derives a **transcription** from it
(`src/music/midi-file/notate.ts`) and says so. For each beat it chooses the best-fitting
subdivision (down to thirty-second notes, triplets and sextuplets), adds rests and ties, and estimates the key signature if
it is missing. It uses a single voice per hand: with more voices, durations are simplified. If the file is
a free performance, not aligned to the beat, it warns that the written rhythm may be wrong.

You choose up to two tracks and assign a hand to each; if the file has a single track, “Two hands”
splits the notes between the hands. Before adding it you can listen and choose among three versions, easy,
medium and full (`src/music/simplify.ts`, the same reduction used for audio). The initial suggestion (higher track to the right hand) is based
only on average pitch and is presented as a suggestion to confirm.

### Audio

There are two ways. If the app is opened from `localhost` and the Python service is running, it uses that, which is more
accurate; otherwise it does everything by itself.

#### On the device, phones included

Nothing to install and no network after the first load: the
[Basic Pitch](https://github.com/spotify/basic-pitch) model runs in TypeScript with TensorFlow.js (WebAssembly),
in a separate process (`src/transcribe/browser/`). The file does not leave the device. 10 minutes at most.

| Test (audio **synthesized** with the app's piano samples) | On the device | Python service |
| --- | --- | --- |
| Piano, correct notes (F1) | 0.94–0.99 | 1.00 |
| Piano with reverb, hiss and 64 kbit/s MP3 (F1) | 0.95–0.99 | not measured |
| Synthetic songs: correct chords | 0.93–1.00 | — |
| Synthetic songs: melody (F1) | 0.92–0.99 | — |

In songs, **the voice is not separated from the instruments**, so the melody can be confused with other
high parts. With a lot of reverb one song gave the wrong tempo (70 instead of 104) and 88% correct
chords. No real recording has been tested: expect more errors. A 32-second file took
about 4 seconds in Chrome on a computer; a phone needs more time, and this has not been measured.

#### With the Python service on the computer

Start `npm run audio` in a second terminal and leave it open, then choose the file in Library. The first
time it creates a Python environment in `audio/.venv` and downloads the packages (a large download); with the first
song it also downloads the model that separates the voice (30 MB). After that it works without the internet. The audio does not
leave the computer: the service listens only on `127.0.0.1:8766`.

| The file contains | How it works | What to expect |
| --- | --- | --- |
| Piano only | [Transkun](https://github.com/Yujia-Yan/Transkun) recognizes every note | the most accurate case |
| A song | the voice is separated (UVR-MDX-NET), [Basic Pitch](https://github.com/spotify/basic-pitch) transcribes its melody, major and minor chords are derived from the rest | a starting point to correct by ear |
| Music without a voice | as above, with the melody looked for in the instruments | uncertain: the melody may be wrong |

The app (`src/transcribe/arrange.ts`) derives three versions: easy, medium, full. If the beat is read at
half or double speed, or the measure starts at the wrong point, you correct it before adding the piece.

Tests done: two synthesized piano pieces (all notes correct, F1 1.00), two synthesized backing tracks with
known chords (112 beats out of 112 correct), two real piano recordings and one real song, the
latter three without a score to compare against. **Real recordings will give more errors than synthesized ones.**

Limits: 10 minutes and 200 MB per file; a single time signature (2/4, 3/4, 4/4); no seventh chords; a single
melody line in songs. Use files you have the right to use: the transcription is for personal use.

## Difficulty

`src/music/difficulty.ts` estimates the level from speed, hands together, chords, stretch, shifts, rhythm,
black keys and length. The included pieces have a level set by hand (1–5) and the estimate differs from it by
1 at most. The higher levels have not been checked with a teacher.

| Level | Band |
| --- | --- |
| 1–2 | First steps |
| 3–5 | Easy |
| 6–7 | Intermediate |
| 8–9 | Advanced |
| 10 | Expert |

## Content and sources

The base pack is in `src/content/packs/base/`: a validated `manifest.json` and 70 MusicXML
files. Each entry records author, source, license or reason for public domain status, and
origin of the arrangement. The first 36 pieces are original studies and arrangements written for
this project from the melody alone; then come 15 original studies for levels 5–8 and 19 pieces
by known composers taken from public domain editions.

| Piece | Level | Source | Status |
| --- | --- | --- | --- |
| First Study: Rest, Repeated Note and Chord | 1 | original | original to the project |
| Three Notes | 1 | original | original to the project |
| Five Fingers | 1 | original | original to the project |
| Hot Cross Buns | 1 | 18th-century English street cry | public domain |
| Left-Hand Steps | 2 | original | original to the project |
| Beats and Rests | 2 | original | original to the project |
| Mary Had a Little Lamb | 2 | “Mary Had a Little Lamb”, words by S. J. Hale (1830) | public domain |
| Frère Jacques | 3 | “Frère Jacques”, 18th-century French round | public domain |
| Two Hands Taking Turns | 3 | original | original to the project |
| Au clair de la lune | 3 | 18th-century French song | public domain |
| Ode to Joy | 4 | Beethoven, Symphony No. 9 op. 125 (1824) | public domain |
| Twinkle, Twinkle, Little Star | 4 | “Ah! vous dirai-je, maman” (1761) | public domain |
| First Chords | 4 | original | original to the project |
| Jingle Bells (chorus) | 5 | J. L. Pierpont, “The One Horse Open Sleigh” (1857) | public domain |
| Old MacDonald Had a Farm | 2 | “Old MacDonald Had a Farm”, folk song | public domain |
| London Bridge | 2 | “London Bridge Is Falling Down”, 18th century | public domain |
| Happy Birthday to You | 3 | P. and M. J. Hill, “Good Morning to All” (1893) | public domain |
| Eighth Notes in a Row, The Dot, Up and Down the Scale | 2 | originals | original to the project |
| A Walk in G, Little Waltz | 3 | originals | original to the project |
| Yankee Doodle | 3 | 18th-century Anglo-American song | public domain |
| Three Chords | 4 | original | original to the project |
| Oh! Susanna | 4 | Stephen Foster (1848) | public domain |
| Amazing Grace | 4 | melody “New Britain” (1829) | public domain |
| Silent Night | 4 | F. X. Gruber, “Stille Nacht” (1818) | public domain |
| Canon (theme) | 4 | J. Pachelbel, Canon in D (late 17th century), in C | public domain |
| Minuet in G | 5 | C. Petzold, from the Notebook for Anna Magdalena Bach (1725) | public domain |
| Greensleeves | 5 | 16th-century English ballad | public domain |
| Winter Evening | 2 | original | original to the project |
| Sing and Bounce | 3 | original | original to the project |
| Lullaby | 3 | J. Brahms, “Wiegenlied” op. 49 no. 4 (1868), in C | public domain |
| Auld Lang Syne | 4 | traditional Scottish song, 18th century | public domain |
| Morning Sonatina | 5 | original | original to the project |
| Für Elise (opening) | 5 | L. van Beethoven, bagatelle WoO 59 (1810), first 8 measures | public domain |

**Original studies for levels 5–8** (CC0): The Mill (5), Dotted March (4), Saturday Jig (4), Triplets in a Boat (5), Ring Dance in D (4), Song in B-flat (4), Ancient Dance (4), Cadence Chorale (5), Dialogue (4), Little Canon (4), Minuet and Trio (4), Echo in the Valley (4), Scale Study (5), Ornamented Air (5), Jumping for Joy (5). The difficulty level is in parentheses.

**Pieces by known composers.** They come from the [Mutopia Project](https://www.mutopiaproject.org/) editions declared to be in the public
domain (CC0). `tools/editions/build.py` reads the LilyPond files and extracts notes, durations, fingering, slurs and ties,
dynamics and repeats; `tests/editions.test.ts` compares every note of the app's pieces with those
of the edition. Grace notes are missing, because the app does not write them. “The Entertainer” is a lightened
version: only notes from the edition, but fewer of them.

| Piece | Level | Composer |
| --- | --- | --- |
| Innocence | 6 | Friedrich Burgmüller |
| Arabesque | 7 | Friedrich Burgmüller |
| The Entertainer (opening) | 6 | Scott Joplin |
| Pastorale | 6 | Friedrich Burgmüller |
| The Limpid Stream | 6 | Friedrich Burgmüller |
| Musette in D | 7 | Anonymous |
| Tender Flower | 6 | Friedrich Burgmüller |
| March of the Wooden Soldiers | 6 | Pyotr Ilyich Tchaikovsky |
| Old French Song | 5 | Pyotr Ilyich Tchaikovsky |
| Minuet in G minor | 5 | Christian Petzold |
| Minuet in G (complete) | 5 | Christian Petzold |
| Minuet in F (K. 2) | 5 | Wolfgang Amadeus Mozart |
| Prelude in C major | 6 | Johann Sebastian Bach |
| Bourrée in E minor | 6 | Johann Sebastian Bach |
| Candor | 6 | Friedrich Burgmüller |
| Für Elise (first part) | 6 | Ludwig van Beethoven |
| Sonatina in C (first movement) | 6 | Muzio Clementi |
| Turkish March (opening) | 7 | Wolfgang Amadeus Mozart |
| Ballade | 8 | Friedrich Burgmüller |

The first study contains a rest, a repeated note, a chord and a tie, and is the one
used by the engine tests. The famous melodies among the first 36 pieces were written from memory and rechecked
degree by degree, but **not compared with a printed edition**: if a note sounds wrong to you,
it can be corrected in `src/content/pieces.ts`. The same goes for the phrase slurs in “Lullaby”,
added for study and not copied from an edition; “Für Elise” has no slurs. In “Für Elise”,
which is in three-eight time, the tempo is still given in quarter notes as in the other pieces (♩ = 44) and the
metronome beats eighth notes: 88 per minute.

**Adding a pack.** Create a folder in `src/content/packs/<name>/` with a
`manifest.json` in the same format and the MusicXML files. The app loads packs by itself and
passes them through the same importer as the user's files; the practice engine does not need to be
touched. The base pack's pieces originate in `src/content/pieces.ts` and are regenerated with
`npm run content:build`.

## Keyboards and instruments

MIDI device, instrument profile and student profile are three separate things.
A student can save several instruments (for example 61 keys at home and 88 at lessons): changing
instrument does not reset the course, favorites or progress. The transposition accepted for a
piece is remembered instrument by instrument.

- The “Connect the keyboard” screen first asks how the app should hear you: “With a cable”
  or “With the microphone” (see [Microphone](#microphone)). The choice applies to the
  device, not to the profile.
- With a cable, it lists the MIDI ports under the name given by the system.
  The name can lead the app to *suggest* a preset, never to apply it: with an external MIDI interface
  you see the name of the interface, not of the model.
- “Generic model / I do not know the model” is always available.
- **Calibration**: press the lowest key, the highest and, if you know it, middle
  C. The app saves the MIDI numbers it actually receives and tells you if middle C arrives
  shifted by an octave or transposed. Repeat it if you change transposition or octave on the
  instrument. The app distinguishes a range “measured from the keys” from one “entered by hand
  on the screen”.
- **Range and pieces**: before practice the app says whether the piece can be played on your
  instrument or needs keys outside its range. If a transposition makes it fit, the app
  suggests it; it never applies it on its own.
- **Diagnostics**: note, MIDI number, channel and velocity of the last event. Note On,
  Note Off and Note On with zero velocity are handled. The sustain pedal (CC64) does not generate
  attacks and does not make released keys appear pressed.
- **Disconnection during practice**: pause, pressed keys cleared, position
  kept.

Included presets (`src/instruments/presets.ts`, data only): Yamaha PSR-E383, generic keyboards with
25 to 88 keys. They only save typing: any other keyboard is described by hand, and the connection guide of a model is
shown only to those who have it. Adding a model takes one entry in that list. All
preset ranges are **assumed** typical values, to be confirmed by calibration.

**Octave names.** The app calls middle C C4 (MIDI 60). Yamaha uses a different numbering
in its manuals (middle C is C3): what the manual calls C1–C6 appears in the app
as C2–C7. To avoid misunderstandings the app always shows the MIDI number too.

### Yamaha PSR-E383: what the official manuals say

Information taken from the official Yamaha PDFs listed below, consulted on 12 December 2026.

- 61-key keyboard.
- It connects to the computer from the **[USB TO HOST]** port with a type A-B USB cable. The
  cable is not included. The manual asks for a cable shorter than 3 meters and warns that USB 3.0
  cables cannot be used.
- The port carries both MIDI and audio. **No driver needs to be installed for MIDI**:
  the operating system's standard ones are enough. The “Yamaha Steinberg USB Driver” concerns
  only USB audio on Windows and this app does not need it.
- The manual recommends connecting the instrument first and then the computer, closing
  applications before connecting or disconnecting the cable, and waiting at least 6 seconds
  between switching off and on again or between disconnecting and reconnecting.
- Rear jacks listed: SUSTAIN, USB TO HOST, AUX IN, PHONES/OUTPUT, DC IN. The manuals
  consulted **list neither MIDI DIN ports nor Bluetooth**.
- The pedal (footswitch, sold separately) goes into the [SUSTAIN] jack.
- Functions mentioned: 001 “Transpose” (from −12 to +12), 006 “Main Voice Octave” (from −2 to +2),
  041 “Local Control” (default: On).
- While playing Styles or Songs the instrument may send other MIDI data.

**To check on the instrument**, because the manuals consulted do not say:

1. The MIDI numbers of the outermost keys. The preset assumes 36 and 96.
2. Whether “Transpose” and “Octave” also change the MIDI numbers transmitted.
3. The name under which the port appears in the browser and the transmission channel.
4. The exact numbering of the USB audio functions (044–046).

Sources:
[Owner's Manual](https://usa.yamaha.com/files/download/other_assets/9/2289099/PSR-E383_OM_En_C0.pdf),
[Reference Manual](https://usa.yamaha.com/files/download/other_assets/1/2301411/PSR-E383_reference_manual_Sv_B0_web.pdf)
(found only in the Swedish edition),
[Data List](https://usa.yamaha.com/files/download/other_assets/1/2293841/PSR-E383_DL_EnFrEsDeZhRu_A0_web.pdf),
[Computer-related Operations](https://manual.yamaha.com/mi/common/computer/en/computer_en_rm_y0.files/computer_en_rm_y0.pdf).

### Compatibility: tested, simulated, expected

| Category | What it includes |
| --- | --- |
| **Physically tested** | No model. Not even the PSR-E383. |
| **Simulated in automated tests** | Keyboards with 25, 49, 61, 76 and 88 keys; a device with an unknown name; changing instrument within the same course; calibration; notes out of range; disconnection; Note On with zero velocity; sustain pedal. |
| **Expected through Web MIDI** | Any keyboard, digital piano or controller that the system and the browser expose as a MIDI input: USB-MIDI, or MIDI DIN through a USB-MIDI interface. |

Bluetooth MIDI is not promised: it works only if the system exposes it to the browser as a
MIDI input, and it has to be checked case by case. A keyboard without MIDI output and an acoustic
piano are used with the [microphone](#microphone).

Browsers: for the cable, the app is designed for Chrome and Edge on a computer. If the browser does not offer
Web MIDI, or permission is denied, the app says so and can still be used with the microphone or
in demo mode. On tablets and phones Web MIDI is not taken for granted; the microphone
(`getUserMedia`) is available in all recent browsers, as long as the page is opened over `https` or
from `localhost`.

## Manual check on the Yamaha PSR-E383

Expected time: about ten minutes. Mark each point as passed or not.

1. **Connect the keyboard.** USB A-B cable from the [USB TO HOST] port to the computer, instrument
   side first. Turn on the keyboard. Leave “Transpose” and “Octave” at zero.
2. **Open the browser.** Run `npm run dev` and open `http://localhost:5173` in Chrome or Edge.
3. **Select the input.** Go to “Keyboard”, press “Find the keyboard” and allow
   the use of MIDI devices. Choose the port and note its name. You should see
   “Connected:” followed by the port name.
4. **Check a C.** Press middle C: the app must show C4 and MIDI number 60.
   Note the channel and velocity from the diagnostics. If the number is different, transposition or
   octave are not at zero.
5. **Measure the range.** In “Add an instrument” type “Yamaha PSR-E383”, then use
   “Measure the range”: lowest key, highest, middle C. 36 and 96 are expected; if
   other numbers arrive the app saves the real ones.
6. **Wrong note.** Open “First Study” in “Waits for you” and press a key
   other than the one shown: the mistake must appear and the cursor must not move.
7. **Correct note.** Press the key shown: the cursor moves forward on sheet music and keyboard.
   On the repeated note, holding the key down must not be enough.
8. **Chord.** At the chord press a single note: you do not move forward. Press all the notes
   together: you move forward.
9. **Disconnection.** During practice unplug the cable: the app must pause,
   show no pressed keys and keep the position. Reconnect after at least 6 seconds;
   if the keyboard does not reappear by itself press “Search again”, then resume from the same
   point.

Additional useful checks:

- **Pedal**, if you have one: while holding it down, release a key. The key must not stay
  pressed in the app and the pedal alone must not move you forward.
- **Transpose and Octave**: change a value, press middle C and see whether the MIDI
  number changes. This settles point 2 of the “To check on the instrument” list.
- **Styles and Songs stopped**: if you start them, check in the diagnostics whether events arrive that
  you did not play.
- **“In time”**: play a piece with the metronome and check that early and late
  match what you hear. The tolerance is in `src/config.ts`.
- **Sound**: with “Local Control” On the keyboard makes its own sound. The computer sound
  for MIDI keys is off by default, so you do not hear it twice; turn it on in the
  settings if you use a controller with no sounds of its own.

## Microphone

For an acoustic piano or a keyboard without MIDI output: in “Keyboard” (or on first
launch, or in “For grown-ups” in the children's journey) you choose “With the microphone”. The app
listens, recognizes the notes and passes them to the same engine used by the cable: lessons, pieces,
games and training work the same way.

- **Everything on the device.** The sound is analyzed in the browser, in real time: it is not
  recorded or sent. No neural network, no model to download
  (`src/mic/detector.ts`: attacks from the spectrum, then a comparison between the sound before and
  after the attack, looking for the harmonics of the possible notes).
- **The app tells the microphone what to expect.** In a lesson or a piece the expected
  note is known: verifying it is much safer than guessing. Without hints (playing
  freely, the “Play a note” test) recognition is less reliable.
- **The app's own sounds do not count.** While the app plays an example or an on-screen key, or
  speaks, the microphone does not listen; the metronome click is removed without ceasing to
  listen. With “I listen to the app on headphones” the microphone hears only the instrument and you can
  also use the backing track (from the speakers it would cover the instrument: it stays off).
- **If a keyboard is connected by cable, it wins**: the microphone turns off while it is connected,
  otherwise every note would arrive twice.
- **Tuning.** A piano that is flat or sharp is still recognized: the app
  learns the tuning from the first notes and remembers it for next time.
- **Delay.** A note is reported on average 70–80 ms after the attack. The moment used
  to judge timing is the true moment of the attack, not that of arrival; in “In time” a
  note is considered missed only after an extra margin (`MIC_CONFIG.inputLagMs`, 260 ms).
- Sensitivity, chosen microphone, headphones and learned tuning apply to the device
  (like the LED strip) and are not part of the data backup.

### What was measured, and how

Not with a real microphone. `tools/mic-cases.py` builds simulated performances (the app's
piano samples and a second piano, small human imprecisions, reverb,
background noise, the bass cut of phones and laptops) and `npm run mic:eval` plays
them to the recognizer through the real “Waits for you” and “In time” engines.
On the 30 library pieces, 2 pianos, 2612 notes per condition:

| Situation | Notes recognized |
| --- | --- |
| Pieces with expected notes: clean sound · room · phone microphone | 99.6% · 99.6% · 99.7% |
| Pieces with expected notes, distant instrument and noise | 96.2% |
| “In time”, also with the app's metronome from the speakers | 99.5–99.7%, 1–2 extra notes out of 2612 |
| Expected chords | 99–100% |
| Repeated notes on the same key | 96% (93% from a phone) |
| Single notes without hints | 94–97% |
| Legato melodies without hints | 70–83% |
| Chords without hints | about 60% of the notes |

No correct note was mistaken for another. In Chrome, with an audio file in place
of the microphone, three pieces (one hand, chords, two hands) were played from beginning to
end without errors. The automated tests (`tests/mic.test.ts`, `tests/micManager.test.ts`) use
synthetic sounds.

### Limits of listening through the microphone

- **It must be tried on your instrument**: real rooms, microphones and pianos may give numbers
  different from those above. To check: “Play a note” in “Keyboard” over the whole
  range, one piece in “Waits for you”, one in “In time” with the metronome.
- **Lenient with mistakes.** In the tests, about 60% of the wrong notes played on purpose
  were flagged, and about one in six passed as correct: this happens mostly with
  the right note in the wrong octave and when you mistakenly repeat the previous note, which
  is still ringing. With a cable this does not happen.
- **Octaves.** Two notes with the same name an octave apart, played together, are a single
  note to the microphone: the upper one is taken on trust when it is expected.
- **Fast repeated notes**: some notes repeated on the same key are lost (about 4 in 100).
  In “Waits for you” you just press again.
- **It needs a quiet room.** Hand claps, knocks and silence do not produce notes;
  a nearby voice does, a few per minute. To the microphone, singing a note is playing it.
- **Backing track and theme played by the app** only on headphones.
- **Touch velocity and pedal** cannot be read: the dynamics exercise requires a cable.
- **The extremes of an 88-key piano**: below C2 and above C7 (notes that a
  61-key keyboard does not have) recognition is less certain: 90–96% with expected notes,
  worse with small microphones. With the microphone, range calibration is done
  by pointing to the keys on the screen.
- A piano that is badly and unevenly out of tune (not just flat all over) has not
  been tested.

## LED strip

Turn it on in Settings → “LED strip above the keys”. Blue: right hand. Orange: left.
Dim: next note. Red: wrong key. If the note repeats, the light goes off for an instant.
Materials, wiring and installation are in [pi/led-strip](pi/led-strip/README.md) (in Italian).

- The app works out which LEDs to light and sends them to the Raspberry Pi over WebSocket (port 8765).
- The Raspberry Pi accepts only clients that present the **code** created by the installation (you enter it here,
  next to the address) and only pages opened from `localhost`: another device or some random
  website cannot light the LEDs.
- “Show the strip on screen too” lets you try it without hardware.
- The settings apply to all profiles in this browser and are not in the data backup.
- On your home computer the app is opened from `http://localhost`. From the **online version** (HTTPS) the connection
  goes through a browser permission for the local network, present in recent Chrome and Edge, and the Raspberry Pi must
  have authorized the site: `sudo bash install.sh https://name.github.io`. With other browsers use localhost.
- **Tested only in simulation**, not with a real Raspberry Pi or strip.

### The path of lights

A light above the key removes the effort of searching, but if it never goes away you learn to chase it instead of
playing. So the path (Training → “The path of lights”) has eight stages and 26 exercises in which the light
is gradually taken away:

| Stage | What the light does |
| --- | --- |
| 1. The light points to the key | on right away |
| 2. Blue and orange: two hands | the color tells you the hand, the dim light the next note |
| 3. The light waits | comes late: the wait goes from 0.6 to 5 seconds, longer when you beat it, shorter when you miss |
| 4. Remember the lights | shows a phrase once, then goes out |
| 5. From the page to the key | the note is on the staff, the light only confirms |
| 6. Shapes: chords and scales | lights the whole shape, then you play it in the dark |
| 7. The light in time | two lights close in on the key and meet on the beat; then only on the beat; then dark |
| 8. A piece, from light to dark | every note, the first of each bar, only if you stop, none |

- The stars (two are enough to pass) count the notes found **before** the light helped, not those played with it.
- It also works without a strip: the same lights appear above the on-screen keys.
- With the strip turned on, the next exercise joins today's session. Stars are kept in the profile and merged between devices.
- Children have six games of their own in Games → “Little lights”.
- Nothing changes on the Raspberry Pi: the path and its logic are in `src/training/lights.ts`.
- The waiting times were chosen on paper: they have not been tuned on people learning.

## Offline use

`npm run dev` stays as it is: no caching, every change is visible immediately. The built version
(`npm run build`, then `npm run preview` or any static server) registers a service
worker instead, written by `vite.config.ts` with the exact list of the build's files:

- on first launch it caches the whole app (about 11 MB, including sounds, languages and audio model): from then on it works
  without a network too, except for the audio service and the LED strip, which are separate services;
- the page is always requested from the network first, so a new version shows up immediately;
- when the new version has been downloaded, the full app tells you that a new version is
  ready, with “Update now”. In the children's journey the notice does not appear: the update
  arrives the next time the app is opened.

Screens are downloaded when they are needed: at startup you get “Today” and the essentials, the rest
(sheet music, 3D hands, library, training, children's journey) on first use.

## Languages

The app is available in Italian, English, Spanish, French, German and (Brazilian) Portuguese.

- **Which language it starts in**: on first launch, the browser's language, or English if the browser
  asks for one that is not available. Anyone already using PianPiano on that device stays in Italian
  until they change it.
- **Where to change it**: in the first step of a new profile, in Settings and in the “For
  grown-ups” area. The choice applies to all profiles on the device and reloads the page.
- **What changes**: all texts, including lessons, children's stages, stickers and
  milestones; the titles of traditional pieces, written as they are known in that language
  (“Fra Martino” is “Frère Jacques” in French, “Bruder Jakob” in German and “Fray Santiago” in
  Spanish); dates, plurals and
  alphabetical order; Nomo's voice, if a voice for that language is installed in the system
  (otherwise Nomo stays silent and the speech bubbles do the talking).
- **Note names**: each language starts from the system used in its schools. “Do Re Mi” in Italian,
  Spanish, French (with “Ré”) and Portuguese (“Dó”, “Ré”, “Fá”, “Lá”); letters in English and
  in German, where B is H, B-flat is B and accidentals are written Fis, Cis, Es, As.
  Each profile can still choose the other system in Settings.
- **Hands on the keys**: the letters in the circles follow the language (D and S, R and L, D and I, D and G,
  D and E).

How they are built:

- In the code, texts are written in Italian inside `tr('…')`, with `{0}`, `{1}` in place of the
  values: `tr('Battuta {0} di {1}', 3, 8)`. The Italian text acts as the key. `rich('…')` does the
  same when there is bold text or a key in the middle of the sentence, `plural()` chooses between
  singular and plural using the language's rules, `fmt()` fills in the placeholders without translating
  (for messages aimed at people preparing content).
- Translations are in `src/i18n/locales/<language>.json`: the Italian text on the left, the
  translation on the right. If a translation is missing the Italian text appears, not a gap.
- `src/main.tsx` loads the language first and then the rest of the app: this way texts defined
  outside components (lessons, journeys, labels) are also created in the right language from the start. This is
  why changing language reloads the page.
- Each language is a separate file, downloaded only by those who use it and cached for
  offline use like the rest.
- The Python audio service writes its messages in Italian: the app recognizes them and
  shows them in the chosen language (`src/transcribe/client.ts`).

To correct or add:

```bash
npm run i18n          # how many texts are missing, left over or have different placeholders, language by language
npm run i18n -- de    # the texts missing in German, one per line
```

- **Correcting a translation**: change the value in the language file. The key, that is
  the Italian text, must not be touched.
- **Changing an Italian text** in the code changes the key: `npm run i18n` reports it as
  missing in every language, and the old translation as superfluous.
- **Adding a language**: one line in `ALL_LOCALES` and in the `Locale` type in
  `src/i18n/index.ts` (name, code, note names, hand letters) and the file
  `src/i18n/locales/<code>.json`. It appears in the menus by itself. `tests/i18n.test.ts` checks that
  every language has all the texts, and only those, with the same placeholders.

What the app has already written to the data stays in the language it was written in: the name
given to the instrument, the titles of lessons and exercises in “Recent results”, the names of
recordings. Piece titles, stickers and milestones instead follow the chosen language.

The translations were written together with the code and have not been reviewed by native
speakers: the musical terminology follows school usage in each language, but a review
is still recommended before publishing the app. Languages written from right to left
(Arabic, Hebrew) also require mirroring the layout, which is not provided for here. This
README is in English; the guides in `pi/led-strip` and `supabase` and the messages in the Python services' window
are in Italian.

## Adaptive path

Explicit rules, not a chatbot. They are in `src/adaptive/rules.ts` and the thresholds in
`src/config.ts`. The app always shows the reason for the suggestion.

| Situation detected | Suggestion |
| --- | --- |
| Mistakes concentrated in the same measures (at least 60% in one or two measures) | short loop on those measures |
| Correct pitches but irregular attacks | the same passage at reduced speed (× 0.75) |
| Stable performance for two attempts | fewer aids or a faster tempo (× 1.1) |
| Difficulty with two hands, if the parts are identified | separate hands |

Age is used only for the tone of the texts and the default session length (10, 15 or
20 minutes). The level is not inferred from age. Slowing down or asking for help does not
lower the result.

## Data and privacy

- Everything is in IndexedDB in the browser: profiles, instruments, settings, results, imported
  pieces. The chosen language is stored separately (`localStorage`), because it applies to the device and
  is needed before profiles are opened: it is not part of the data backup.
- **Microphone**: if you turn it on, the sound is analyzed on the device and discarded immediately; it is not
  recorded, saved or sent. The app keeps only the listening settings.
- **No telemetry.** There are three connections, all optional: accounts (see below), the audio service,
  on the same computer, and the LED strip's Raspberry Pi. The latter stays on the home network and transmits only LED numbers and colors. The only
  external addresses are the links to the Yamaha manuals, which open only if you click them.
- “Export all data” creates a JSON file with a schema version. Restore validates
  the file before writing.
- Deleting a profile deletes its data and only its data.
- Clearing the site's data from the browser deletes everything: export a copy first.
- **The previous name.** The app used to be called Pianova. Data backups, piece packs and the chosen language now use
  the new name (`pianpiano-export`, `pianpiano-pack`, `pianpiano.lang`), but the old ones can still be
  read. Only the name of the browser database is still `pianova`: changing it would make the
  data of existing users disappear.

### Optional accounts

Anyone who wants to can create an account, one per family, and find the same profiles on PC and phone. **Without
an account nothing changes**: no network, no data collected. Accounts use Supabase (sign-in and Postgres database);
as long as `src/account/config.ts` is empty they do not appear at all. How to turn them on, what is stored and how it is
protected: [`supabase/README.md`](supabase/README.md) (in Italian).

An administrator sees email, dates and space used, can block or delete an account, and does **not** see profile
names or progress. Everyone can download their own data and delete their account themselves.

## Architecture

```
src/
  music/        normalized model, MusicXML and MIDI import, transposition, range
  engine/       “Waits for you”, “In time”, session, metronome, passages to retry, touch
  midi/         MIDI messages, note input, Web MIDI access, simulated devices, demo
  mic/          listening through the microphone: spectrum, note recognition, capture, management
  instruments/  presets (data) and calibration
  account/      sign-in, data synchronization and merging (optional accounts)
  transcribe/   communication with the audio service, arrangement in three versions; browser/ on-device analysis
  leds/         from keys to LEDs, connection to the Raspberry Pi
  score/        mapping between musical position and sheet music cursor
  audio/        sampled piano and Web Audio synthesis for preview, metronome and keyboard
  content/      lessons, initial assessment, piece packs
  course/       age groups, program by levels, children's journeys, stickers and milestones
  i18n/         languages: tr(), plurals, language selection; locales/ one file per language
  adaptive/     rules of the path
  storage/      IndexedDB, backup and restore
  ui/           React screens and components; hands3d/ 3D hands; kid/ children's journey
public/         icons and manifest for installing the app
tests/          Vitest tests; e2e/ browser tests; editions/ reference notes from the editions
pi/led-strip/   Python service for the Raspberry Pi
audio/          Python service that recognizes notes in audio
tools/          content generator, reading of the editions (editions/), list of texts to translate, microphone test bench
```

A single musical model: positions in quarter notes, measures, tempo, durations, MIDI pitches,
parts, hand and fingering when present, stable identifiers. The engine evaluates MIDI
numbers, never text labels. MIDI input, microphone and clock are interfaces: the tests
use fake devices and a simulated clock. MIDI keyboard, microphone and on-screen keys
deliver notes to the same point (`NoteInputHub`), with the source indicated.

Stack: TypeScript, React 19, Vite 8, Vitest, `idb`. No mandatory
backend and no Electron; the optional accounts use Supabase (`@supabase/auth-js`).

## Automated tests

`npm test` runs 601 tests in 37 files. The Python services have their own: `npm run audio -- --test`
and `python -m unittest` in `pi/led-strip`.

| File | What it covers |
| --- | --- |
| `tests/midi.test.ts` | Note On, Note Off, zero velocity, pedal, permission denied, several ports, disconnection, path from the keyboard to the engine |
| `tests/wait.test.ts` | wrong note that does not advance, correct note that advances, incomplete chord, repeated notes, rests, ties |
| `tests/timed.test.ts` | separate counting of pitch and rhythm errors with a simulated clock, passages to retry |
| `tests/session.test.ts` | changing view without losing position, loops between measures, resuming, disconnection |
| `tests/cursor.test.ts` | synchronization between cursor and keyboard, metronome, preview |
| `tests/musicxml.test.ts` | reading and writing, invalid files, unhandled elements |
| `tests/import.test.ts` | MIDI files, format detection, limits, error messages |
| `tests/instruments.test.ts` | presets, calibration with 25, 49, 61, 76 and 88 keys, unknown device, notes out of range, transposition |
| `tests/storage.test.ts` | saving and restoring, isolation between profiles, changing instrument, data backup |
| `tests/content.test.ts` | base pack, manifest, library, lessons, initial assessment |
| `tests/adaptive.test.ts` | rules of the path |
| `tests/notate.test.ts` | transcription from MIDI, splitting between hands, fingering, hand position |
| `tests/hands3d.test.ts` | fingertips on the keys, bones that do not stretch |
| `tests/transcribe.test.ts` | from audio to piece, three versions, communication with the service, difficulty |
| `tests/leds.test.ts` | keys and LEDs, colors, connection and reconnection |
| `tests/lights.test.ts` | path of lights: exercises within the keyboard, light late, memory, chords, in time, stars |
| `tests/fit.test.ts` | every lesson on every keyboard size: notes within the keys, same sheet music, advice by type |
| `tests/theory.test.ts` | scales, note names and key signatures, every quiz question, hand groups, cold start, slow ending |
| `tests/training.test.ts`, `tests/recordings.test.ts` | today's session, stages, aids, review, generated exercises, recordings |
| `tests/course.test.ts` | age groups, children's journeys, stars, stickers, milestones, texts for children |
| `tests/levels.test.ts` | program by levels: entries, choice of pieces, scale tempo by age, a passed level that stays passed, next thing to do |
| `tests/articulation.test.ts` | slurs and dots in the content notation, in MusicXML writing and reading, slurs cut by an excerpt, staccato in playback |
| `tests/touch.test.ts` | legato and staccato: what the sheet music asks for, thresholds, chords, rests and repeated notes, “Waits for you” and “In time” sessions, no measurement from the microphone |
| `tests/routes.test.ts` | one address per screen, unknown addresses |
| `tests/piano.test.ts` | samples present, nearest note, playback speed, touch, initial silence |
| `tests/mic.test.ts` | spectrum; single, expected, chord and repeated notes; octaves and neighboring keys not accepted; noises and voice; metronome click; other sampling rates; flat instrument |
| `tests/micManager.test.ts` | from audio to the app's notes with the right timing; the app's sounds discarded; headphones; permission denied, microphone missing, busy, unplugged; changing microphone; “Waits for you” and “In time” practice with the microphone delay |
| `tests/account-db.test.ts` | account security rules, tested on a real Postgres (PGlite) with `supabase/schema.sql` |
| `tests/account-sync.test.ts`, `tests/account.test.ts` | synchronization between several devices, network drops, data merging, email links |
| `tests/form.test.ts`, `tests/dynamics.test.ts` | repeats, first and second endings, Da Capo, triplets; dynamics read, written and measured |
| `tests/editions.test.ts` | every piece by a known composer, note by note, against the edition |
| `tests/device.test.ts` | delay calibration, weekly rhythm, MIDI and WAV export, screen kept on |
| `tests/device-audio.test.ts` | on-device audio analysis: notes, beat, chords, filter for extra notes |
| `tests/i18n.test.ts` | language selection, placeholders, plurals, note names in each language, computer keyboard letters, complete and consistent translation files, audio service messages |

`npm run test:e2e` builds the app and tests it in Chromium with a simulated keyboard (`tests/e2e/`): first lesson,
repeats and Da Capo, dynamics, audio converted on the device, phone, children's journey, offline use
in a subfolder, languages.

On every push and every pull request `.github/workflows/check.yml` runs `npm run check`
(types, tests, build), the browser tests and the tests of the LED strip service. Dependabot
(`.github/dependabot.yml`) proposes dependency updates. The audio service tests
remain local, because they need the Python environment with the models. The same check
can be started by hand from the repository's Actions tab (“Run workflow”).

## Assumptions and decisions

- **PSR-E383 range**: 61 keys from MIDI 36 to 96, a typical value not explicitly
  stated in the manuals. The preset is marked as assumed.
- **Sheet music is always rebuilt from the internal model**, not from the original file: a
  single version of the piece for all views. In exchange, the notation may differ in
  details from the original (for example in tuplets).
- **A single tempo per piece** during practice, chosen by you; tempo changes
  written in the file are reported and ignored.
- **Saved results**: a piece counts as completed only if played in full, without
  a loop and with all the intended hands. A loop or a single hand remains an exercise.
- **Sound**: sampled piano (Salamander Grand Piano, two touch layers, one note every
  minor third; the others are obtained by shifting the nearest sample by a semitone at
  most). Only the notes within the instrument's range are loaded; until they arrive, or
  if you choose “Synthetic”, the earlier simple synthesis plays. There is no sustain pedal.
- **License of the original content**: given as CC0 1.0 in the manifest. This is a provisional
  choice, which can be changed in `src/content/pieces.ts`. The code does not yet have a
  declared license.
- **OpenSheetMusicDisplay 3.0.0** (BSD-3-Clause license) chosen after a technical trial in the
  browser: cursor and measures match the expected events on a single-staff piece
  with chords, a tie and rests and on a two-staff piece. It is loaded only
  when sheet music is needed (about 1.5 MB, 404 kB compressed).

## Known limits

- No tests with real hardware, on any browser: neither keyboards nor microphones.
- Listening through the microphone has limits of its own, listed in
  [Limits of listening through the microphone](#limits-of-listening-through-the-microphone).
- “In time” needs the tab to be in the foreground: browsers slow down hidden
  tabs and the cursor stops.
- The delay of headphones and speakers is corrected only if you measure it (“Keyboard” → “Delay
  calibration”). The tolerance for “In time” is fixed (90 ms) and is changed in `src/config.ts`.
- With the mouse the demo cannot play chords.
- Data backup and restore are covered by the automated tests; they have not been tried
  by hand in the interface.
- Importing a MusicXML file and applying a transposition have also been tried in the
  interface, in demo mode. The file was passed to the file field by a
  script: the operating system's file picker and the import of a MIDI file have
  not been tried by hand.
- Accessibility has been checked with axe (WCAG 2.1 A and AA rules) on the main
  screens of the full app and of the children's journey, with no violations. It has not been
  tested with a screen reader or by people who use one every day.
- The translations have not been reviewed by native speakers (see [Languages](#languages)).
- The course (levels, units 13–32, new children's worlds) has not been tried by people who
  are learning: difficulty and tempos were decided on paper.
- “Touch” has been tested with a simulated keyboard, not with a real instrument; the thresholds
  have not been tuned on real performances.

## Not in this version

- PDFs, photos and scans (OMR).
- Jumps to Segno and Coda.
- Pedal: neither lessons nor grading. Legato, staccato and dynamics from the microphone.
- With the microphone: backing track from the speakers, reliable recognition of what you
  play freely with two hands.
- Teacher accounts, sign-in with Google or others, changing the email address from the app.
- Languages written from right to left.
- Verified presets for other models.

## Third-party materials

- Hand model: `generic-hand` from WebXR Input Profiles, MIT license (`src/ui/hands3d/LICENSE-hand.md`).
- Instrument Sans typeface, SIL OFL 1.1 license (`src/assets/fonts/`).
- three.js, MIT license.
- `@supabase/auth-js`, MIT license.
- Basic Pitch by Spotify, model included, Apache 2.0 license
  (`src/transcribe/browser/LICENSE-basic-pitch.txt`); TensorFlow.js by Google, Apache 2.0 license.
- Mutopia Project editions, public domain (CC0).
- The build writes the licenses of all libraries included in the app to `licenze.txt`.
- Piano sounds: Salamander Grand Piano V3 by Alexander Holm, CC BY 3.0 license, shortened and
  converted with `tools/piano-samples.py` (`src/assets/piano/LICENSE-salamander.txt`).
