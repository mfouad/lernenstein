# CLAUDE.md

## Content rule: no copyrighted material in the repo

This is an open-source (MIT) project. **Never add lyrics or any other
copyrighted material to the repository**, not even a single line, as sample
data, test fixtures, seed files, screenshots, docs or code comments.

This includes:
- Song lyrics, full or partial, in any language
- Audio, video, album art or artist photos
- Content scraped or copied from lyrics sites

The repo may only contain a song **index**: `title`, `artist`, `youtubeId`,
`lyricsUrl` (a link to LRCLIB or another external source). Lyrics are fetched
at runtime in the user's browser. What is derived from them stays on the user's
device, except the translation files described below.

For tests, demos and examples, use **invented placeholder text** that you
write yourself (e.g. "Ich gehe heute in den Park"), never real song lines.

### Exceptions

- **Public-domain texts** (author dead more than 70 years, or traditional
  folk songs with no known author) may live in `public/pd/<slug>.json`, with
  full annotations. Each file names its source and, for a known author, the
  death year. Check the dates before adding one: Hesse (†1962) and Kästner
  (†1974) are *not* public domain.
- **Translation files** (`public/glosses/<slug>.json`), written by the Studio in
  `npm run dev`, may hold the English word meanings and English line
  translations of a song, and each line's level (A1 to C1) with a short reason that
  names only the grammar ("Dativ + Perfekt"), never words of the line. They must never hold the
  German text: no German lines,
  and the German words only as an alphabetical list. Only a meaning that differs
  from the word's usual one in that song may have positions (`at`). `toFile()` in
  `src/ai/glosses.ts` writes this format; don't add fields that would let someone
  rebuild the lyrics. This is only for these files: translations of real lyrics
  still don't belong in tests, docs, comments or examples.
- **The dictionary** (`public/dict/de-en.json`) is built from Wiktionary data
  (CC BY-SA, credited in `public/dict/ATTRIBUTION.md`). It may cover words
  that appear in songs, but only as an unordered word list: no line numbers,
  word order, counts or anything else that ties a word to a song.
  `npm run build:dict` builds it from all of German Wiktionary and also writes
  its version to `src/analysis/dictVersion.json`; rerun `npm run build:pd`
  afterwards.
- Lyrics typed into the Studio (source `own`) stay on this machine: in the browser's
  database and in `public/lyrics/`, which is git-ignored and removed from the build.
  The library entry holds only an `own:<id>` key. Never commit or deploy that folder.
- The Studio's **Download all** backup holds fetched lyrics. It is for the person
  who made it: never commit one (`lernenstein-backup*.json` is git-ignored).
- Build scripts may fetch lyrics to collect the dictionary's word list, but must never
  write the lyrics, or anything derived from them other than the word list, to
  disk.

## Dependencies

Ask before adding any dependency. Don't hand-build what a popular library
already does.

If a task seems to need real lyrics in the repo, stop and ask instead.

## YouTube

Accept only videos uploaded by the artist or the licence holder, so that they earn from
the views. Use only the official IFrame Player API. Keep the player visible (at least
200×200 px), don't overlay it, don't hide ads, and never download or extract
audio or video.
