<div align="center">

<img src="icons/icon-128.png" width="88" alt="">

# Classroom Downloader

**Get every file out of a Google Classroom, sorted into folders, without opening them one by one.**

A small hobby extension for Chromium browsers. No API key and no setup:<br>
it uses the Google account you're already signed in with.

<img src="docs/buttons.png" width="640" alt="A Classroom post with a download button on each attachment. Two are ticked as saved.">

</div>

## Two ways to download

<img src="docs/popup.png" width="300" align="right" alt="The popup, listing a class's files by post with checkboxes and a Download button.">

**One file.** Every attachment in Classroom gets its own download button. It turns into a tick once the file is saved.

**A whole class.** Open **Classwork** and click the extension's icon. It scrolls the page, opens every post, and lists what it finds. Untick what you don't want, then download the rest.

Files you already saved start unticked, so next week you only get what's new.

Everything lands in tidy folders:

```text
Downloads/Classroom/
└── Analyse 2A/
    ├── Chapitre 1 Intégrales/
    │   ├── Cours intégrales.pdf
    │   └── Notes.pdf
    └── TD 2/
        └── Grades.xlsx
```

<br clear="right">

## What you get

| In Classroom | On your computer |
| :-- | :-- |
| PDF, Word, ZIP, images and other files | The original file |
| Google Docs, Slides, Drawings | PDF |
| Google Sheets | XLSX |
| Forms, Drive folders, YouTube, web links | Listed, but not downloaded |
| Files with downloading turned off | Marked "not allowed" |

## Install

1. Download this repository, or clone it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the project folder.
4. Reload any Classroom tab that was already open.

## How it works

There is no build step and there are no dependencies, just a few plain JavaScript files.

| File | Job |
| :-- | :-- |
| `links.js` | Recognises Drive and Docs links and builds their download addresses |
| `page.js` | Reads class names, post titles and file names from the page |
| `buttons.js` | Adds the button to each attachment |
| `scan.js` | Opens every post and collects the files for the popup |
| `worker.js` | Runs the downloads, four at a time, and picks the folders |

It only clicks controls that open a post or show more, never **Turn in** or the ⋮ menus. Your files go straight from Google to your computer; nothing is sent anywhere else.

## Test

```sh
PLAYWRIGHT=/path/to/playwright-core node test/e2e.mjs
```

This runs the extension in a temporary Chromium against a made-up Classroom, so it needs no Google account. It takes about 10 seconds.

## Good to know

Google can redesign Classroom at any time, and that may break this. If files stop showing up, `page.js` and `scan.js` are the places to look.

This project isn't affiliated with Google.

## License

[MIT](LICENSE)
