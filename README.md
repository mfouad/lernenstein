# Lernenstein

Learn German through songs. Lernenstein shows a song's lyrics line by line, with
a small English gloss under each word and grammar decorations (verb, noun,
connector, …), while the song plays in a YouTube player next to the lyrics.

## How content works

Lernenstein **does not host lyrics, audio or video.**

The repository contains a song **index**. Each entry holds:

| Field         | Example                                   |
|---------------|-------------------------------------------|
| `title`       | Song title                                |
| `artist`      | Artist name                               |
| `youtubeId`   | ID of an embeddable YouTube video, uploaded by the artist or the licence holder |
| `lyricsUrl`   | Link to the lyrics at an external source (e.g. [LRCLIB](https://lrclib.net)) |

When you open a song, your browser fetches the lyrics from the external source
at runtime and keeps a copy on your device, so a song you opened once still
works if the source goes away. Grammar tags, word positions and translations
are produced in your browser (a German–English dictionary built from
Wiktionary, grammar rules, and a translation model that runs locally) and
stored on your device.

Some songs also have a file in `public/glosses/` with English word meanings and
English line translations chosen by an AI model, and how hard each line is (A1 to C1). It has no German lines, and
lists the German words alphabetically. The app puts the meanings in place once your
browser has fetched the lyrics; if they cover every word, the dictionary below
isn't downloaded.

The dictionary is one file, `public/dict/de-en.json` (about 14.5 MB, about
3 MB gzipped). The app downloads it the first time you open a song, keeps it in
IndexedDB and downloads it again only when a new build changes it.

Public-domain songs and poems (folk songs, Goethe, Heine, Rilke) are the
exception: their texts and annotations ship with the app in `public/pd/`.

## Links

Every song and mode has its own address:

| Path | Opens |
|---|---|
| `/` | The library |
| `/songs/<slug>` | A song or poem, line by line |
| `/songs/<slug>/table` | Full lyrics |
| `/songs/<slug>/quiz` | Quiz: fill in the missing words from memory |
| `/songs/<slug>/write` | Write from memory |
| `/studio`, `/studio/<slug>` | The Studio, where you add, edit and share your own songs |
| `/shared#<data>` | A song someone shared |

Add `?line=12` to a song's address to open it at that line. The host must send
unknown paths to `index.html` (`wrangler.jsonc` does).

## Your own songs

On the published site the Studio adds and edits your own songs only; the built-in
ones can be edited on localhost, where **Save to project** writes them to
`data/library.json` (while `npm run dev` runs). Until then, edits stay in the browser.
Your songs are kept in your browser's `localStorage`; there is no server. The library marks them "On this device" (or with who shared them) and can show only
those.

**Mistimed lyrics:** in the Studio, **Time to video** corrects fetched lyrics. Pause where a line
starts, select the line and press S; one line is enough if everything is off
by the same amount. The corrections are saved as sync points with the song.

**Your own lyrics:** type or paste them (plain or LRC) in the Studio's Lyrics box, or
change the fetched ones there. Then use **Time to video**: for each line, pause
where it starts and press S (or press S along with the playing song). The text stays on your computer: in the browser and, under `npm run dev`, by itself in
`public/lyrics/` (git-ignored, and left out of the build). `data/library.json` only gets an
id (`own:…`), and the published site shows such songs with the video but without lyrics. For everyone to have them,
publish the lyrics on [LRCLIB](https://lrclib.net): under `npm run dev`, "Publish on LRCLIB"
below the lyrics does that and then uses the new link. Only publish what you are allowed to.

The heart on a song puts it in **Favourites**, at the top of the library. That list is
kept in `localStorage` too.

Built-in songs are shared by their address (above). For your own songs, **Share**
(in the library, the player and the Studio) makes a link with the song's index entry in it (title,
artist, YouTube id, lyrics link, sync points) and, if you like, your name or X
handle. The lyrics are not in the link. Whoever opens it gets the song, fetched
from its sources, and can save it to their own library.
On localhost the same box also exports `data/library.json`.

Where the Studio's files go (on localhost):

| File | From | Put it in |
|---|---|---|
| `library.json` | Share → Export library.json | `data/library.json` (**Save to project** does this for you) |
| `<slug>.json` | AI meanings → Download | `public/glosses/` (the Studio already saves it there) |
| `lernenstein-backup-<date>.json` | Download all | Nowhere in the project: keep it for yourself, and use **Import** to restore it |

The backup has the whole library, the lyrics fetched so far, AI meanings, sync
points, favourites and words. Because of the lyrics, don't commit or publish it.

## Development

```bash
npm install
npm run dev        # app at http://localhost:5173
npm test           # unit and component tests
npm run test:e2e   # browser tests (Playwright)
npm run build:dict # rebuild public/dict/de-en.json from Wiktionary data
                   # (needs .cache/kaikki-de.jsonl, see scripts/build-dict.ts)
npm run build:pd   # rebuild the public-domain fixtures
npm run ai:compare # compare language models on invented sentences
npm run ai:pd      # word meanings from a model, for a public-domain song
```

### Word meanings from a language model

A model on [OpenRouter](https://openrouter.ai) can pick the meaning each word has
in a song. Copy `.env.example` to `.env` and add a key. While `npm run dev`
runs, the Studio then has **AI meanings** for every song with a lyrics link; it
also asks for line translations and each line's level from A1 to C1, with a short reason (shown when you hover over the
level), in a separate request. The rules for the levels are in `src/ai/levels.ts`. The result is saved in
`public/glosses/<slug>.json`: check it, commit it, and it is on the site with the
next deploy. **Download** gives you the same file. The key stays on your
machine. For public-domain songs, `npm run ai:pd -- <slug>` saves the meanings
and `npm run build:pd` puts them on the site.

**Rights:** only YouTube videos uploaded by the artist or the licence holder are
accepted, so that the views and any ad income go to them. To report a copyright
violation, use "Report a copyright violation" on the song's page, or
[open an issue](https://github.com/mfouad/lernenstein/issues/new?title=Copyright%3A%20).

Playback uses the official
[YouTube IFrame Player API](https://developers.google.com/youtube/iframe_api_reference)
and follows YouTube's terms: the player stays visible and nothing is
downloaded.

## License

The code is released under the [MIT License](LICENSE).

The MIT License covers only this project's code and song index. Lyrics, audio
and video belong to their respective rights holders and are not part of this
project. The translation files in `public/glosses/` are derived from lyrics and
are not covered by the MIT License either.

The dictionary in `public/dict/` is derived from Wiktionary via kaikki.org and
is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
(see `public/dict/ATTRIBUTION.md`). Public-domain texts in `public/pd/` name
their source in each file.
