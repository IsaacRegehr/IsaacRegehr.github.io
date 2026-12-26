# My website

**https://isaacregehr.github.io**

## What to edit

- **About text:** `_about/about.md`
- **Ceramics:** one file per piece in `_ceramics/`
- **Printmaking:** one file per print in `_printmaking/`
- **Philosophy:** one file per writing in `_philosophy/`
- **Name:** `_config.yml`
- **Contact details (email, phone, LinkedIn):** `_contact/contact.md`
- **Profile photo:** put it in `files/`, and set `photo:` at the top of `_about/about.md`
- **Résumé:** put the PDF in `files/`, and set `resume:` at the top of `_about/about.md`

Don't touch the other folders.

## Add a ceramics piece or a print

1. Put the photo in `files/ceramics/` (or `files/printmaking/`)
2. Copy any file in `_ceramics/` (or `_printmaking/`), rename it, and change it:

```
---
title: Blue Bowl
image: blue-bowl.jpg
price: "$40"
sold: no
---
Stoneware, blue glaze.
```

- `sold: yes` shows a red "sold" tag and crosses out the price; `sold: no` shows "available".
- Leave a line empty (`title: ""`, `price: ""`) or delete `sold:` to hide it.
- Pieces show in the order of their file names: `1-raku-cups.md` comes before `2-blue-cup.md`. Rename the files to change the order.
- The line under the Ceramics photos about buying uses the email in `_contact/contact.md`.

## Add a writing

Copy any file in `_philosophy/`, rename it, and change it:

```
---
title: On Time
link: https://example.com/my-essay
date: 2025-03-14
---
A short summary.
```

For a PDF: put it in `files/writings/` and write `link: my-essay.pdf`

To give a writing its own page on the site, leave out `link:` and write the whole text below the dashes. The summary then goes in `blurb:`:

```
---
title: On Time
blurb: A short summary.
date: 2025-03-14
---
The whole writing goes here.
```

Text between `[?` and `?]` shows in red, to mark a word that needs checking.

## Tips

- Keep the `---` lines.
- Put a space after each `:`
- File names: no spaces, no capitals. `blue-bowl.jpg`, not `Blue Bowl.JPG`
- Writings: newest `date` shows first.

## Publish your changes

First time only:

```
git clone https://github.com/IsaacRegehr/IsaacRegehr.github.io.git
cd IsaacRegehr.github.io
```

Every time:

```
git pull
git add .
git commit -m "say what you changed"
git push
```

The site updates in a minute or two.

## Preview on your computer (optional)

First time only:

```
bundle install
```

Every time:

```
bundle exec jekyll serve --livereload
```

Open http://localhost:4000 in your browser. Stop with `Ctrl+C`.

If you change `_config.yml`, stop and start it again.
