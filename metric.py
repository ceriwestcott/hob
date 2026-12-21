"""British/metric conversion for Hob.

Everything here is pure functions over plain dicts/strings so it can be tested on its own.
Conversions are idempotent: running them on already-metric text or ingredients changes nothing.
"""
import re
from fractions import Fraction

# ---------------------------------------------------------------- numbers

VULGAR = {"½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875}
NICE_FRACTIONS = [(0, ""), (1 / 8, "1/8"), (1 / 4, "1/4"), (1 / 3, "1/3"), (1 / 2, "1/2"), (2 / 3, "2/3"), (3 / 4, "3/4"), (1, "")]
METRIC_UNITS = {"gram", "kilogram", "millilitre", "litre", "milligram"}

# A quantity written in text: "1 1/2", "1½", "1 ½", "3/4", "2.5", "½", "2"
Q = r"(?:\d+\s*[½¼¾⅓⅔⅛⅜⅝⅞]|\d+\s+\d+/\d+|\d+/\d+|\d+(?:\.\d+)?|[½¼¾⅓⅔⅛⅜⅝⅞])"


def parse_q(s):
    s = s.strip()
    total = 0.0
    for ch, v in VULGAR.items():
        if ch in s:
            total += v
            s = s.replace(ch, " ")
    for part in s.split():
        if "/" in part:
            a, b = part.split("/", 1)
            if float(b):
                total += float(a) / float(b)
        elif part:
            total += float(part)
    return total


def round_metric(v):
    """Round grams/millilitres to amounts a person would weigh or measure."""
    if v <= 0:
        return 0
    if v < 5:
        return round(v * 2) / 2 or 0.5
    if v < 20:
        return round(v)
    if v < 100:
        return round(v / 5) * 5
    if v < 500:
        return round(v / 10) * 10
    return round(v / 25) * 25


def fmt_num(v):
    if v is None:
        return ""
    if abs(v - round(v)) < 1e-9:
        return str(int(round(v)))
    return ("%.2f" % v).rstrip("0").rstrip(".")


def fmt_fraction(v):
    """ASCII fraction for the editor: 1.5 -> '1 1/2', 0.333 -> '1/3'."""
    if v is None:
        return ""
    whole = int(v)
    rest = v - whole
    for val, txt in NICE_FRACTIONS:
        if abs(rest - val) < 0.02:
            if val == 1:
                return str(whole + 1)
            if not txt:
                return str(whole)
            return f"{whole} {txt}" if whole else txt
    return fmt_num(round(v, 2))


# ---------------------------------------------------------------- words

def _cap_like(src, repl):
    if src[:1].isupper():
        return repl[:1].upper() + repl[1:]
    return repl


# (pattern, replacement). Order matters: longer phrases first.
WORDS = [
    (r"heavy whipping cream|heavy cream", "double cream"),
    (r"half[- ]and[- ]half", "single cream"),
    (r"all[- ]purpose flour|AP flour", "plain flour"),
    (r"self[- ]rising flour", "self-raising flour"),
    (r"confectioners'? sugar|confectioner's sugar|powdered sugar", "icing sugar"),
    (r"superfine sugar", "caster sugar"),
    (r"corn ?starch", "cornflour"),
    (r"baking soda", "bicarbonate of soda"),
    (r"tomato paste", "tomato purée"),
    (r"lean ground beef", "lean beef mince"),
    (r"ground (beef|pork|lamb|turkey|chicken|veal)", r"\1 mince"),
    (r"garbanzo beans?", "chickpeas"),
    (r"canola oil", "rapeseed oil"),
    (r"red pepper flakes|crushed red pepper flakes|crushed red pepper", "chilli flakes"),
    (r"kosher salt", "sea salt"),
    (r"bell peppers", "peppers"),
    (r"bell pepper", "pepper"),
    (r"green onions|scallions", "spring onions"),
    (r"green onion|scallion", "spring onion"),
    (r"cilantro", "coriander"),
    (r"zucchinis|zucchini", "courgettes"),
    (r"eggplants", "aubergines"),
    (r"eggplant", "aubergine"),
    (r"arugula", "rocket"),
    (r"shrimps?(?! paste)", "prawns"),
    (r"rutabagas?", "swede"),
    (r"fava beans?", "broad beans"),
    (r"snow peas", "mangetout"),
    (r"molasses", "black treacle"),
    (r"corn kernels", "sweetcorn"),
    (r"chicken broth", "chicken stock"),
    (r"beef broth", "beef stock"),
    (r"vegetable broth", "vegetable stock"),
    (r"broth", "stock"),
    (r"yogurts?", "yoghurt"),
    (r"chil(?:i|e)s|chil(?:i|e)es", "chillies"),
    (r"chil(?:i|e)", "chilli"),
    # kitchen words
    (r"plastic wrap", "cling film"),
    (r"alumin(?:i)?um foil|tin foil", "foil"),
    (r"parchment paper", "baking paper"),
    (r"paper towels?", "kitchen paper"),
    (r"cookie sheet|baking sheet|sheet pan", "baking tray"),
    (r"loaf pan", "loaf tin"),
    (r"cake pan", "cake tin"),
    (r"muffin pan", "muffin tin"),
    (r"baking pan", "baking tin"),
    (r"bundt pan", "bundt tin"),
    (r"skillet", "frying pan"),
    (r"stove ?top|stove", "hob"),
    (r"broiler", "grill"),
    (r"broiled", "grilled"),
    (r"broiling", "grilling"),
    (r"broil", "grill"),
    # spelling
    (r"flavorful", "flavourful"),
    (r"flavored", "flavoured"),
    (r"flavors", "flavours"),
    (r"flavor", "flavour"),
    (r"colors", "colours"),
    (r"color", "colour"),
    (r"favorite", "favourite"),
    (r"center", "centre"),
    (r"milliliters?", "ml"),
    (r"liters", "litres"),
    (r"liter", "litre"),
]
_WORDS = [(re.compile(r"\b(?:" + p + r")\b", re.I), r) for p, r in WORDS]


def british_words(text):
    if not text:
        return text
    for rx, repl in _WORDS:
        def sub(m, repl=repl):
            out = m.expand(repl) if "\\" in repl else repl
            return _cap_like(m.group(0), out)
        text = rx.sub(sub, text)
    return text


# ---------------------------------------------------------------- text conversion (method steps, notes)

def _c_from_f(f):
    c = (f - 32) * 5 / 9
    if c >= 100:
        c10 = int(round(c / 10) * 10)
        return f"{c10}°C ({c10 - 20}°C fan)"
    return f"{int(round(c))}°C"


def _cm(inches):
    cm = inches * 2.54
    if cm < 5:
        v = round(cm * 2) / 2 or 0.5
    else:
        v = round(cm)
    return fmt_num(v)


def _range(m, conv):
    a = conv(parse_q(m.group(1)))
    if m.group(2):
        b = conv(parse_q(m.group(2)))
        return f"{a}–{b}" if a != b else a
    return a


F_TOK = r"\d{2,3}\s*(?:°\s*F\b|degrees\s*(?:F\b|Fahrenheit)|deg\.?\s*F\b|F\b)"
C_TOK = r"\d{2,3}\s*°\s*C(?:\s*\(\s*\d{2,3}\s*°\s*C\s*fan\s*\))?"
RX_C_WORDS = re.compile(r"(\d{2,3})\s*(?:degrees|deg\.?)\s*(?:C\b|Celsius|centigrade)", re.I)
RX_C_THEN_F = re.compile(r"(" + C_TOK + r")\s*(?:/|or)\s*" + F_TOK)
RX_C_BRACKET_F = re.compile(r"(" + C_TOK + r")\s*\(\s*" + F_TOK + r"\s*\)")
RX_F_THEN_C = re.compile(F_TOK + r"\s*(?:/|or)\s*(" + C_TOK + r")")
RX_F_BRACKET_C = re.compile(F_TOK + r"\s*\(\s*(" + C_TOK + r")\s*\)")
RX_F = re.compile(r"(\d{2,3})\s*(?:°\s*F\b|°F|degrees\s*(?:F\b|Fahrenheit)|deg\.?\s*F\b|F\b(?=[\s.,;)]|$))")
RX_DIM = re.compile(r"(\d+(?:\.\d+)?)\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)(?:\s*(?:-|\s)?\s*(?:inch(?:es)?\b|in\.|\"|″))")
RX_INCH = re.compile(r"(" + Q + r")(?:\s*(?:-|–|to)\s*(" + Q + r"))?\s*(?:-\s*|\s)?(?:inch(?:es)?\b|″)")
RX_INCH_QUOTE = re.compile(r"(\d+(?:\.\d+)?)\"")
RX_CUPS = re.compile(r"(" + Q + r")(?:\s*(?:-|–|to)\s*(" + Q + r"))?\s*cups?\b", re.I)
RX_FLOZ = re.compile(r"(" + Q + r")(?:\s*(?:-|–|to)\s*(" + Q + r"))?\s*(?:fl\.?\s*oz\.?|fluid\s+ounces?)", re.I)
RX_LB = re.compile(r"(" + Q + r")(?:\s*(?:-|–|to)\s*(" + Q + r"))?\s*(?:pounds?|lbs?\.?)\b", re.I)
RX_OZ = re.compile(r"(" + Q + r")(?:\s*(?:-|–|to)\s*(" + Q + r"))?\s*(?:ounces?|oz\.?)\b", re.I)


def metric_text(text):
    """Convert °F, inches, cups, pounds and ounces in free text; British words. Idempotent."""
    if not text:
        return text
    text = RX_C_WORDS.sub(r"\1°C", text)
    text = RX_C_THEN_F.sub(r"\1", text)
    text = RX_C_BRACKET_F.sub(r"\1", text)
    text = RX_F_THEN_C.sub(r"\1", text)
    text = RX_F_BRACKET_C.sub(r"\1", text)
    text = RX_F.sub(lambda m: _c_from_f(int(m.group(1))), text)
    text = RX_DIM.sub(lambda m: f"{_cm(float(m.group(1)))} x {_cm(float(m.group(2)))} cm", text)
    text = RX_INCH.sub(lambda m: _range(m, _cm) + " cm", text)
    text = RX_INCH_QUOTE.sub(lambda m: _cm(float(m.group(1))) + " cm", text)
    text = RX_FLOZ.sub(lambda m: _range(m, lambda v: fmt_num(round_metric(v * 29.57))) + " ml", text)
    text = RX_CUPS.sub(lambda m: _range(m, lambda v: fmt_num(round_metric(v * 240))) + " ml", text)
    text = RX_LB.sub(lambda m: _range(m, lambda v: fmt_num(round_metric(v * 453.6))) + " g", text)
    text = RX_OZ.sub(lambda m: _range(m, lambda v: fmt_num(round_metric(v * 28.35))) + " g", text)
    return british_words(text)


# ---------------------------------------------------------------- ingredient conversion

US_UNITS = {
    "cup": ("vol", 240), "cups": ("vol", 240), "c": ("vol", 240),
    "fluid ounce": ("vol", 29.57), "fluid ounces": ("vol", 29.57), "fl oz": ("vol", 29.57),
    "pint": ("vol", 473), "pints": ("vol", 473), "pt": ("vol", 473),
    "quart": ("vol", 946), "quarts": ("vol", 946), "qt": ("vol", 946),
    "us gallon": ("vol", 3785), "gallon": ("vol", 3785), "gallons": ("vol", 3785), "gal": ("vol", 3785),
    "pound": ("mass", 453.6), "pounds": ("mass", 453.6), "lb": ("mass", 453.6), "lbs": ("mass", 453.6),
    "ounce": ("mass", 28.35), "ounces": ("mass", 28.35), "oz": ("mass", 28.35),
    "stick": ("stick", 113), "sticks": ("stick", 113),
}

# grams per US cup. None = it's a liquid, use millilitres.
DENSITY = {
    "flour": 125, "plain flour": 125, "self-raising flour": 125, "bread flour": 130, "strong white flour": 130,
    "wholemeal flour": 120, "whole wheat flour": 120, "cornflour": 120, "almond flour": 100, "ground almonds": 100,
    "sugar": 200, "caster sugar": 200, "granulated sugar": 200, "brown sugar": 220, "light brown sugar": 220,
    "dark brown sugar": 220, "soft brown sugar": 220, "demerara sugar": 220, "icing sugar": 120, "coconut sugar": 160,
    "butter": 227, "unsalted butter": 227, "salted butter": 227, "peanut butter": 250, "honey": 340,
    "rice": 185, "basmati rice": 185, "jasmine rice": 185, "long grain rice": 185, "risotto rice": 200,
    "arborio rice": 200, "cooked rice": 160, "brown rice": 190, "oats": 90, "rolled oats": 90, "porridge oats": 90,
    "quinoa": 170, "couscous": 180, "bulgur wheat": 160, "orzo": 170, "macaroni": 105, "pasta": 100,
    "lentils": 190, "red lentils": 190, "green lentils": 190,
    "cheese": 100, "cheddar": 100, "cheddar cheese": 100, "mozzarella": 100, "mozzarella cheese": 100,
    "parmesan": 90, "parmesan cheese": 90, "feta": 150, "feta cheese": 150, "cotija": 120, "cotija cheese": 120,
    "ricotta": 250, "cream cheese": 230, "cottage cheese": 225,
    "breadcrumbs": 60, "breadcrumb": 60, "bread crumbs": 60, "bread crumb": 60, "dried bread crumbs": 60, "panko": 50, "panko breadcrumbs": 50, "cocoa": 85, "cocoa powder": 85,
    "chocolate chips": 170, "chocolate": 170, "raisins": 150, "sultanas": 150, "dried cranberries": 120,
    "desiccated coconut": 80, "coconut flakes": 60,
    "almonds": 140, "walnuts": 100, "pecans": 100, "cashews": 140, "peanuts": 145, "pine nuts": 135,
    "nuts": 130, "sesame seeds": 145, "chia seeds": 170, "seeds": 140,
    "peas": 145, "frozen peas": 145, "sweetcorn": 165, "corn": 165, "chickpeas": 165, "beans": 180,
    "black beans": 180, "kidney beans": 180, "edamame": 150,
    "spinach": 30, "baby spinach": 30, "kale": 65, "cabbage": 90, "lettuce": 50, "rocket": 20, "kimchi": 150,
    "onion": 160, "red onion": 160, "spring onion": 100, "carrot": 130, "celery": 100, "pepper": 150,
    "tomato": 180, "cherry tomatoes": 150, "mushrooms": 70, "courgette": 125, "potato": 150,
    "sweet potato": 135, "broccoli": 90, "cauliflower": 100, "cucumber": 130,
    "coriander": 16, "parsley": 30, "basil": 20, "mint": 20, "dill": 10,
    "mayonnaise": 220, "mayo": 220, "yoghurt": 245, "greek yoghurt": 245, "sour cream": 230,
    "soured cream": 230, "crème fraîche": 230, "creme fraiche": 230,
    "chicken": 140, "cooked chicken": 140, "shredded chicken": 140, "beef mince": 225, "bacon": 150,
    "prawns": 145, "blueberries": 150, "strawberries": 150, "raspberries": 125, "berries": 145, "banana": 225,
    # liquids
    "water": None, "milk": None, "buttermilk": None, "stock": None, "cream": None, "double cream": None,
    "single cream": None, "juice": None, "oil": None, "vinegar": None, "wine": None, "beer": None,
    "sauce": None, "passata": None, "coconut milk": None, "coconut cream": None, "syrup": None,
    "maple syrup": None, "black pepper": None, "salt": None,
}

LIQUID_HINT = re.compile(r"\b(water|milk|stock|cream|juice|oil|vinegar|wine|beer|sauce|syrup|passata)\b")


def _singular(name):
    w = name.split(" ")
    last = w[-1]
    if last.endswith("ies"):
        last = last[:-3] + "y"
    elif last.endswith("oes") or last.endswith("ches") or last.endswith("shes"):
        last = last[:-2]
    elif last.endswith("s") and not last.endswith("ss"):
        last = last[:-1]
    return " ".join(w[:-1] + [last])


def grams_per_cup(food_name):
    """Return grams per cup, or None for a liquid/unknown (use ml)."""
    name = (food_name or "").lower().strip()
    if not name:
        return None
    for cand in (name, _singular(name)):
        words = cand.split(" ")
        # longest key that the name ends with (the head noun), then any contained key
        for n in range(len(words), 0, -1):
            key = " ".join(words[-n:])
            if key in DENSITY:
                return DENSITY[key]
    if LIQUID_HINT.search(name):
        return None
    best = None
    for key in DENSITY:
        if re.search(r"\b" + re.escape(key) + r"\b", name) and (best is None or len(key) > len(best)):
            best = key
    return DENSITY[best] if best else None


def unit_key(unit):
    if not unit:
        return None
    for k in ("name", "pluralName", "abbreviation"):
        v = (unit.get(k) or "").strip().lower()
        if v in US_UNITS:
            return v
    return None


def is_us_ingredient(ing):
    k = unit_key(ing.get("unit"))
    if not k:
        return False
    if US_UNITS[k][0] == "stick":
        return "butter" in ((ing.get("food") or {}).get("name") or "").lower()
    return True


def convert_amount(qty, ukey, food_name, uk_source=False):
    """Return (quantity, unit_name) in metric, or None when it should stay as it is."""
    kind, factor = US_UNITS[ukey]
    if qty is None or qty <= 0:
        return None
    if kind == "stick":
        if "butter" not in (food_name or "").lower():
            return None
        grams = qty * factor
        kind = "mass"
        value = grams
    elif kind == "mass":
        value = qty * factor
    else:
        if ukey in ("pint", "pints", "pt") and uk_source:
            factor = 568
        ml = qty * factor
        gpc = grams_per_cup(food_name)
        if gpc:
            kind, value = "mass", ml / 240 * gpc
        else:
            if ml < 45:  # small liquid amounts read better as spoons
                tbsp = round(ml / 15 * 2) / 2
                if tbsp >= 1:
                    return tbsp, "tablespoon"
                tsp = round(ml / 5 * 2) / 2 or 0.5
                return tsp, "teaspoon"
            kind, value = "vol", ml
    if kind == "mass":
        if value >= 1000:
            return round(value / 1000 * 20) / 20, "kilogram"
        return round_metric(value), "gram"
    if value >= 1000:
        return round(value / 1000 * 20) / 20, "litre"
    return round_metric(value), "millilitre"
