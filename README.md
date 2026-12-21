# Hob

**A cleaner, British/metric frontend for [Mealie](https://github.com/mealie-recipes/mealie).**

Mealie is a great self-hosted recipe manager, but its interface is busy and everything comes out in cups, ounces and °F. Hob is a new frontend that sits in front of it. Mealie still stores everything (recipes, photos, meal plans, shopping lists), and Hob gives you a quieter, faster app on top. Every recipe is in grams, millilitres and °C, and Hob adds features Mealie doesn't have, such as a pantry, PDF export and a proper cook mode.

![Recipe grid](docs/screenshots/home.webp)

- **No framework, no build step.** The server is plain Python plus one small PDF library. The frontend is plain JavaScript modules.
- **Works on a phone.** Bottom navigation on small screens, big tap targets, and a cook mode that keeps the screen awake.
- **Light and dark.** It follows your device setting.
- **Your data stays in Mealie.** Stop Hob and Mealie carries on as before.

---

## Contents

- [Features](#features)
  - [Recipes](#recipes)
  - [Recipe page](#recipe-page)
  - [Cook mode](#cook-mode)
  - [Pantry: what can I make?](#pantry-what-can-i-make)
  - [Meal plan](#meal-plan)
  - [Shopping list](#shopping-list)
  - [PDF export](#pdf-export)
  - [Adding recipes](#adding-recipes)
  - [Editing](#editing)
  - [British and metric, everywhere](#british-and-metric-everywhere)
  - [On a phone, and in the dark](#on-a-phone-and-in-the-dark)
- [Install](#install)
- [Configuration](#configuration)
- [Development](#development)
- [How it works](#how-it-works)
- [API](#api)
- [Licence](#licence)

---

## Features

### Recipes

The home page is a grid of every recipe, with its photo, total time and servings.

- **Search** by name, ingredient or tag. Ingredient search also looks inside food names, which Mealie's own search skips, so "chorizo" finds every recipe with chorizo in it. Press <kbd>/</kbd> to jump to the search box.
- **Filter** by category with one tap. Each chip shows how many recipes it has.
- **Sort** by newest, A–Z or quickest. Hob remembers your choice.
- **Random** picks a recipe for you when you can't decide.
- Search, filter and sort are kept in the address, so the back button and bookmarks work.

### Recipe page

![Recipe page](docs/screenshots/recipe.webp)

- Photo, categories, description (with *Read more* for long ones), prep, cook and total times, and servings.
- **Scale the servings** with − and +. Every amount updates as you go, with sensible rounding: grams and millilitres round to tidy numbers, 1000 g becomes 1 kg, and 3 tsp becomes 1 tbsp.
- **Tick what you've already got.** Ticked ingredients are struck through and stay ticked while the tab is open. Anything in your [pantry](#pantry-what-can-i-make) is ticked for you and labelled *in your pantry*.
- **Export what I need** turns the unticked ingredients into a list you can copy, download as text or PDF, or share.
- **Add to shopping** opens a checklist with the amounts already scaled. Things you've ticked, plus salt, pepper, oil and water, start unticked.
- **Plan** puts the recipe on any of the next 14 days.
- **Download as PDF** (the page icon) saves a printable copy at the servings you've chosen. See [PDF export](#pdf-export).
- **Tap a step** in the method to mark it done.
- Notes, nutrition per serving (with salt worked out from sodium, as UK labels show it), tags, and a link back to the original site.

![Ingredients and method](docs/screenshots/recipe-method.webp)

### Cook mode

<img src="docs/screenshots/phone-cook.webp" width="280" align="right" alt="Cook mode on a phone">

**Start cooking** opens a full-screen, step-by-step view made for the kitchen:

- One step at a time in large text, with **Back** and **Next** buttons.
- **Timers.** Any time in a step ("simmer for 40 minutes", "5–7 min", "an hour") becomes a button that starts a countdown. Several timers can run at once, they can be paused, and they keep counting while you move between steps or close cook mode.
- **Ingredients for this step.** Hob works out which ingredients each step uses and shows them under it, scaled to your servings. The **Ingredients** button opens the full list.
- **Keeps the screen awake**, even over plain HTTP, where the browser's Wake Lock API isn't available.

<br clear="right">

### Pantry: what can I make?

![Pantry](docs/screenshots/pantry.webp)

Tell Hob what's in the cupboard, and it tells you what you can cook.

- Add items one at a time or several at once ("eggs, rice, tinned tomatoes"). The box suggests foods from your own recipes as you type.
- **Often in your recipes** lists the ingredients your recipes use most, each ready to add with one tap.
- **What can I make?** sorts recipes into **Ready to cook** (you have everything) and **Missing a few things** (three or fewer missing), and lists exactly what's missing. **Show more** lists every recipe that uses something you've got.
- **Matching is smarter than plain text.** "Onions" matches "red onion", and "parmesan" matches "parmesan cheese". But "garlic" doesn't match "garlic powder", "onion" doesn't match "spring onion", and "potatoes" doesn't match "potato starch". Plurals are handled, and salt, pepper, oil and water always count as things you have.
- On recipe pages, pantry items are ticked for you once. If you untick one (because you've run out, say), it stays unticked.

The pantry is Hob's own: it's saved in `data/pantry.json`, not in Mealie.

### Meal plan

![Meal plan](docs/screenshots/plan.webp)

- One week at a time, **Monday to Sunday**, with today highlighted. Arrows move between weeks.
- Add a recipe to any day by searching for it, or add a plain note such as "Takeaway" or "Leftovers".
- Meal types use British names: Breakfast, Lunch, **Tea**, Side, Snack, **Pudding** and Drink.

### Shopping list

<p>
<img src="docs/screenshots/phone-list.webp" width="260" alt="Shopping list on a phone">
<img src="docs/screenshots/export.webp" width="560" alt="Exporting the shopping list">
</p>

- Items added from recipes show their amount, what they are, any note, and **which recipe** they're for.
- Add your own items ("2 lemons"). Tick things off as they go in the trolley, then **Clear** removes the ticked ones.
- **Export** gives you the unticked items as plain text to copy into a message or notes app, as a **.txt** file, or as a **PDF** checklist to print. **Share** appears where the browser supports it.

### PDF export

![PDF export: a recipe and a shopping list](docs/screenshots/pdf.webp)

Real PDF files, made on the server, so they look the same on every device.

- **Recipes:** on A4, the title, category, description, times and photo at the top, then the ingredients and method side by side. Notes, nutrition and a link to the source follow. Amounts are at the servings you chose, and the PDF notes it when you've scaled the recipe ("Scaled for 6 (recipe serves 4)"). Long recipes run onto more pages, each with page numbers.
- **Lists:** the shopping list, or a recipe's *what I need* list, as a checklist with tick boxes. Long lists switch to two columns.
- Photos are cropped and compressed, so a recipe PDF is usually about 150 KB. Characters the font can't draw, such as emoji in TikTok captions, are left out rather than printed as boxes.

### Adding recipes

![Add a recipe](docs/screenshots/add.webp)

Three ways in, and all of them end up British and metric:

1. **From a link.** Paste the address of almost any recipe site, such as BBC Good Food, RecipeTin Eats or most food blogs. Mealie's scraper reads the page, then Hob converts the units. **TikTok** links work too: Hob reads the recipe from the video's caption. If you paste a link that's already in your library, Hob opens the existing recipe instead of making a copy.
2. **Paste text.** Paste a whole recipe, such as an Instagram caption, a message from a friend or a page from a document. Hob finds the title, the ingredients and the method, and tells you what it found as you paste ("Found 9 ingredients · 6 steps") before you continue.
3. **Type it in.** Start from a blank recipe.

New recipes with a name that's already taken get " (2)" added, so nothing is overwritten.

### Editing

![Editor](docs/screenshots/editor.webp)

The editor is plain text, not a form with a box per ingredient:

- **Ingredients:** one per line, such as `500 g beef mince, preferably 10% fat`. Paste a whole list at once. A line starting with `# ` begins a section ("# For the sauce").
- **Method:** one step per paragraph, with `# ` headings for sections too.
- **Notes**, photo (upload one or paste a link), servings, prep, cook and total time, categories and tags.
- Saving parses each ingredient into amount, unit and food, the same way Mealie does, so scaling, shopping lists and the pantry all work. It also applies the metric and British conversion.
- You're warned before leaving with unsaved changes, and **Delete** asks first.

### British and metric, everywhere

Every import and every save runs through Hob's converter (`metric.py`):

| In the recipe | In Hob |
|---|---|
| `2 cups flour` | `250 g flour` (a density table covers common ingredients) |
| `1 cup milk`, `8 fl oz` | `240 ml` |
| `1 lb beef`, `4 oz cheese` | `450 g`, `110 g` |
| `350°F` | `180°C (160°C fan)` |
| `9x13 inch pan`, `1-inch pieces` | `23 x 33 cm pan`, `2.5 cm pieces` |
| `cilantro`, `zucchini`, `eggplant`, `scallions`, `broil` | `coriander`, `courgette`, `aubergine`, `spring onions`, `grill` |
| ingredient `1 can tomatoes`, `1 stick butter` | `1 tin tomatoes`, `110 g butter` |

The conversion is idempotent: running it on a recipe that's already metric changes nothing. Times are cleaned up too ("PT1H20M" becomes "1 hr 20 min").

### On a phone, and in the dark

<p>
<img src="docs/screenshots/phone-recipe.webp" width="23%" alt="Recipe on a phone">
<img src="docs/screenshots/phone-ingredients.webp" width="23%" alt="Ingredients with pantry ticks">
<img src="docs/screenshots/phone-pantry.webp" width="23%" alt="Pantry on a phone">
<img src="docs/screenshots/phone-recipe-dark.webp" width="23%" alt="Dark mode">
</p>

- Navigation sits at the bottom of the screen on phones and along the top on bigger screens.
- **Add to home screen** gives it an icon and opens it full screen (Hob has a web app manifest).
- Dark mode follows your device setting.
- Copy buttons work over plain HTTP, which matters on a home network without HTTPS.

---

## Install

You need Docker with the compose plugin.

```sh
git clone https://github.com/ceriwestcott/hob.git
cd hob
cp .env.example .env
docker compose up -d --build
```

The compose file runs two containers:

| Container | What |
|---|---|
| `hob-mealie` | Mealie (pinned image digest), with its data in `./mealie-data`. It has no port of its own. |
| `hob` | Hob, on port **8540**. It shares `hob-mealie`'s network, so it reaches Mealie on `127.0.0.1:9000`, and nothing else can. |

First run:

1. `hob` won't start until it has an API token. To make one, open Mealie directly once: temporarily add `- "9000:9000"` under `hob-mealie`'s `ports`, run `docker compose up -d`, and go to `http://<server>:9000`. Then make your account.
2. In Mealie, go to **Profile → API Tokens** and create a token.
3. Put it in `.env` as `MEALIE_TOKEN=…`, remove the temporary port, and run `docker compose up -d`.
4. Open **`http://<server>:8540`**.

**Already running Mealie?** Either copy its data folder into `./mealie-data` before the first start (stop Mealie first, so its database isn't mid-write), or delete the `hob-mealie` service and point `MEALIE_URL` at your existing Mealie.

## Configuration

Environment variables for the `hob` container:

| Variable | Default | |
|---|---|---|
| `MEALIE_TOKEN` | *(required)* | Mealie API token. Keep it in `.env`, which git ignores. |
| `MEALIE_URL` | `http://127.0.0.1:9000` | Where Mealie is. |
| `PORT` | `8540` | Port Hob listens on. |
| `HOB_FONT_DIR` | `/usr/share/fonts/truetype/liberation` | Fonts for PDFs (Liberation Sans and Mono, installed in the image). |

The `hob` container uses up to about 90 MB of memory while making PDFs, and its limit is 192 MB. Mealie's limit is 640 MB.

## Development

```
server.py        HTTP server: static files, Mealie proxy (allowlist), /hob/* endpoints
metric.py        US → British/metric conversion (pure functions)
textparse.py     Turns pasted text and captions into title / ingredients / steps
pantry.py        Pantry storage (data/pantry.json) and ingredient matching
pdf.py           Recipe and checklist PDFs (fpdf2)
static/          The frontend: index.html, js/ (ES modules, one file per view), app.css
src/app.css      Tailwind v4 source for static/app.css
build-css.sh     Rebuilds static/app.css
```

- **Frontend changes** go live when you reload, because `static/` is bind-mounted.
- **Styles:** after changing classes in `static/`, run `./build-css.sh`, or `./build-css.sh --watch` while you work. On first use it downloads the standalone Tailwind CLI into `tools/`, so you don't need Node.
- **Python changes:** run `docker compose up -d --build hob`.

## How it works

```
browser ──▶ hob :8540 ──▶ hob-mealie :9000
             │  static app (JS modules)
             │  /api/*  → Mealie, allowlisted paths only, token added by the server
             │  /hob/*  → Hob's own endpoints (import, save, pantry, PDF…)
             └  data/pantry.json
```

- The browser never sees the Mealie token. Hob adds it to each request it passes through, and only for a fixed list of API paths (recipes, categories and tags, photos, meal plans, shopping lists).
- Imports and saves go through Hob, so everything is converted to British and metric before Mealie stores it.
- Full recipes are cached in memory, keyed on Mealie's `updatedAt`, so pantry matching and ingredient search don't re-fetch every recipe each time.

## API

Hob's own endpoints, alongside the proxied Mealie API:

| Method | Path | |
|---|---|---|
| GET | `/hob/health` | Hob is up, and Mealie's version |
| GET | `/hob/search?q=` | Recipe IDs matching name, tag or ingredient |
| POST | `/hob/import-url` | `{url}`: import from a site or a TikTok link |
| POST | `/hob/import-text` | `{text}`: import pasted text |
| POST | `/hob/preview-text` | `{text}`: what would be imported, without saving |
| GET | `/hob/edit/<slug>` | A recipe as editor text |
| POST | `/hob/save` | Save from the editor (creates or updates) |
| POST | `/hob/image/<slug>` | Upload a photo (raw body) |
| POST | `/hob/image-url/<slug>` | `{url}`: set the photo from a link |
| POST | `/hob/metric/<slug>` | Re-run the metric conversion on a recipe |
| GET / POST | `/hob/pantry` | List, or `{add: [...]}`, `{remove: [...]}`, `{clear: true}` |
| GET | `/hob/pantry/recipes` | Have and missing ingredients for every recipe |
| GET | `/hob/pantry/suggest` | Foods common in your recipes that aren't in the pantry |
| GET | `/hob/pantry/recipe/<slug>` | Which of a recipe's ingredients are in the pantry |
| POST | `/hob/pdf/recipe` | Recipe PDF (the frontend sends the recipe as displayed) |
| POST | `/hob/pdf/list` | `{heading, subheading, lines}`: checklist PDF |

## Licence

MIT. See [LICENSE](LICENSE).

Mealie is a separate project with its own licence (AGPL-3.0). Hob only talks to Mealie over its API and doesn't include any Mealie code. The screenshots show recipes from their original sites, which are credited on each recipe page.
