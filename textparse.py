"""Turn free recipe text (a TikTok caption, something pasted) into name / ingredients / steps."""
import re

from metric import Q

EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F\u200D\u2B00-\u2BFF\u2300-\u23FF\u25A0-\u25FF\u2190-\u21FF]")
HASHTAG = re.compile(r"(?:^|\s)#[\w\-]+")
BULLET = re.compile(r"^\s*(?:[-–—•*·+>]|\d{1,2}\s*[.)]\s*(?=\D)|step\s*\d{1,2}\s*[:.)\-–]?)\s*", re.I)
STEP_NUM = re.compile(r"^\s*(?:step\s*(\d{1,2})\s*[.):\-–]?|(\d{1,2})\s*[.):](?!\d))\s*(?=\S)", re.I)
INLINE_STEPS = re.compile(r"(?:(?<=\s)|^)(\d{1,2})[.)]\s+(?=[A-Za-z])")

ING_HEAD = re.compile(r"^(?:ingredients?|what you(?:'|’)?ll need|you(?:'|’)?ll need|you will need|shopping list)\b\s*(?:\(.*\))?\s*[:：\-–]?\s*$", re.I)
STEP_HEAD = re.compile(r"^(?:method|recipe|instructions?|directions?|steps?|how to(?: make)?(?: it)?|preparation|to make|making it)\b\s*[:：\-–]?\s*$", re.I)
SUB_HEAD = re.compile(r"^(?:for (?:the )?[\w ,&'’-]{2,30}|[\w ,&'’-]{2,25}:)\s*:?$", re.I)
SERVES = re.compile(r"\b(?:serves|servings?|feeds|makes)\s*[:\-]?\s*(\d{1,2})(?:\s*(?:-|–|to)\s*(\d{1,2}))?\b", re.I)
TIME_LINE = re.compile(r"^\s*(prep|prep time|cook|cook time|cooking time|total|total time)\s*[:\-–]\s*(.+)$", re.I)
QTY_START = re.compile(r"^\s*(?:" + Q + r"|a |an |one |two |three |four |five |six |half |handful|pinch|splash|knob|dash|some )", re.I)


def clean(line):
    line = EMOJI.sub("", line)
    line = HASHTAG.sub("", line)
    return re.sub(r"\s+", " ", line).strip()


def tidy_ingredient(line):
    """'400g (~2 cups) basmati rice' -> '400g basmati rice'; parentheses become a trailing note;
    '1 tin (400ml) coconut milk' -> '400 ml coconut milk, 1 tin'."""
    line = BULLET.sub("", line, count=1).strip()
    line = re.sub(r"\(\s*~?\s*(?:about\s*)?" + Q + r"\s*(?:-|–|to)?\s*(?:" + Q + r")?\s*(?:cups?|c\.|oz|ounces?|lbs?|pounds?)\s*\)", "", line, flags=re.I)
    m = re.match(r"^(" + Q + r")\s*(tins?|cans?|packs?|packets?|jars?|bags?|blocks?|bottles?|cartons?|pots?|tubs?)\s*\(\s*(\d+(?:\.\d+)?)\s*(g|ml|kg|l)\s*\)\s*(?:of\s+)?(.+)$", line, re.I)
    if m:
        line = f"{m.group(3)} {m.group(4)} {m.group(5)}, {m.group(1)} {m.group(2)}"
    notes = re.findall(r"\(([^()]*)\)", line)
    if notes:
        line = re.sub(r"\s*\([^()]*\)", "", line).strip()
        extra = ", ".join(n.strip() for n in notes if n.strip())
        if extra:
            line = f"{line}, {extra}" if "," not in line else f"{line} ({extra})"
    line = re.sub(r"\s+,", ",", line)
    return re.sub(r"\s+", " ", line).strip(" ,")


def split_inline_steps(text):
    """'1. Do this 2. Do that' -> ['Do this', 'Do that'] when the numbers run 1,2,3..."""
    marks = list(INLINE_STEPS.finditer(text))
    nums = [int(m.group(1)) for m in marks]
    if len(marks) >= 2 and nums[0] <= 2 and all(b > a for a, b in zip(nums, nums[1:])):
        parts = []
        head = text[:marks[0].start()].strip()
        if head:
            parts.append(head)
        for i, m in enumerate(marks):
            end = marks[i + 1].start() if i + 1 < len(marks) else len(text)
            parts.append(text[m.end():end].strip())
        return [p for p in parts if p]
    return [text]


INLINE_HEAD = re.compile(r"(?:^|\s)(ingredients?\s*[:：]?|(?:method|instructions?|directions?|steps?|how to make it)\s*[:：]?|recipe\s*[:：]?(?=\s*1[.)]))(?=\s)", re.I)
QTY_SPLIT = re.compile(r"(?:\d+(?:[./]\d+)?|[½¼¾⅓⅔])\s*[A-Za-z(]")


def split_inline_ingredients(text):
    """'5 chicken thighs 1 tbsp oil 1 tsp salt' -> one line per ingredient (splits before quantities
    that are outside brackets)."""
    parts, cur, depth = [], "", 0
    i = 0
    while i < len(text):
        ch = text[i]
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth = max(0, depth - 1)
        if depth == 0 and cur.strip() and text[i - 1:i] == " " and QTY_SPLIT.match(text, i) \
                and not re.search(r"(?:\d|x|and|or|to|-)\s*$", cur.strip()[-4:]):
            parts.append(cur.strip(" ,;"))
            cur = ""
        cur += ch
        i += 1
    if cur.strip(" ,;"):
        parts.append(cur.strip(" ,;"))
    return parts


def split_paragraph(text):
    marks = list(INLINE_HEAD.finditer(text))
    out, pos, section = [], 0, "intro"
    chosen = []
    for m in marks:
        word = m.group(1).lower()
        kind = "ing" if word.startswith("ingredient") else "steps"
        if kind == "ing" and any(k == "ing" for k, _ in chosen):
            continue
        if kind == "steps" and (any(k == "steps" for k, _ in chosen) or not any(k == "ing" for k, _ in chosen)):
            continue
        chosen.append((kind, m))
    for kind, m in chosen:
        chunk = text[pos:m.start()].strip()
        if chunk:
            out.extend(_split_chunk(chunk, section))
        out.append("Ingredients" if kind == "ing" else "Method")
        section, pos = kind, m.end()
    chunk = text[pos:].strip()
    if chunk:
        out.extend(_split_chunk(chunk, section))
    return out


def _split_chunk(chunk, section):
    if section == "ing":
        return split_inline_ingredients(chunk)
    if section == "steps":
        return split_inline_steps(chunk)
    return split_title(chunk)


STOP_TITLE = {"i", "i'm", "i’m", "i've", "i’ve", "this", "my", "you", "we", "it", "so", "just", "these", "made",
              "here", "here's", "here’s", "the", "if", "when", "today", "ok", "okay", "honestly", "omg"}
CONNECT = {"and", "with", "of", "the", "in", "a", "&", "on", "for", "or", "n", "'n'", "to"}


def split_title(chunk):
    """'One Pan Chicken and Coconut Rice I’m gonna make this again' -> [title, rest]."""
    words = chunk.split()
    n = 0
    for i, w in enumerate(words):
        lw = w.lower().strip(",.!:")
        if i >= 2 and lw in STOP_TITLE and w[:1].isupper():
            break
        if w[:1].isupper() or lw in CONNECT or w[:1].isdigit():
            n = i + 1
            continue
        break
    while n and words[n - 1].lower() in CONNECT:
        n -= 1
    if 2 <= n < len(words):
        return [" ".join(words[:n]), " ".join(words[n:])]
    return [chunk]


def parse_recipe_text(raw_lines, fallback_name="New recipe"):
    lines = []
    for ln in raw_lines:
        for piece in str(ln).replace("\r", "").split("\n"):
            c = clean(piece)
            if c:
                lines.append(c)
    # One long paragraph (a caption without line breaks): break it up around the headers.
    joined = " ".join(lines)
    if len(lines) <= 3 and (len(joined) > 200 or re.search(r"\bingredients?\s*[:：]", joined, re.I)):
        lines = split_paragraph(joined)
    out = {"name": "", "description": [], "ingredients": [], "steps": [], "servings": None,
           "prepTime": "", "cookTime": "", "totalTime": ""}
    section = "intro"
    has_headers = any(ING_HEAD.match(l) for l in lines)
    for idx, line in enumerate(lines):
        bare = line.strip(" :-–*_")
        if ING_HEAD.match(bare):
            section = "ing"
            continue
        if STEP_HEAD.match(bare) and (section == "ing" or not has_headers or idx > 0):
            section = "steps"
            continue
        sm = SERVES.search(line)
        if sm and len(line) < 40:
            out["servings"] = int(sm.group(1))
            continue
        tm = TIME_LINE.match(line)
        if tm and len(line) < 60:
            key = tm.group(1).lower().split()[0]
            out[{"prep": "prepTime", "cook": "cookTime", "cooking": "cookTime", "total": "totalTime"}[key]] = tm.group(2).strip()
            continue
        if section == "intro" and not has_headers:
            if STEP_NUM.match(line):
                section = "steps"
            elif QTY_START.match(line) and out["name"]:
                section = "ing"
        if section == "intro":
            if not out["name"]:
                out["name"] = line.strip(" .!:-–")
            else:
                out["description"].append(line)
        elif section == "ing":
            if STEP_NUM.match(line) and out["ingredients"] and not has_headers:
                section = "steps"
            elif SUB_HEAD.match(bare) and not QTY_START.match(bare) and len(bare) < 32:
                out["ingredients"].append("# " + bare.rstrip(":").strip())
                continue
            else:
                out["ingredients"].append(tidy_ingredient(line))
                continue
        if section == "steps":
            for part in split_inline_steps(line):
                part = STEP_NUM.sub("", part, count=1)
                part = BULLET.sub("", part, count=1).strip()
                if part and not re.fullmatch(r"(?:enjoy|done)[.!]*", part, re.I):
                    out["steps"].append(part)
    if not out["name"]:
        out["name"] = fallback_name
    out["ingredients"] = [i for i in out["ingredients"] if i and i != "#"]
    out["description"] = " ".join(out["description"]).strip()
    return out
