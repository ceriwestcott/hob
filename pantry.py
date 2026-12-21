"""Pantry: a saved list of things you've already got, and matching it against recipe ingredients.

Stored as JSON in DATA_DIR/pantry.json (Mealie has no pantry of its own). Matching works on words:
a pantry item matches an ingredient when all its words appear in the ingredient's food name
("potatoes" matches "yellow gold potatoes"), unless the ingredient adds a word that makes it a
different product ("garlic" does not match "garlic powder").
"""
import json
import os
import re
import threading
import time
import unicodedata

DATA_DIR = os.environ.get("HOB_DATA", os.path.join(os.path.dirname(os.path.abspath(__file__)), "data"))
def scoped_file(base, scope):
    """data/<base>-<scope>.json for one household. The first household to use it takes over an
    older unscoped data/<base>.json (from before Hob had sign-in)."""
    safe = "".join(c for c in str(scope or "") if c.isalnum() or c == "-")[:64] or "default"
    path = os.path.join(DATA_DIR, f"{base}-{safe}.json")
    legacy = os.path.join(DATA_DIR, f"{base}.json")
    if not os.path.exists(path) and os.path.exists(legacy):
        try:
            os.replace(legacy, path)
        except OSError:
            pass
    return path

MAX_ITEMS = 500

_lock = threading.Lock()

# Words that don't change what the thing is.
FILLER = {
    "fresh", "freshly", "large", "small", "medium", "big", "extra", "chopped", "dried", "ground", "whole",
    "free", "range", "organic", "ripe", "frozen", "tinned", "canned", "of", "the", "a", "an", "and", "or",
    "to", "taste", "for", "raw", "boneless", "skinless", "finely", "roughly", "sliced", "diced", "minced",
    "grated", "peeled", "crushed", "optional", "good", "quality", "unsalted", "salted", "plain", "some",
    "few", "handful", "pinch", "x", "about", "approx", "cold", "warm", "hot", "room", "temperature",
    "packed", "heaped", "level", "softened", "melted", "beaten", "lightly", "thinly", "halved", "quartered",
}
# Words that turn an ingredient into a different product than the bare pantry word.
DIFFERENT = {
    "stock", "broth", "cube", "powder", "sauce", "paste", "purée", "puree", "oil", "vinegar", "flake",
    "extract", "essence", "granule", "seasoning", "salt", "syrup", "jam", "ketchup", "mayonnaise", "mayo",
    "cream", "milk", "butter", "yoghurt", "yogurt", "flour", "sugar", "wine", "spice", "chutney",
    "noodle", "pastry", "starch",
    # ...and words in front that do the same ("coconut milk" isn't milk, "spring onion" isn't an onion).
    "coconut", "almond", "oat", "soy", "soya", "peanut", "ice", "sweet", "spring",
}

# Basics everyone has, so they never count as missing: a food made only of these words and naming
# salt, pepper, water or oil ("fine sea salt", "unrefined sunflower oil"; not "sesame oil", "red pepper").
STAPLE_HEADS = {"salt", "pepper", "peppercorn", "water", "oil", "spray"}
STAPLE_WORDS = STAPLE_HEADS | {
    "sea", "table", "fine", "pink", "himalayan", "kosher", "flaky", "rock", "black", "and", "olive", "virgin",
    "vegetable", "sunflower", "rapeseed", "cooking", "unrefined", "refined", "light", "mild", "neutral", "tap",
    "boiling", "season", "seasoning", "salt&pepper",
}


def _plain(s):
    s = unicodedata.normalize("NFKD", str(s or "").lower())
    return "".join(c for c in s if not unicodedata.combining(c))


def singular(w):
    if len(w) <= 3:
        return w
    if w.endswith("ies"):
        return w[:-3] + "y"
    if w.endswith("oes"):
        return w[:-2]
    if w.endswith("ves") and w not in ("chives", "olives", "cloves"):
        return w[:-3] + "f"
    if w.endswith(("ches", "shes", "sses", "xes")):
        return w[:-2]
    if w.endswith("s") and not w.endswith(("ss", "us", "is")):
        return w[:-1]
    return w


def words(text):
    return [singular(w) for w in re.findall(r"[a-z]+", _plain(text)) if w not in FILLER]


def term_key(name):
    """What a pantry item is matched on: its meaningful words."""
    return frozenset(words(name))


def _matches(term, ing_words):
    if not term or not term <= ing_words:
        return False
    return not ((ing_words - term) & DIFFERENT)


def ingredient_text(ing):
    """The name(s) an ingredient is known by, or None when there's nothing to match (e.g. a heading)."""
    food = ing.get("food") or {}
    names = [n for n in (food.get("name"), food.get("pluralName")) if n]
    if names:
        return names
    note = (ing.get("note") or "").strip()
    return [note] if note else None


def is_staple(ing):
    food = ing.get("food") or {}
    text = food.get("name") or ing.get("note") or ""
    w = set(words(text))
    return bool(w & STAPLE_HEADS) and w <= STAPLE_WORDS


def match_ingredients(ings, pantry_names):
    """For one recipe's ingredients: which are in the pantry, which are staples, which are missing.

    Returns lists of indices into ings, plus for each pantry hit the pantry item that matched.
    """
    terms = [(n, term_key(n)) for n in pantry_names]
    have, staples, missing, by = [], [], [], {}
    for i, ing in enumerate(ings):
        texts = ingredient_text(ing)
        if not texts:
            continue
        hit = None
        for t in texts:
            iw = set(words(t))
            hit = next((n for n, term in terms if _matches(term, iw)), None)
            if hit:
                break
        if hit:
            have.append(i)
            by[i] = hit
        elif is_staple(ing):
            staples.append(i)
        else:
            missing.append(i)
    return {"have": have, "staples": staples, "missing": missing, "by": by}


def display_name(ing):
    food = ing.get("food") or {}
    return (food.get("name") or ing.get("note") or "").strip()


# ---------------------------------------------------------------- storage

def load(scope=None):
    try:
        with open(scoped_file("pantry", scope), encoding="utf-8") as fh:
            data = json.load(fh)
        return [it for it in data.get("items", []) if isinstance(it, dict) and it.get("name")]
    except FileNotFoundError:
        return []
    except (ValueError, OSError):
        return []


def _write(items, scope=None):
    os.makedirs(DATA_DIR, exist_ok=True)
    path = scoped_file("pantry", scope)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump({"items": items}, fh, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def clean_name(name):
    name = re.sub(r"\s+", " ", str(name or "")).strip(" ,.;")
    return name[:80]


def add(names, scope=None):
    """Add names (skipping ones already there, by meaning). Returns the full list."""
    with _lock:
        items = load(scope)
        keys = {term_key(it["name"]) for it in items}
        now = int(time.time())
        for n in names:
            n = clean_name(n)
            k = term_key(n)
            if not n or not k or k in keys or len(items) >= MAX_ITEMS:
                continue
            items.append({"name": n.lower() if n.isupper() else n[0].lower() + n[1:], "added": now})
            keys.add(k)
        _write(items, scope)
        return items


def remove(names, scope=None):
    with _lock:
        drop = {term_key(n) for n in names}
        items = [it for it in load(scope) if term_key(it["name"]) not in drop]
        _write(items, scope)
        return items


def clear(scope=None):
    with _lock:
        _write([], scope)
        return []
