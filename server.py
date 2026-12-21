"""Hob: a new frontend for a Mealie backend.

Serves the static app, proxies an allow-list of Mealie API calls (adding the API token), and adds a few
endpoints of its own under /hob/ for importing (any recipe site, TikTok captions, pasted text), saving
from the plain-text editor, and keeping everything in British/metric units.
"""
import json
import os
from http.cookies import SimpleCookie
import re
import sys
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
import uuid
from email.utils import formatdate, parsedate_to_datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import metric
import auth
import pantry
import pdf
import settings
import textparse

MEALIE = os.environ.get("MEALIE_URL", "http://127.0.0.1:9000").rstrip("/")
# Every call to Mealie is made as the person who is signed in (see auth.py); _ctx holds their token.
_ctx = threading.local()


def token():
    t = getattr(_ctx, "token", None)
    if not t:
        raise UserError("Please sign in.", 401)
    return t


def household():
    """Which household the signed-in person belongs to (pantry and settings are per household)."""
    s = getattr(_ctx, "session", None)
    return ((s or {}).get("user") or {}).get("householdId") or "default"
PORT = int(os.environ.get("PORT", "8540"))
STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
MAX_BODY = 20 * 1024 * 1024


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


class UserError(Exception):
    """A problem to show the person as-is."""

    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class MealieError(Exception):
    def __init__(self, status, body):
        super().__init__(f"Mealie {status}: {body[:300]}")
        self.status = status
        self.body = body

    def message(self):
        try:
            d = json.loads(self.body).get("detail")
            if isinstance(d, dict):
                return d.get("message") or json.dumps(d)
            if isinstance(d, list) and d:
                return "; ".join(f"{'.'.join(str(x) for x in e.get('loc', [])[1:])}: {e.get('msg')}" for e in d[:3])
            if d:
                return str(d)
        except Exception:
            pass
        return f"Mealie returned an error ({self.status})"


# ---------------------------------------------------------------- talking to Mealie

def mealie(method, path, body=None, raw=None, ctype=None, timeout=30, tok=None, form=None):
    headers = {"Authorization": f"Bearer {token() if tok is None else tok}", "Accept": "application/json"}
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    elif raw is not None:
        data = raw
        headers["Content-Type"] = ctype
    elif form is not None:
        data = urllib.parse.urlencode(form).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    if tok == "":
        del headers["Authorization"]
    req = urllib.request.Request(MEALIE + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            t = r.read()
            if not t:
                return None
            if "json" in (r.headers.get("Content-Type") or ""):
                return json.loads(t)
            return t.decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        raise MealieError(e.code, e.read().decode("utf-8", "replace"))


def q(s):
    return urllib.parse.quote(str(s), safe="")


_lock = threading.Lock()
_units = None


def all_units(refresh=False):
    global _units
    if _units is None or refresh:
        _units = mealie("GET", "/api/units?perPage=-1")["items"]
    return _units


def unit_named(name):
    n = name.strip().lower()
    for u in all_units():
        if n in ((u.get("name") or "").lower(), (u.get("pluralName") or "").lower(), (u.get("abbreviation") or "").lower()):
            return u
    return None


def ensure_unit(name):
    with _lock:
        u = unit_named(name)
        if u:
            return u
        clean = name.strip().lower()
        u = mealie("POST", "/api/units", {"name": clean, "pluralName": pluralize(clean), "abbreviation": "",
                                           "useAbbreviation": False, "fraction": True})
        all_units(refresh=True)
        return u


UNCOUNTABLE = set("""rice flour sugar salt milk water oil butter cream cheese garlic ginger parsley coriander basil
thyme oregano rosemary mint dill paprika cumin turmeric cinnamon nutmeg spinach pasta spaghetti stock juice yoghurt
honey mince bread chocolate sauce vinegar wine beer mustard mayonnaise ketchup passata purée puree kimchi feta
mozzarella parmesan cheddar lettuce rocket kale cabbage broccoli cauliflower celery couscous quinoa oats porridge
seasoning powder flakes salsa pesto jam syrup gochujang miso tahini hummus cornflour yeast""".split())


def pluralize(name):
    words = name.split(" ")
    last = words[-1]
    if not last or not last[-1].isalpha() or last in UNCOUNTABLE or last.endswith("s"):
        return None
    if last.endswith("y") and last[-2:-1] not in ("a", "e", "i", "o", "u"):
        last = last[:-1] + "ies"
    elif last.endswith(("ch", "sh", "x", "z")) or last in ("tomato", "potato", "mango"):
        last += "es"
    elif last.endswith("f") and last not in ("chef", "beef"):
        last = last[:-1] + "ves"
    else:
        last += "s"
    return " ".join(words[:-1] + [last])


def find_food(name):
    n = name.strip().lower()
    res = mealie("GET", "/api/foods?" + urllib.parse.urlencode({"search": n, "perPage": 100}))["items"]
    for f in res:
        if n in ((f.get("name") or "").lower(), (f.get("pluralName") or "").lower()):
            return f
    return None


def ensure_food(name):
    name = name.strip().lower()
    with _lock:
        f = find_food(name)
        if f:
            return f
        return mealie("POST", "/api/foods", {"name": name, "pluralName": pluralize(name)})


def organizers(kind, names):
    existing = {o["name"].lower(): o for o in mealie("GET", f"/api/organizers/{kind}?perPage=-1")["items"]}
    out, seen = [], set()
    for n in names or []:
        n = re.sub(r"\s+", " ", str(n)).strip()
        if not n or n.lower() in seen:
            continue
        seen.add(n.lower())
        o = existing.get(n.lower())
        if not o:
            o = mealie("POST", f"/api/organizers/{kind}", {"name": n})
            existing[n.lower()] = o
        out.append(o)
    return out


# ---------------------------------------------------------------- ingredients as text

ABBR = {"gram": "g", "kilogram": "kg", "millilitre": "ml", "litre": "l", "milligram": "mg",
        "teaspoon": "tsp", "tablespoon": "tbsp"}


def unit_text(u, qty):
    if not u:
        return ""
    n = (u.get("name") or "").strip()
    if n.lower() in ABBR:
        return ABBR[n.lower()]
    if u.get("useAbbreviation") and u.get("abbreviation"):
        return u["abbreviation"]
    if qty is not None and qty > 1:
        return u.get("pluralName") or n
    return n


CONTAINERS = {"tin", "can", "pack", "packet", "jar", "box", "bag", "carton", "bottle", "punnet", "tub", "pot", "head", "bulb"}


def food_text(f, qty, unit):
    if not f:
        return ""
    countable = not unit or (unit.get("name") or "").lower() in CONTAINERS
    if countable and qty is not None and qty > 1 and f.get("pluralName"):
        return f["pluralName"]
    return f.get("name") or ""


def qty_text(qty, u):
    if not qty:
        return ""
    if u and (u.get("name") or "").lower() in metric.METRIC_UNITS:
        return metric.fmt_num(qty)
    return metric.fmt_fraction(qty)


def render_line(ing):
    qty = ing.get("quantity")
    u = ing.get("unit")
    head = " ".join(p for p in (qty_text(qty, u), unit_text(u, qty), food_text(ing.get("food"), qty, u)) if p)
    note = (ing.get("note") or "").strip().replace("\n", " ")
    if head and note:
        return f"{head}, {note}"
    return head or note


def step_line(step):
    return re.sub(r"\s*\n\s*", " ", (step.get("text") or "").strip())


def note_line(note):
    t = (note.get("title") or "").strip()
    body = re.sub(r"\s*\n\s*", " ", (note.get("text") or "").strip())
    return f"{t}: {body}" if t else body


def edit_texts(r):
    ing_lines = []
    for ing in r.get("recipeIngredient") or []:
        if ing.get("title"):
            ing_lines.append("# " + ing["title"].strip())
        line = render_line(ing)
        if line:
            ing_lines.append(line)
    step_lines = []
    for s in r.get("recipeInstructions") or []:
        if s.get("title"):
            step_lines.append("# " + s["title"].strip())
        if step_line(s):
            step_lines.append(step_line(s))
    notes = [note_line(n) for n in r.get("notes") or [] if note_line(n)]
    return "\n".join(ing_lines), "\n".join(step_lines), "\n".join(notes)


def note_only(line):
    return {"quantity": None, "unit": None, "food": None, "note": line, "title": None,
            "originalText": line, "referenceId": str(uuid.uuid4()), "referencedRecipe": None}


def to_metric(ing, uk_source=False):
    """Convert one ingredient's amount and words to British/metric, in place."""
    food = ing.get("food")
    if food and food.get("name"):
        uk = metric.british_words(food["name"])
        if uk.lower() != food["name"].lower():
            ing["food"] = ensure_food(uk)
    if ing.get("note"):
        ing["note"] = metric.metric_text(ing["note"])
    if (ing.get("unit") or {}).get("name", "").lower() in ("can", "cans"):
        ing["unit"] = unit_named("tin") or ing["unit"]
    k = metric.unit_key(ing.get("unit"))
    if k:
        conv = metric.convert_amount(ing.get("quantity"), k, (ing.get("food") or {}).get("name"), uk_source)
        if conv:
            qty, uname = conv
            ing["quantity"] = qty
            ing["unit"] = unit_named(uname)
    return ing


def resolve_parsed(parsed, line):
    """Mealie's parser output -> an ingredient with real (existing or new) food and unit records."""
    food = parsed.get("food") or {}
    name = (food.get("name") or "").strip()
    if not name or not re.search(r"[A-Za-zÀ-ÿ]", name):
        return note_only(line)
    note = (parsed.get("note") or "").strip()
    m = re.fullmatch(r"\((.*)\)", note)
    if m:
        note = m.group(1).strip()
    note = re.sub(r"\b(tbsp|tsp)s\b", r"\1", note)
    # "chicken thighs (boneless)" -> food "chicken thighs", note "boneless"
    extra = re.findall(r"\(([^()]*)\)", name)
    if extra:
        name = re.sub(r"\s*\([^()]*\)", "", name).strip()
        note = ", ".join([n for n in [note] + [e.strip() for e in extra] if n])
    # "chicken thighs boneless and skinless" -> food "chicken thighs", note "boneless and skinless"
    m = re.search(r"\s+((?:boneless|skinless|bone-in|skin-on)(?:\s*(?:and|&|,)\s*(?:boneless|skinless|bone-in|skin-on))?)$", name, re.I)
    if m:
        name = name[:m.start()].strip()
        note = ", ".join(x for x in (m.group(1), note) if x)
    name = metric.british_words(name).strip(" ,.").lower()
    if food.get("id") and (food.get("name") or "").lower() == name:
        food_rec = food
    else:
        food_rec = ensure_food(name)
    unit = parsed.get("unit") or None
    if unit and not unit.get("id"):
        uname = (unit.get("name") or "").strip()
        if re.fullmatch(r"[A-Za-z][A-Za-z \-]{0,24}", uname or ""):
            unit = ensure_unit(uname)
        else:
            unit = None
            if uname:  # never drop words: keep an odd unit in the note
                note = ", ".join(x for x in (uname, note) if x)
    qty = parsed.get("quantity") or None
    ing = {"quantity": qty, "unit": unit, "food": food_rec, "note": note, "title": None,
           "originalText": line, "referenceId": str(uuid.uuid4()), "referencedRecipe": None}
    return to_metric(ing)


def parse_lines(lines):
    if not lines:
        return []
    res = mealie("POST", "/api/parser/ingredients", {"parser": "nlp", "ingredients": lines}, timeout=60)
    return [resolve_parsed(p.get("ingredient") or {}, line) for line, p in zip(lines, res)]


def build_ingredients(text, existing):
    pool = {}
    for ing in existing or []:
        pool.setdefault(render_line(ing), []).append(ing)
    rows, title, todo = [], None, []
    for raw in (text or "").split("\n"):
        line = raw.strip()
        if not line:
            continue
        if line.startswith("#"):
            title = line.lstrip("#").strip() or None
            continue
        line = re.sub(r"^\s*(?:[-–•*·]\s+)", "", line)
        if pool.get(line):
            ing = dict(pool[line].pop(0))
            to_metric(ing)
        else:
            ing = None
            todo.append((len(rows), line))
        rows.append([ing, title])
        title = None
    if todo:
        for (i, _), ing in zip(todo, parse_lines([l for _, l in todo])):
            rows[i][0] = ing
    out = []
    for ing, t in rows:
        ing["title"] = t
        ing.pop("display", None)
        out.append(ing)
    return out


def build_steps(text, existing):
    pool = {}
    for s in existing or []:
        pool.setdefault(step_line(s), []).append(s)
    out, title = [], None
    for raw in (text or "").split("\n"):
        line = raw.strip()
        if not line:
            continue
        if line.startswith("#"):
            title = line.lstrip("#").strip() or None
            continue
        if not pool.get(line):
            line = textparse.STEP_NUM.sub("", line, count=1).strip() or line
        if pool.get(line):
            s = dict(pool[line].pop(0))
            s["text"] = metric.metric_text(s.get("text") or "")
        else:
            s = {"title": "", "summary": "", "text": metric.metric_text(line), "ingredientReferences": []}
        s["title"] = title or ""
        title = None
        out.append(s)
    return out


def build_notes(text, existing):
    pool = {note_line(n): n for n in existing or []}
    out = []
    for raw in (text or "").split("\n"):
        line = raw.strip()
        if not line:
            continue
        n = dict(pool[line]) if line in pool else {"title": "", "text": line}
        n["text"] = metric.metric_text(n.get("text") or "")
        out.append(n)
    return out


def duration_seconds(text):
    """'1 hour 30 mins' / '45 minutes (plus marinating)' / '1h15m' / 'PT20M' / '20' -> seconds, else None."""
    t = (text or "").strip().lower()
    if not t:
        return None
    iso = re.fullmatch(r"p(?:t)?(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?", t)
    if iso and any(iso.groups()):
        h, m_, sec = (int(x or 0) for x in iso.groups())
        return h * 3600 + m_ * 60 + sec
    if re.fullmatch(r"\d{1,3}", t):
        return int(t) * 60
    total, found = 0, False
    for num, unit in re.findall(r"(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)(?![a-z])", t):
        found = True
        total += float(num) * (3600 if unit.startswith("h") else 60)
    return int(total) if found else None


def num_or_none(v):
    try:
        f = float(v)
        return f if f > 0 else 0
    except (TypeError, ValueError):
        return 0


def unique_name(name, exclude_slug=None):
    taken = {it["name"].strip().lower() for it in mealie("GET", "/api/recipes?perPage=-1")["items"] if it["slug"] != exclude_slug}
    if name.lower() not in taken:
        return name
    for n in range(2, 100):
        cand = f"{name} ({n})"
        if cand.lower() not in taken:
            return cand
    raise UserError("There are already too many recipes with that name.")


def save_recipe(p):
    name = re.sub(r"\s+", " ", str(p.get("name") or "")).strip()
    if not name:
        raise UserError("Give the recipe a name.")
    slug = p.get("slug")
    created = None
    if slug:
        r = mealie("GET", f"/api/recipes/{q(slug)}")
    else:
        name = unique_name(name)
        created = mealie("POST", "/api/recipes", {"name": name})
        r = mealie("GET", f"/api/recipes/{q(created)}")
        slug = created
    try:
        r["name"] = name
        r["description"] = metric.metric_text(str(p.get("description") or "").strip())
        r["recipeServings"] = num_or_none(p.get("servings"))
        for field, key in (("prepTime", "prepTime"), ("performTime", "cookTime"), ("totalTime", "totalTime")):
            text = str(p.get(key) or "").strip()
            r[field] = text or None
            r[field + "Seconds"] = duration_seconds(text)
        r["orgURL"] = str(p.get("orgURL") or "").strip() or None
        r["recipeIngredient"] = build_ingredients(p.get("ingredientsText"), r.get("recipeIngredient"))
        r["recipeInstructions"] = build_steps(p.get("stepsText"), r.get("recipeInstructions"))
        r["notes"] = build_notes(p.get("notesText"), r.get("notes"))
        if "tags" in p:
            r["tags"] = organizers("tags", p.get("tags"))
        if "categories" in p:
            r["recipeCategory"] = organizers("categories", p.get("categories"))
        try:
            res = mealie("PUT", f"/api/recipes/{q(slug)}", r)
        except MealieError as e:
            if "already exists" in e.body.lower():
                raise UserError("Another recipe already has that name. Pick a different name.")
            raise
        return (res or {}).get("slug") or slug
    except Exception:
        if created:
            try:
                mealie("DELETE", f"/api/recipes/{q(created)}")
            except Exception:
                pass
        raise


def normalize_recipe(slug, parse_unparsed=False, uk_source=False):
    """Make a recipe British/metric (and, after an import, parse any ingredient Mealie left as plain text)."""
    r = mealie("GET", f"/api/recipes/{q(slug)}")
    ings = r.get("recipeIngredient") or []
    todo = []
    for i, ing in enumerate(ings):
        ing.pop("display", None)
        text = (ing.get("note") or ing.get("originalText") or "").strip()
        if parse_unparsed and not ing.get("food") and not ing.get("unit") and text and re.search(r"[A-Za-z]", text):
            todo.append((i, textparse.tidy_ingredient(text)))
        else:
            to_metric(ing, uk_source)
    if todo:
        for (i, line), new in zip(todo, parse_lines([l for _, l in todo])):
            new["title"] = ings[i].get("title")
            ings[i] = new
    r["recipeIngredient"] = ings
    for s in r.get("recipeInstructions") or []:
        s["text"] = metric.metric_text(s.get("text") or "")
    for n in r.get("notes") or []:
        n["text"] = metric.metric_text(n.get("text") or "")
    r["description"] = metric.metric_text(r.get("description") or "")
    if not r.get("recipeServings"):
        m = re.search(r"\d+", str(r.get("recipeYield") or ""))
        if m:
            r["recipeServings"] = float(m.group(0))
    res = mealie("PUT", f"/api/recipes/{q(slug)}", r)
    return (res or {}).get("slug") or slug


# ---------------------------------------------------------------- search (Mealie's own search skips ingredient names)

_full_cache = {}


def recipe_full(it):
    """The full recipe for a list item, cached until Mealie says it changed."""
    stamp = it.get("updatedAt") or it.get("dateUpdated") or ""
    cached = _full_cache.get(it["id"])
    if not cached or cached[0] != stamp:
        r = mealie("GET", f"/api/recipes/{q(it['slug'])}")
        parts = [r.get("name") or "", r.get("description") or ""]
        parts += [t.get("name", "") for t in (r.get("tags") or []) + (r.get("recipeCategory") or [])]
        for ing in r.get("recipeIngredient") or []:
            f = ing.get("food") or {}
            parts += [f.get("name") or "", f.get("pluralName") or "", ing.get("note") or "", ing.get("title") or ""]
        cached = (stamp, r, " ".join(parts).lower())
        _full_cache[it["id"]] = cached
    return cached[1], cached[2]


def recipe_search(query):
    words = [w for w in re.split(r"\s+", query.lower()) if w]
    if not words:
        return []
    hits = []
    for it in mealie("GET", "/api/recipes?perPage=-1")["items"]:
        _, hay = recipe_full(it)
        if all(w in hay for w in words):
            hits.append(it["id"])
    return hits


# ---------------------------------------------------------------- pantry

def pantry_names():
    return [it["name"] for it in pantry.load(household())]


def pantry_overview():
    """Every recipe scored against the pantry: what you've got and what's missing."""
    names = pantry_names()
    out = []
    for it in mealie("GET", "/api/recipes?perPage=-1")["items"]:
        r, _ = recipe_full(it)
        ings = r.get("recipeIngredient") or []
        m = pantry.match_ingredients(ings, names)
        out.append({
            "id": r["id"],
            "have": sorted({pantry.display_name(ings[i]) for i in m["have"]}),
            "missing": list(dict.fromkeys(pantry.display_name(ings[i]) for i in m["missing"])),
            "staples": len(m["staples"]),
        })
    return out


def pantry_suggestions():
    """Foods that turn up in your recipes and aren't in the pantry yet, most used first (quick-add, autocomplete)."""
    counts = {}
    got = {pantry.term_key(n) for n in pantry_names()}
    for it in mealie("GET", "/api/recipes?perPage=-1")["items"]:
        r, _ = recipe_full(it)
        seen = set(got)
        for ing in r.get("recipeIngredient") or []:
            f = ing.get("food") or {}
            n = (f.get("name") or "").strip()
            if not n or pantry.is_staple(ing):
                continue
            k = pantry.term_key(n)
            if not k or k in seen:
                continue
            seen.add(k)
            c = counts.setdefault(k, [n, 0])
            c[1] += 1
    return [{"name": n, "recipes": c} for n, c in sorted(counts.values(), key=lambda x: (-x[1], x[0].lower()))]


# ---------------------------------------------------------------- images

def recipe_photo(recipe_id):
    """The recipe's photo as bytes (or None), straight from Mealie."""
    if not re.match(r"^[0-9a-fA-F-]{32,36}$", str(recipe_id or "")):
        return None
    for size in ("original", "min-original"):
        req = urllib.request.Request(f"{MEALIE}/api/media/recipes/{recipe_id}/images/{size}.webp", headers={"Authorization": f"Bearer {token()}"})
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                return r.read(12 * 1024 * 1024)
        except Exception:
            continue
    return None


def pdf_name(name, fallback):
    base = re.sub(r"[^\w\- ]+", "", str(name or "")).strip().replace(" ", "-").lower()[:80]
    return (base or fallback) + ".pdf"


def multipart(fields, files):
    boundary = uuid.uuid4().hex
    out = b""
    for k, v in fields.items():
        out += f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
    for k, (fn, data, ct) in files.items():
        out += f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"; filename="{fn}"\r\nContent-Type: {ct}\r\n\r\n'.encode()
        out += data + b"\r\n"
    out += f"--{boundary}--\r\n".encode()
    return out, f"multipart/form-data; boundary={boundary}"


def image_kind(data):
    if data[:3] == b"\xff\xd8\xff":
        return "jpg", "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png", "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp", "image/webp"
    return None, None


def set_image(slug, data):
    ext, ct = image_kind(data)
    if not ext:
        raise UserError("That file isn't a JPEG, PNG or WebP picture.")
    body, ctype = multipart({"extension": ext}, {"image": (f"image.{ext}", data, ct)})
    mealie("PUT", f"/api/recipes/{q(slug)}/image", raw=body, ctype=ctype, timeout=60)


def fetch(url, limit=8 * 1024 * 1024, timeout=25, accept="text/html,*/*"):
    p = urllib.parse.urlparse(url)
    if p.scheme not in ("http", "https") or not p.hostname:
        raise UserError("That doesn't look like a web link.")
    req = urllib.request.Request(url, headers={"User-Agent": BROWSER_UA, "Accept": accept,
                                                "Accept-Language": "en-GB,en;q=0.9"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            data = r.read(limit + 1)
            if len(data) > limit:
                raise UserError("That page is too big to read.")
            return data, r.geturl()
    except urllib.error.HTTPError as e:
        raise UserError(f"The site answered with an error ({e.code}).")
    except urllib.error.URLError as e:
        raise UserError(f"Couldn't reach that site ({e.reason}).")


def set_image_from_url(slug, url):
    data, _ = fetch(url, limit=15 * 1024 * 1024, accept="image/*")
    set_image(slug, data)


# ---------------------------------------------------------------- imports

TIKTOK = re.compile(r"(^|\.)tiktok\.com$", re.I)


def source_key(url):
    try:
        p = urllib.parse.urlparse(url.strip())
    except ValueError:
        return ""
    host = (p.hostname or "").lower().removeprefix("www.").removeprefix("m.")
    return f"{host}{p.path.rstrip('/')}".lower()


def existing_by_source(url):
    """A recipe already imported from this link (so a second import opens it instead of duplicating)."""
    key = source_key(url)
    if not key:
        return None
    for it in mealie("GET", "/api/recipes?perPage=-1")["items"]:
        if it.get("orgURL") and source_key(it["orgURL"]) == key:
            return it["slug"]
    return None


class AlreadyHave(Exception):
    def __init__(self, slug):
        super().__init__(slug)
        self.slug = slug


def create_from_parsed(parsed, org_url=None, image_url=None):
    if not parsed["ingredients"] and not parsed["steps"]:
        raise UserError("Couldn't find ingredients or steps in that text.")
    slug = save_recipe({
        "name": parsed["name"][:120],
        "description": parsed["description"],
        "servings": parsed["servings"] or 0,
        "prepTime": parsed["prepTime"], "cookTime": parsed["cookTime"], "totalTime": parsed["totalTime"],
        "orgURL": org_url,
        "ingredientsText": "\n".join(parsed["ingredients"]),
        "stepsText": "\n".join(parsed["steps"]),
    })
    if image_url:
        try:
            set_image_from_url(slug, image_url)
        except Exception as e:
            log("image failed", slug, e)
    return slug


def import_tiktok(url):
    data, final = fetch(url)
    html = data.decode("utf-8", "replace")
    m = re.search(r'<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        raise UserError("TikTok didn't send the video details. Try again, or copy the caption into “Paste text”.")
    try:
        scope = json.loads(m.group(1))["__DEFAULT_SCOPE__"]
        detail = scope.get("webapp.video-detail") or {}
        item = detail["itemInfo"]["itemStruct"]
    except (KeyError, ValueError, TypeError):
        raise UserError("That TikTok couldn't be opened (it may be private, deleted or a photo post). Copy the caption into “Paste text” instead.")
    lines = [c.get("desc", "") for c in item.get("contents") or []]
    if sum(1 for l in lines if l.strip()) <= 1:
        lines = (item.get("desc") or "").split("\n")
    author = (item.get("author") or {}).get("uniqueId") or ""
    canonical = f"https://www.tiktok.com/@{author}/video/{item.get('id')}" if author and item.get("id") else final.split("?")[0]
    have = existing_by_source(canonical)
    if have:
        raise AlreadyHave(have)
    parsed = textparse.parse_recipe_text(lines, fallback_name=f"Recipe from @{author}" if author else "TikTok recipe")
    if not parsed["ingredients"]:
        raise UserError("This TikTok's caption doesn't list the ingredients, so there's nothing to import. "
                        "If the recipe is only in the video, use “Write it myself”.")
    video = item.get("video") or {}
    return create_from_parsed(parsed, canonical, video.get("originCover") or video.get("cover"))


def import_url(url):
    url = url.strip()
    if not re.match(r"^https?://", url, re.I):
        url = "https://" + url
    host = (urllib.parse.urlparse(url).hostname or "").lower()
    if not host or "." not in host:
        raise UserError("That doesn't look like a web link.")
    if TIKTOK.search(host):
        return import_tiktok(url)
    if host.endswith("instagram.com"):
        raise UserError("Instagram doesn't let apps read posts. Copy the caption and use “Paste text” instead.")
    have = existing_by_source(url)
    if have:
        raise AlreadyHave(have)
    try:
        slug = mealie("POST", "/api/recipes/create/url", {"url": url, "includeTags": True, "includeCategories": True}, timeout=120)
    except MealieError as e:
        log("scrape failed", url, e.status, e.body[:300])
        if "already exists" in e.body.lower():
            raise UserError("You already have a recipe with that name. Rename or delete it first, then import again.")
        raise UserError("Couldn't find a recipe on that page. Some sites block apps — open it, copy the recipe and use “Paste text”.")
    if not isinstance(slug, str):
        raise UserError("Mealie didn't return a recipe for that page.")
    slug = slug.strip('"')
    return normalize_recipe(slug, parse_unparsed=True, uk_source=host.endswith(".uk"))


# ---------------------------------------------------------------- HTTP

PROXY = [(m, re.compile(p)) for m, p in [
    ("GET", r"^/api/recipes$"),
    ("GET", r"^/api/recipes/[\w\-]+$"),
    ("GET", r"^/api/organizers/(?:categories|tags)$"),
    ("GET", r"^/api/media/recipes/[\w\-]+/images/[\w\-.]+$"),
    ("GET", r"^/api/households/mealplans$"),
    ("POST", r"^/api/households/mealplans$"),
    ("DELETE", r"^/api/households/mealplans/[\w\-]+$"),
    ("GET", r"^/api/households/shopping/lists$"),
    ("GET", r"^/api/households/shopping/lists/[\w\-]+$"),
    ("POST", r"^/api/households/shopping/lists$"),
    ("POST", r"^/api/households/shopping/lists/[\w\-]+/recipe$"),
    ("POST", r"^/api/households/shopping/items$"),
    ("PUT", r"^/api/households/shopping/items$"),
    ("PUT", r"^/api/households/shopping/items/[\w\-]+$"),
    ("DELETE", r"^/api/households/shopping/items$"),
    ("DELETE", r"^/api/households/shopping/items/[\w\-]+$"),
    ("DELETE", r"^/api/recipes/[\w\-]+$"),
    ("PATCH", r"^/api/recipes/[\w\-]+/last-made$"),
]]

TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json",
         ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".mp4": "video/mp4"}


# ---------------------------------------------------------------- accounts

def user_summary(u):
    return {
        "id": u.get("id"), "username": u.get("username"), "fullName": u.get("fullName") or u.get("username"),
        "email": u.get("email"), "admin": bool(u.get("admin")), "household": u.get("household"),
        "householdId": u.get("householdId"), "group": u.get("group"),
    }


def revoke(session):
    """Delete a session's Mealie API token (best effort: Mealie may already have dropped it)."""
    if session and session.get("token_id"):
        try:
            mealie("DELETE", f"/api/users/api-tokens/{session['token_id']}", tok=session["token"], timeout=10)
        except Exception:
            pass


def revoke_ended():
    auth.prune()
    while auth.ended:
        revoke(auth.ended.pop())


def device_name(ua):
    ua = ua or ""
    for needle, label in (("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android"), ("Mac OS", "Mac"),
                          ("Windows", "Windows"), ("Linux", "Linux")):
        if needle in ua:
            device = label
            break
    else:
        device = "browser"
    browser = next((b for b in ("Edg", "Firefox", "Chrome", "Safari") if b in ua), "")
    return f"{device} {({'Edg': 'Edge'}).get(browser, browser)}".strip()


def sign_in(username, password, remember, ua):
    """Check the password with Mealie and make a session. Returns (session_id, user)."""
    try:
        t = mealie("POST", "/api/auth/token", form={"username": username, "password": password, "remember_me": "false"}, tok="")
    except MealieError as e:
        if e.status == 423:
            raise UserError("This account is locked after too many wrong passwords. An admin can unlock it in Settings, or try again later.", 423)
        if e.status in (400, 401, 403, 404, 422):
            raise UserError("That username or password isn't right.", 401)
        raise
    short = t["access_token"]
    me = mealie("GET", "/api/users/self", tok=short)
    device = device_name(ua)
    made = mealie("POST", "/api/users/api-tokens", {"name": f"Hob · {device} · {time.strftime('%Y-%m-%d')}"}, tok=short)
    # The short-lived login token isn't needed any more.
    try:
        mealie("POST", "/api/auth/logout", tok=short)
    except Exception:
        pass
    user = user_summary(me)
    sid = auth.create(made["token"], made["id"], user, remember, device)
    log("signed in", user["username"], "on", device)
    return sid, user


class Handler(BaseHTTPRequestHandler):
    server_version = "Hob"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        pass

    # -- helpers
    def send(self, status, body=b"", ctype="application/json", headers=None):
        if isinstance(body, (dict, list, str)) and ctype == "application/json":
            body = json.dumps(body).encode()
        elif isinstance(body, str):
            body = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def body(self):
        if getattr(self, "_raw", None) is None:
            n = int(self.headers.get("Content-Length") or 0)
            if n > MAX_BODY:
                self.close_connection = True
                raise UserError("That's too big to upload.", 413)
            self._raw = self.rfile.read(n) if n else b""
        return self._raw

    def drain(self):
        """Read any request body nobody asked for, so it can't spill into the next request on this connection."""
        if getattr(self, "_raw", None) is None:
            try:
                n = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                n = 0
            if n > MAX_BODY:
                self.close_connection = True
            elif n:
                self.rfile.read(n)

    def json_body(self):
        try:
            return json.loads(self.body() or b"{}")
        except ValueError:
            raise UserError("Bad request.")

    # -- sign-in plumbing
    def sid(self):
        c = SimpleCookie()
        try:
            c.load(self.headers.get("Cookie") or "")
        except Exception:
            return None
        m = c.get(auth.COOKIE)
        return m.value if m else None

    def secure(self):
        return (self.headers.get("X-Forwarded-Proto") or "").lower() == "https"

    def cookie(self, value, max_age=None):
        parts = [f"{auth.COOKIE}={value}", "Path=/", "HttpOnly", "SameSite=Lax"]
        if max_age is not None:
            parts.append(f"Max-Age={int(max_age)}")
        if self.secure():
            parts.append("Secure")
        return "; ".join(parts)

    def client_ip(self):
        # Behind a reverse proxy the last X-Forwarded-For entry is the one the proxy added.
        xff = (self.headers.get("X-Forwarded-For") or "").split(",")[-1].strip()
        return xff or self.client_address[0]

    def same_origin(self):
        """Refuse cross-site writes: if the browser says where the request came from, it must be here."""
        origin = self.headers.get("Origin")
        if not origin or origin == "null":
            return origin is None
        host = (self.headers.get("X-Forwarded-Host") or self.headers.get("Host") or "").lower()
        return urllib.parse.urlparse(origin).netloc.lower() == host

    PUBLIC = {("/hob/login", "POST"), ("/hob/health", "GET"), ("/hob/me", "GET"), ("/hob/logout", "POST")}

    def handle_any(self):
        self._raw = None
        try:
            self._handle()
        finally:
            self.drain()

    def _handle(self):
        path, _, query = self.path.partition("?")
        _ctx.token = _ctx.session = _ctx.sid = None
        try:
            if not path.startswith(("/api/", "/hob/")):
                if self.command in ("GET", "HEAD"):
                    return self.static(path)
                return self.send(405, {"error": "Not allowed"})
            if self.command not in ("GET", "HEAD") and not self.same_origin():
                return self.send(403, {"error": "Cross-site request refused."})
            sid = self.sid()
            session = auth.get(sid)
            if auth.ended:
                threading.Thread(target=revoke_ended, daemon=True).start()
            if session:
                _ctx.token, _ctx.session, _ctx.sid = session["token"], session, sid
            elif (path, self.command) not in self.PUBLIC:
                return self.send(401, {"error": "Please sign in.", "signedOut": True})
            if path.startswith("/api/"):
                return self.proxy(path, query)
            return self.hob(path)
        except UserError as e:
            self.send(e.status, {"error": str(e)})
        except MealieError as e:
            log("mealie error", self.command, path, e.status, e.body[:500])
            if e.status == 401 and _ctx.sid:
                # Mealie no longer accepts this session's token (deleted in Mealie, or the user was removed).
                auth.destroy(_ctx.sid)
                return self.send(401, {"error": "Please sign in again.", "signedOut": True}, headers={"Set-Cookie": self.cookie("", 0)})
            self.send(502 if e.status >= 500 else e.status, {"error": e.message()})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:
            traceback.print_exc()
            self.send(500, {"error": "Something went wrong in Hob: " + str(e)[:200]})

    do_GET = do_POST = do_PUT = do_DELETE = do_PATCH = do_HEAD = handle_any

    # -- Mealie passthrough
    def proxy(self, path, query):
        method = "GET" if self.command == "HEAD" else self.command
        if not any(m == method and rx.match(path) for m, rx in PROXY):
            return self.send(404, {"error": "Not available"})
        data = self.body() if method in ("POST", "PUT", "PATCH", "DELETE") else None
        headers = {"Authorization": f"Bearer {token()}"}
        if data is not None:
            headers["Content-Type"] = self.headers.get("Content-Type") or "application/json"
        req = urllib.request.Request(MEALIE + path + ("?" + query if query else ""), data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                status, ctype, body = r.status, r.headers.get("Content-Type") or "application/octet-stream", r.read()
        except urllib.error.HTTPError as e:
            status, ctype, body = e.code, e.headers.get("Content-Type") or "application/json", e.read()
            if status >= 400 and "json" in ctype:
                try:
                    body = json.dumps({"error": MealieError(status, body.decode("utf-8", "replace")).message()}).encode()
                except Exception:
                    pass
        if status == 401 and _ctx.sid:
            auth.destroy(_ctx.sid)
            return self.send(401, {"error": "Please sign in again.", "signedOut": True}, headers={"Set-Cookie": self.cookie("", 0)})
        extra = {}
        if path.startswith("/api/media/") and status == 200:
            extra["Cache-Control"] = "private, max-age=604800"
        else:
            extra["Cache-Control"] = "no-store"
        self.send(status, body, ctype, extra)

    # -- Hob's own endpoints
    def hob(self, path):
        m = self.command
        if path == "/hob/login" and m == "POST":
            b = self.json_body()
            username = str(b.get("username") or "").strip()[:200]
            password = str(b.get("password") or "")[:500]
            if not username or not password:
                raise UserError("Enter your username (or email) and password.")
            ip, who = "ip:" + self.client_ip(), "user:" + username.lower()
            wait = auth.throttled(ip, who)
            if wait:
                raise UserError(f"Too many wrong passwords. Try again in {max(1, wait // 60)} min.", 429)
            try:
                sid, user = sign_in(username, password, bool(b.get("remember", True)), self.headers.get("User-Agent"))
            except UserError as e:
                if e.status == 401:
                    auth.failed(ip, who)
                    log("sign-in failed for", username[:40], "from", ip[3:])
                raise
            auth.succeeded(ip, who)
            old = auth.destroy(self.sid())
            if old:
                threading.Thread(target=revoke, args=(old,), daemon=True).start()
            remember = bool(b.get("remember", True))
            return self.send(200, {"user": user}, headers={"Set-Cookie": self.cookie(sid, auth.max_age(remember))})
        if path == "/hob/logout" and m == "POST":
            old = auth.destroy(self.sid())
            revoke(old)
            return self.send(200, {"ok": True}, headers={"Set-Cookie": self.cookie("", 0)})
        if path == "/hob/me" and m == "GET":
            s = _ctx.session
            if not s:
                return self.send(401, {"error": "Please sign in.", "signedOut": True})
            # Refresh what we know about them (name, admin) now and then; also checks the token still works.
            if time.time() - s.get("checked", 0) > 3600:
                u = user_summary(mealie("GET", "/api/users/self"))
                s["checked"] = time.time()
                auth.update_user(_ctx.sid, u)
                s["user"] = u
            return self.send(200, {"user": s["user"], "device": s.get("device")})
        if path == "/hob/password" and m == "POST":
            b = self.json_body()
            new = str(b.get("newPassword") or "")
            if len(new) < 8:
                raise UserError("Use at least 8 characters.")
            try:
                mealie("PUT", "/api/users/password", {"currentPassword": str(b.get("currentPassword") or ""), "newPassword": new})
            except MealieError as e:
                if e.status in (400, 401, 403):
                    raise UserError("Your current password isn't right.")
                raise
            return self.send(200, {"ok": True})
        if path == "/hob/people" and m == "GET":
            users = mealie("GET", "/api/admin/users?perPage=-1&orderBy=username&orderDirection=asc")["items"]
            return self.send(200, {"people": [dict(user_summary(u), locked=bool(u.get("lockedAt"))) for u in users]})
        if path == "/hob/people" and m == "POST":
            b = self.json_body()
            me = _ctx.session["user"]
            body = {
                "username": str(b.get("username") or "").strip(), "fullName": str(b.get("fullName") or "").strip(),
                "email": str(b.get("email") or "").strip(), "password": str(b.get("password") or ""),
                "admin": bool(b.get("admin")), "group": me.get("group"), "household": me.get("household"),
                "canInvite": False, "canManage": bool(b.get("admin")), "canManageHousehold": bool(b.get("admin")), "canOrganize": True,
            }
            if not body["username"] or not body["fullName"] or not body["email"]:
                raise UserError("Fill in the name, username and email.")
            if len(body["password"]) < 8:
                raise UserError("Use a password of at least 8 characters.")
            u = mealie("POST", "/api/admin/users", body)
            log("added person", body["username"], "by", me.get("username"))
            return self.send(200, {"person": user_summary(u)})
        if path == "/hob/people/unlock" and m == "POST":
            r = mealie("POST", "/api/admin/users/unlock?force=true")
            return self.send(200, {"unlocked": (r or {}).get("unlocked", 0)})
        mm = re.match(r"^/hob/people/([0-9a-fA-F-]{32,36})(/password)?$", path)
        if mm and m == "DELETE" and not mm.group(2):
            if mm.group(1) == _ctx.session["user"].get("id"):
                raise UserError("You can't remove yourself.")
            mealie("DELETE", f"/api/admin/users/{mm.group(1)}")
            return self.send(200, {"ok": True})
        if mm and m == "POST" and mm.group(2):
            new = str(self.json_body().get("password") or "")
            if len(new) < 8:
                raise UserError("Use a password of at least 8 characters.")
            u = mealie("GET", f"/api/admin/users/{mm.group(1)}")
            t = mealie("POST", "/api/admin/users/password-reset-token", {"email": u["email"]})
            mealie("POST", "/api/users/reset-password", {"token": t["token"], "email": u["email"], "password": new, "passwordConfirm": new}, tok="")
            log("password set for", u.get("username"), "by", _ctx.session["user"].get("username"))
            return self.send(200, {"ok": True})
        if path == "/hob/health" and m == "GET":
            about = mealie("GET", "/api/app/about", tok="")
            return self.send(200, {"ok": True, "mealie": about.get("version")})
        if path == "/hob/search" and m == "GET":
            qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            return self.send(200, {"ids": recipe_search((qs.get("q") or [""])[0])})
        if path == "/hob/import-url" and m == "POST":
            url = str(self.json_body().get("url") or "").strip()
            if not url:
                raise UserError("Paste a link first.")
            try:
                slug = import_url(url)
            except AlreadyHave as have:
                return self.send(200, {"slug": have.slug, "existing": True})
            log("imported", url, "->", slug)
            return self.send(200, {"slug": slug})
        if path == "/hob/import-text" and m == "POST":
            text = str(self.json_body().get("text") or "")
            if len(text.strip()) < 10:
                raise UserError("Paste the recipe text first.")
            parsed = textparse.parse_recipe_text(text.split("\n"))
            if not parsed["ingredients"]:
                raise UserError("Couldn't spot the ingredients. Put each ingredient on its own line, under a line that says “Ingredients”.")
            slug = create_from_parsed(parsed)
            return self.send(200, {"slug": slug})
        if path == "/hob/preview-text" and m == "POST":
            text = str(self.json_body().get("text") or "")
            return self.send(200, textparse.parse_recipe_text(text.split("\n")))
        mm = re.match(r"^/hob/edit/([\w\-]+)$", path)
        if mm and m == "GET":
            r = mealie("GET", f"/api/recipes/{q(mm.group(1))}")
            ing, steps, notes = edit_texts(r)
            return self.send(200, {"recipe": r, "ingredientsText": ing, "stepsText": steps, "notesText": notes})
        if path == "/hob/save" and m == "POST":
            slug = save_recipe(self.json_body())
            return self.send(200, {"slug": slug})
        mm = re.match(r"^/hob/image/([\w\-]+)$", path)
        if mm and m == "POST":
            data = self.body()
            if not data:
                raise UserError("No picture was sent.")
            set_image(mm.group(1), data)
            return self.send(200, {"ok": True})
        mm = re.match(r"^/hob/image-url/([\w\-]+)$", path)
        if mm and m == "POST":
            url = str(self.json_body().get("url") or "").strip()
            set_image_from_url(mm.group(1), url)
            return self.send(200, {"ok": True})
        if path == "/hob/pantry":
            if m == "GET":
                return self.send(200, {"items": pantry.load(household())})
            if m == "POST":
                b = self.json_body()
                names = b.get("add") if isinstance(b.get("add"), list) else []
                gone = b.get("remove") if isinstance(b.get("remove"), list) else []
                hh = household()
                if b.get("clear") is True:
                    items = pantry.clear(hh)
                else:
                    items = pantry.add([str(n) for n in names[:200]], hh) if names else pantry.load(hh)
                    if gone:
                        items = pantry.remove([str(n) for n in gone[:200]], hh)
                return self.send(200, {"items": items})
        if path == "/hob/pantry/recipes" and m == "GET":
            return self.send(200, {"recipes": pantry_overview()})
        if path == "/hob/pantry/suggest" and m == "GET":
            return self.send(200, {"foods": pantry_suggestions()})
        mm = re.match(r"^/hob/pantry/recipe/([\w\-]+)$", path)
        if mm and m == "GET":
            r = mealie("GET", f"/api/recipes/{q(mm.group(1))}")
            res = pantry.match_ingredients(r.get("recipeIngredient") or [], pantry_names())
            return self.send(200, {"have": res["have"], "staples": res["staples"], "by": {str(k): v for k, v in res["by"].items()}})
        if path == "/hob/settings":
            if m == "GET":
                return self.send(200, settings.load(household()))
            if m == "POST":
                try:
                    return self.send(200, settings.update(self.json_body(), household()))
                except ValueError as e:
                    raise UserError(str(e))
        if path == "/hob/pdf/recipe" and m == "POST":
            b = self.json_body()
            data = pdf.recipe_pdf(b, recipe_photo(b.get("id")) if b.get("photo", True) else None)
            return self.send(200, data, "application/pdf", {"Content-Disposition": f'attachment; filename="{pdf_name(b.get("slug") or b.get("name"), "recipe")}"', "Cache-Control": "no-store"})
        if path == "/hob/pdf/list" and m == "POST":
            b = self.json_body()
            data = pdf.list_pdf(b)
            return self.send(200, data, "application/pdf", {"Content-Disposition": f'attachment; filename="{pdf_name(b.get("filename") or b.get("heading"), "list")}"', "Cache-Control": "no-store"})
        mm = re.match(r"^/hob/metric/([\w\-]+)$", path)
        if mm and m == "POST":
            return self.send(200, {"slug": normalize_recipe(mm.group(1))})
        self.send(404, {"error": "Not found"})

    # -- static files
    def static(self, path):
        rel = urllib.parse.unquote(path).lstrip("/") or "index.html"
        full = os.path.normpath(os.path.join(STATIC, rel))
        if not full.startswith(STATIC + os.sep) or not os.path.isfile(full):
            # client-side routes fall back to the app
            full = os.path.join(STATIC, "index.html")
        ext = os.path.splitext(full)[1].lower()
        st = os.stat(full)
        last_mod = formatdate(st.st_mtime, usegmt=True)
        ims = self.headers.get("If-Modified-Since")
        if ims:
            try:
                if int(parsedate_to_datetime(ims).timestamp()) >= int(st.st_mtime):
                    self.send_response(304)
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
            except (TypeError, ValueError):
                pass
        cache = "public, max-age=31536000, immutable" if ext == ".woff2" else "no-cache"
        with open(full, "rb") as fh:
            data = fh.read()
        self.send(200, data, TYPES.get(ext, "application/octet-stream"), {"Cache-Control": cache, "Last-Modified": last_mod})


def main():
    if os.environ.get("MEALIE_TOKEN"):
        log("MEALIE_TOKEN is no longer used: people sign in with their Mealie accounts. You can remove it from .env.")
    revoke_ended()
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    srv.daemon_threads = True
    log(f"Hob on :{PORT}, Mealie at {MEALIE}")
    srv.serve_forever()


if __name__ == "__main__":
    main()
