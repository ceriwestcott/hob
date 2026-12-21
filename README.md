# Hob

**A cleaner frontend for [Mealie](https://github.com/mealie-recipes/mealie), in metric or imperial.**

Mealie is a great self-hosted recipe manager, but its interface is busy, and recipes come out in whatever mix of units the website used. Hob is a new frontend that sits in front of it. Mealie still stores everything (recipes, photos, meal plans, shopping lists), and Hob gives you a quieter, faster app on top. Every recipe is shown in **your** units, metric or imperial, whatever site it came from. Hob also adds features Mealie doesn't have, such as a pantry, PDF export and a proper cook mode.

![Recipe grid](docs/screenshots/home.webp)

- **No framework, no build step.** The server is plain Python plus one small PDF library. The frontend is plain JavaScript modules.
- **Works on a phone.** Bottom navigation on small screens, big tap targets, and a cook mode that keeps the screen awake.
- **Light and dark.** It follows your device setting.
- **Everyone signs in with their own Mealie account.** Hob acts as that person, with Mealie's own permissions.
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
  - [Units: metric or imperial](#units-metric-or-imperial)
  - [On a phone, and in the dark](#on-a-phone-and-in-the-dark)
  - [Signing in and people](#signing-in-and-people)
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
- **Metric / Imperial** switch right above the ingredients. See [Units](#units-metric-or-imperial).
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

Three ways in, and all of them work in either unit system:

1. **From a link.** Paste the address of almost any recipe site, such as BBC Good Food, RecipeTin Eats or most food blogs. Mealie's scraper reads the page, then Hob tidies the units. **TikTok** links work too: Hob reads the recipe from the video's caption. If you paste a link that's already in your library, Hob opens the existing recipe instead of making a copy.
2. **Paste text.** Paste a whole recipe, such as an Instagram caption, a message from a friend or a page from a document. Hob finds the title, the ingredients and the method, and tells you what it found as you paste ("Found 9 ingredients · 6 steps") before you continue.
3. **Type it in.** Start from a blank recipe.

New recipes with a name that's already taken get " (2)" added, so nothing is overwritten.

### Editing

![Editor](docs/screenshots/editor.webp)

The editor is plain text, not a form with a box per ingredient:

- **Ingredients:** one per line, such as `500 g beef mince, preferably 10% fat`. Paste a whole list at once. A line starting with `# ` begins a section ("# For the sauce").
- **Method:** one step per paragraph, with `# ` headings for sections too.
- **Notes**, photo (upload one or paste a link), servings, prep, cook and total time, categories and tags.
- Saving parses each ingredient into amount, unit and food, the same way Mealie does, so scaling, unit switching, shopping lists and the pantry all work.
- Type amounts in whichever units you like (`2 cups flour`, `1 lb beef`, `350°F`). They're saved in metric and shown in your chosen units.
- You're warned before leaving with unsaved changes, and **Delete** asks first.

### Units: metric or imperial

![Settings](docs/screenshots/settings.webp)

<img src="docs/screenshots/phone-imperial.webp" width="280" align="right" alt="A recipe in imperial">

Pick **Metric** (grams, millilitres, centimetres) or **Imperial** (cups, spoons, ounces, pounds, inches) in **Settings**, or with the switch on any recipe page. Oven temperatures can be **°C**, with the fan-oven temperature, or **°F**, chosen separately.

The choice applies everywhere amounts appear: recipe pages, cook mode, the shopping list, exports and PDFs. Hob converts:

- **Ingredient amounts.** Imperial is rounded the way people actually measure. Flour, sugar, rice, oats, cheese, nuts, yoghurt and similar foods go to **cups** and spoons. Meat, fish and vegetables go to **ounces and pounds**. Liquids go to cups, tablespoons and teaspoons. Amounts snap to quarters and thirds: `500 g beef mince` → `1 lb`, `400 g basmati rice` → `2¼ cups`, `300 ml red wine` → `1¼ cups`.
- **Temperatures in the method:** `200°C (180°C fan)` → `400°F`.
- **Sizes:** `23 x 33 cm tin` → `9 x 13 inch tin`, `cut into 1cm chunks` → `cut into ½ inch chunks`.
- **Amounts written in the method and notes:** `reserve 120ml of pasta water` → `reserve ½ cup of pasta water`.

Recipes are **stored in metric** whatever you choose. Imports and saves convert cups, ounces, pounds, °F and inches to metric (`metric.py`), and the display converts back if you've picked imperial (`static/js/units.js`). So switching back and forth never changes or rounds a recipe, and you can type amounts in either system when you add or edit one.

Teaspoons, tablespoons, pinches, cloves and tins stay as they are in both systems. Imports also swap US food words for British ones (cilantro → coriander, zucchini → courgette, broil → grill).

Settings are saved on the server (`data/settings.json`), so everyone in the house sees the same units. `HOB_UNITS` and `HOB_TEMPERATURE` set the starting choice for a new install.

<br clear="right">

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
- The gear icon (top right) opens [Settings](#units-metric-or-imperial).
- Copy buttons work over plain HTTP, which matters on a home network without HTTPS.

### Signing in and people

<img src="docs/screenshots/phone-login.webp" width="260" align="right" alt="Sign-in screen">

Everyone signs in with their **Mealie username (or email) and password**. There are no separate Hob accounts.

- **Your password is never stored.** Hob checks it with Mealie once, then creates a personal Mealie API token for that device (named like *Hob · iPhone Safari · 2026-12-21*). The token stays on the server. The browser only gets a random session cookie that is `HttpOnly` (scripts can't read it) and `SameSite=Lax` (other sites can't send it).
- **Every request runs as you**, so Mealie's own permissions apply. Pantry and unit settings belong to your Mealie household.
- **Keep me signed in** lasts 60 days from last use. Otherwise the session ends when the browser closes, or after 12 hours.
- **Signing out** deletes that device's token in Mealie. You can also revoke devices in Mealie under *Profile → API Tokens*.
- **Change your password** in Settings.
- **Password guessing is slowed down:** 8 wrong passwords in 15 minutes, from one address or for one username, blocks further tries for a while. Mealie itself locks an account for 24 hours after 5 wrong passwords; an admin can unlock it in People.
- Writes from other websites are refused (the `Origin` header is checked), and recipe photos need a session too.

**People (admins only).** Settings → People lists everyone. Admins can **add a person** (name, username, email, password, and whether they're an admin), **set a new password** for someone who has forgotten theirs, **remove** people, and unlock locked accounts. New people join the admin's household.

<br clear="right">

---

## Install

You need Docker with the compose plugin.

```sh
git clone https://github.com/ceriwestcott/hob.git
cd hob
docker compose up -d --build
```

The compose file runs two containers:

| Container | What |
|---|---|
| `hob-mealie` | Mealie (pinned image digest), with its data in `./mealie-data`. It has no port of its own. |
| `hob` | Hob, on port **8540**. It shares `hob-mealie`'s network, so it reaches Mealie on `127.0.0.1:9000`, and nothing else can. |

First run, with a new Mealie:

1. Open **`http://<server>:8540`** and sign in with Mealie's default account: **`changeme@example.com`** / **`MyPassword`**.
2. Go to **Settings → People → Add a person** and add yourself as an **admin**.
3. Sign out, sign in as yourself, and **remove** the default account in People.
4. Add everyone else in People.

**Already running Mealie?** Either copy its data folder into `./mealie-data` before the first start (stop Mealie first, so its database isn't mid-write), or delete the `hob-mealie` service and point `MEALIE_URL` at your existing Mealie. Everyone then signs in with the Mealie accounts they already have.

**Locked out?** An admin can set a new password in Settings → People. If nobody can sign in, reset a password with Mealie's own script (it asks for the account's email):

```sh
docker compose exec hob-mealie python -m mealie.scripts.change_password
```

**Expose it to the internet only over HTTPS**, for example through a reverse proxy. Hob marks its cookie `Secure` when the proxy sends `X-Forwarded-Proto: https`. Accounts that sign in to Mealie with OIDC or LDAP need a local Mealie password to use Hob.

## Configuration

Environment variables for the `hob` container:

| Variable | Default | |
|---|---|---|
| `MEALIE_URL` | `http://127.0.0.1:9000` | Where Mealie is. |
| `HOB_UNITS` | `metric` | Starting units, `metric` or `imperial`, until someone changes them in Settings. |
| `HOB_TEMPERATURE` | `c` for metric, `f` for imperial | Starting oven temperature, `c` or `f`. |
| `PORT` | `8540` | Port Hob listens on. |

Set them under `environment:` in `docker-compose.yml`.
| `HOB_FONT_DIR` | `/usr/share/fonts/truetype/liberation` | Fonts for PDFs (Liberation Sans and Mono, installed in the image). |

Hob keeps its own data in `./data`: sessions (`sessions.json`, readable only by its owner), and each household's pantry and unit settings. Older versions used a shared `MEALIE_TOKEN`; it's no longer needed, so remove it from `.env`.

The `hob` container uses up to about 90 MB of memory while making PDFs, and its limit is 192 MB. Mealie's limit is 640 MB.

## Development

```
server.py        HTTP server: static files, Mealie proxy (allowlist), /hob/* endpoints
metric.py        US → British/metric conversion (pure functions)
textparse.py     Turns pasted text and captions into title / ingredients / steps
auth.py          Sign-in sessions (data/sessions.json) and password-guessing limits
pantry.py        Pantry storage (per household) and ingredient matching
settings.py      Household settings: units and temperature (per household)
pdf.py           Recipe and checklist PDFs (fpdf2)
static/          The frontend: index.html, js/ (ES modules, one file per view), app.css
  js/units.js    Metric → imperial for display (amounts, °F, inches, text in steps)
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
             │  /hob/login → checks the password with Mealie, makes a per-device token
             │  /api/*  → Mealie, allowlisted paths only, as the signed-in person
             │  /hob/*  → Hob's own endpoints (import, save, pantry, PDF…)
             └  data/pantry.json
```

- The browser never sees a Mealie token. Each session's token is kept on the server (`auth.py`), and Hob adds it to each request it passes through, only for a fixed list of API paths (recipes, categories and tags, photos, meal plans, shopping lists).
- Without a valid session, everything except the sign-in page returns 401.
- Imports and saves go through Hob, so everything is stored in metric, one consistent unit system. Imperial is worked out when a page is drawn (`static/js/units.js`), so switching units never changes or rounds the stored recipe.
- Full recipes are cached in memory, keyed on Mealie's `updatedAt`, so pantry matching and ingredient search don't re-fetch every recipe each time.

## API

Hob's own endpoints, alongside the proxied Mealie API. Everything except `/hob/login` and `/hob/health` needs a signed-in session:

| Method | Path | |
|---|---|---|
| POST | `/hob/login` | `{username, password, remember}`: sign in (sets the session cookie) |
| POST | `/hob/logout` | Sign out (deletes this device's Mealie token) |
| GET | `/hob/me` | Who is signed in |
| POST | `/hob/password` | `{currentPassword, newPassword}` |
| GET / POST | `/hob/people` | Admins: list people, or add one |
| DELETE | `/hob/people/<id>` | Admins: remove someone |
| POST | `/hob/people/<id>/password` | Admins: `{password}` sets a new password |
| POST | `/hob/people/unlock` | Admins: unlock locked accounts |
| GET | `/hob/health` | Hob is up, and Mealie's version (no sign-in needed) |
| GET | `/hob/search?q=` | Recipe IDs matching name, tag or ingredient |
| POST | `/hob/import-url` | `{url}`: import from a site or a TikTok link |
| POST | `/hob/import-text` | `{text}`: import pasted text |
| POST | `/hob/preview-text` | `{text}`: what would be imported, without saving |
| GET | `/hob/edit/<slug>` | A recipe as editor text |
| POST | `/hob/save` | Save from the editor (creates or updates) |
| POST | `/hob/image/<slug>` | Upload a photo (raw body) |
| POST | `/hob/image-url/<slug>` | `{url}`: set the photo from a link |
| POST | `/hob/metric/<slug>` | Re-run the metric conversion on a recipe |
| GET / POST | `/hob/settings` | `{units: metric\|imperial, temperature: c\|f}` |
| GET / POST | `/hob/pantry` | List, or `{add: [...]}`, `{remove: [...]}`, `{clear: true}` |
| GET | `/hob/pantry/recipes` | Have and missing ingredients for every recipe |
| GET | `/hob/pantry/suggest` | Foods common in your recipes that aren't in the pantry |
| GET | `/hob/pantry/recipe/<slug>` | Which of a recipe's ingredients are in the pantry |
| POST | `/hob/pdf/recipe` | Recipe PDF (the frontend sends the recipe as displayed) |
| POST | `/hob/pdf/list` | `{heading, subheading, lines}`: checklist PDF |

## Licence

MIT. See [LICENSE](LICENSE).

Mealie is a separate project with its own licence (AGPL-3.0). Hob only talks to Mealie over its API and doesn't include any Mealie code. The screenshots show recipes from their original sites, which are credited on each recipe page.
