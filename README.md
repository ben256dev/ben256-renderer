# A Markdown variant for articles

This repository is a variant of [pandoc](https://pandoc.org) Markdown for technical articles: code blocks that show
changes as diffs, copy buttons that copy just the part that matters, colored text and math, worked steps, and
interactive widgets with slide walkthroughs. It's the syntax and what makes it work:

- `filters/`: pandoc Lua filters that turn the syntax into HTML,
- `highlight/`: build-time code highlighting with highlight.js (plus a C3 grammar),
- `web/`: the browser script and styles the features need (`article.js`, `features.css`, and the code, copy-button
  and widget-button styles).

`templates/default/` is an example page around it (template, theme and theme toggle). A site can use it as is, or
pass its own template and theme: only the files above define the variant.

## Using it

Add it to a site, usually as a git submodule, and install highlight.js once:

```sh
git submodule add https://github.com/ben256dev/ben256-renderer.git renderer
(cd renderer/highlight && npm ci)
```

Render a page with one of the two pandoc defaults files:

```sh
pandoc --standalone --defaults=renderer/defaults/final.yaml \
  --template=renderer/templates/default/template.html \
  --metadata site_key=mysite --metadata site_name="My Site" \
  --css=/article-style.css --css=/article-code.css \
  --css=/article-widget-button.css --css=/article-copy-button.css \
  article.md -o article.html
```

- `defaults/final.yaml` runs every filter, including image placeholders (`lqip.lua`, needs ffmpeg) and code
  highlighting (`hljs.lua`, needs node).
- `defaults/fast.yaml` leaves those two out, for quick previews.
- Filters you pass before `--defaults` run before the renderer's, those after it run after. `filters/links.lua`
  (not in either defaults file) points links to other `.md` files at their `.html` pages.

Serve these next to the pages (the names above are only what the default template's examples use):

| File | What it is |
| --- | --- |
| `templates/default/theme.css` + `web/features.css` | page theme, then the features' styles (concatenated into `article-style.css` above) |
| `web/code-theme.css` | code colors (dark; `features.css` has the light ones) |
| `web/copy_button.css`, `web/widget_button.css` | the copy and widget buttons |
| `web/article.js` | the features' behaviour, served at `/article.js` |
| `templates/default/theme.js` | the default template's theme toggle, served at `/theme.js` |

The default template reads `site_key` (the prefix of what it stores in `localStorage`, such as `<site_key>_theme`),
`site_name`, `favicon`, `home_logo_src`, `sidebar_nav_html` and the usual `title`, `author`, `date` and
`description`; the comment at its top lists them all. It loads MathJax only on pages that have math.

`tests/run.sh` renders `examples/features.md`, a page using every feature, and checks the HTML.

### For your own template and theme

- `article.js` expects the article in an `<article>` element (`data-article-page` turns on live reload), and the
  lightbox and widget overlay elements of the default template (`.lightbox`, `.widget-page-overlay`).
- `features.css` reads `--text`, `--muted`, `--line`, `--accent`, `--panel-2` and `--top-control-text` from the
  page theme, and defines the rest (`--text-<color>`, `--widget-*`) itself, for dark pages and for
  `<html data-theme="light">`.
- After it sets up an article, `article.js` fires an `article-ready` event on `document`, with the article as
  `event.detail.article`. It fires again when a live reload swaps in a new version (`event.detail.reloaded`), so
  a site can add its own things to the article there.
- Widgets get the theme from the page: the default `theme.js` posts `{ type: "theme-change", theme, properties }`
  to every iframe when the theme changes, and fires the same `theme-change` event on `window`.

## The syntax

### Code blocks

Fenced code blocks with a language tag are highlighted at build time. Use the real language (`go`, `c3`, `hlsl`,
`bash`), never `diff`: highlight.js has no HLSL grammar, so `hlsl` is highlighted as C++, and C3 has its own
grammar here. Tabs are shown 4 columns wide (keep them with pandoc's `--preserve-tabs`).

**Copy targets.** `%%text%%` inside a code block marks what the copy button copies, instead of the whole block.
The markers disappear, and the targets flash when the pointer enters the block:

````md
```bash
cd renderer && %%make install%% && cd ..
```
````

**Diff blocks.** Lines starting with `+` are added, lines starting with `-` removed, the rest is unchanged context:

````md
```c3
fn void main()
{
-	io::printn("hello");
+	io::printn("hello, world");
}
```
````

Each hunk (a run of `-` lines, the `+` lines right after it, or both) reads as plain code under a dim `@@ −N +M @@`
line: removed lines hidden, added lines unmarked. Clicking that line shows the hunk as a diff, and the copy button
then copies only the added lines of the open hunks; closed, it copies the new version of the code. A `+` run
followed by a `-` run is two hunks. Without JavaScript, and in blocks with copy targets, the block shows as a full
diff.

- The marker is the first character, then the line exactly as it is in the code (tabs stay tabs).
- Show 1–3 unchanged lines around the change, enough to find the spot.
- Replaced lines get `-` then `+`: the `-` lines first.
- One hunk per block. A change in two places is two blocks, each with a sentence in front.
- Brand-new code that stands alone (a new function or file) is a plain block, and the text says where it goes.
- **Any** line whose first character is `+` or `-` is a diff line, so a plain block can't have a line starting
  with `-1` or a Markdown list item. Whatever follows the marker is kept: `+ bin/` adds the line ` bin/`.

### Colored text

```md
[a palette color]{.red}
[an exact color]{color=#f6511d}
[the same as \textcolor[RGB] in math]{color="rgb(246,81,29)"}
```

The palette is `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple`, `pink` and `gray`, each with a shade
for dark pages and one for light ones. In math the same names are macros: `$\blue{x}$`. Prefer palette names:
exact colors are the same in both themes.

### Abbreviations

```md
[NDC]{abbr="Normalized Device Coordinates"}
```

becomes `<abbr title="Normalized Device Coordinates">NDC</abbr>`.

### Math variables

To stop typing `\purple{x}` everywhere, declare variables in HTML comments:

```md
<!-- let x = purple -->      from here on, x in math is \purple{x}
<!-- let u = green vec -->   u is the vector \green{\vec{u}} (or hat, bar, ...)
<!-- let E = \blue{E} -->    any TeX, inserted as written
<!-- let \theta = red -->    control-sequence names work too, and so does h_1
<!-- unlet x -->             later math leaves x alone
```

A declaration applies from where it appears until it is redefined or unlet, in math only. Matching is by TeX token,
so the `x` in `\max` never matches. The arguments of color macros, `\text{}`, `\mathrm{}`, `\begin{}`/`\end{}`
and `{{name}}` placeholders are left alone. `filters/tex_vars.lua` holds the rules, in plain Lua, so an editor
plugin can use them too.

### Headings

Section headings (`##` and below) get a link icon that copies their URL. Give headings you link to a stable id:
`### Formula for $x$ {#formula-for-x}`.

### Worked steps

`::: steps` pairs each run of text with the display math after it, in two columns (stacked on phones), numbered:

````md
::: steps
Start from the definition.

$$
a^2 + b^2 = c^2
$$

Subtract $b^2$ from both sides.

$$
a^2 = c^2 \gray{-\, b^2}
$$
:::
````

`::: {.steps .unnumbered}` hides the numbers. Gray out the operation between two equation lines with `\gray{}`.

### Widgets and videos

A link with the `widget:` scheme embeds a page (an interactive widget) in an iframe, with the link text as caption:

```md
[Drag the point](widget:/widgets/circle "square")
```

The title takes `square`, `ratio=16/9` (or `aspect=`), `height=`, `pad=`, `no_tip` and `tip="..."` (passed to the
widget as `?tip=`). Widgets are numbered I, II, III, ... in reading order. Videos use the `video:` scheme:
`[Caption](video:youtube/ID "ratio=16/9")`.

### Walkthroughs

A walkthrough is a widget with slides of text beside it:

````md
::: walkthrough
[The widget](widget:/widgets/circle "square")

The first slide.

---

The second slide.

::: right
$x = {{x:2}}$
:::
:::
````

Slides are split by `---` lines, with a blank line above each. A slide's `::: right` div goes beside it, and its
`{{name}}` or `{{name:digits}}` placeholders are filled with values the widget posts. If one widget is used in two
walkthroughs, tell them apart with `::: {.walkthrough section=name}`.

### Images

With `final.yaml`, each image gets a blurred placeholder inlined in the page and links to the full image, which
opens in a lightbox. Set `LTHUMB_WIDTH` for the placeholder width (default 900) and `LQIP_CACHE_DIR` for where
placeholders are cached (default `.lqip-cache`).

## License

MIT, see `LICENSE`. `web/code-theme.css` is the Atom One Dark theme of
[highlight.js](https://github.com/highlightjs/highlight.js), under BSD 3-Clause: see `web/code-theme.LICENSE`.
