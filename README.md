# Hob

A cleaner, British/metric frontend for [Mealie](https://github.com/mealie-recipes/mealie). Mealie still stores the recipes; Hob is a small Python server (standard library only) plus a plain-JS frontend that talks to Mealie's API.

- **Metric and British by default.** Every import and save converts cups to g/ml (with a density table), lb/oz to g, °F to "180°C (160°C fan)", inches to cm, and US words to UK ones (can → tin and so on).
- **Recipe page.** Scale servings, tick off what you've got, and export only what you still need.
- **Cook mode.** Step-by-step view with timers, the ingredients each step uses, and the screen kept awake.
- **Add recipes** from a link (via Mealie's scraper, plus TikTok captions), or paste plain text.
- **Plain-text editor.** Use `# heading` lines for sections.
- **Pantry.** List what's in the cupboard to see which recipes are ready to cook and which need only a few things. Salt, pepper, oil and water count as staples.
- **Meal plan** (weeks start on Monday) and a **shopping list** with export.
- Ingredient search that also matches food names, which Mealie's own search skips.

## Run

You need Docker with the compose plugin.

```sh
git clone https://github.com/ceriwestcott/hob.git
cd hob
cp .env.example .env
docker compose up -d --build
```

The compose file starts its own Mealie (`hob-mealie`, data in `./mealie-data`) with Hob in front of it, on port **8540**. Hob shares Mealie's network, so Mealie is reachable only through Hob.

1. On first start, `hob` exits because `MEALIE_TOKEN` is empty. To get a token, briefly publish Mealie's port 9000, or copy a `mealie-data` folder from an existing install.
2. In Mealie, open **Profile → API Tokens** and create a token.
3. Put the token in `.env` and run `docker compose up -d hob`.
4. Open `http://<server>:8540`.

To use an existing Mealie instead, change `MEALIE_URL` in `docker-compose.yml`.

## Files

| Path | What |
|---|---|
| `server.py` | HTTP server: serves `static/`, proxies an allowlist of Mealie `/api/*` calls with the token, and adds the `/hob/*` endpoints |
| `metric.py` | US → metric/British conversion |
| `textparse.py` | Plain-text and caption recipe parser |
| `pantry.py` | Pantry list (`data/pantry.json`) and ingredient matching |
| `static/` | Frontend (ES modules, no build step except CSS) |
| `src/app.css` | Tailwind v4 source; `./build-css.sh` writes `static/app.css` |

Changes in `static/` go live on reload, because it is bind-mounted. Python changes need `docker compose up -d --build hob`. After changing classes, run `./build-css.sh`; it downloads the Tailwind standalone CLI on first use, and `--watch` works too.

## Licence

MIT. See [LICENSE](LICENSE). Mealie itself is a separate project with its own licence (AGPL-3.0).
