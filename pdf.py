"""PDF export: a printable recipe page and a shopping-list checklist (A4, fpdf2).

The browser sends the text exactly as it is shown on screen (scaled amounts, British units), so the PDF
matches what you were looking at. Only the photo is fetched here, from Mealie.
"""
import io
import os
import re

from fpdf import FPDF

FONT_DIR = os.environ.get("HOB_FONT_DIR", "/usr/share/fonts/truetype/liberation")
SANS = {"": "LiberationSans-Regular.ttf", "B": "LiberationSans-Bold.ttf", "I": "LiberationSans-Italic.ttf"}
MONO = {"": "LiberationMono-Regular.ttf", "B": "LiberationMono-Bold.ttf"}

INK = (20, 20, 20)
INK2 = (61, 61, 58)
MUTE = (116, 116, 111)
LINE = (220, 220, 215)
WASH = (244, 244, 242)
MARK = (255, 225, 74)

PAGE_W, PAGE_H = 210, 297
M = 16  # margin, mm
TOP = 16
BOTTOM = PAGE_H - 18  # leave room for the footer


_GLYPHS = None


def _glyphs():
    global _GLYPHS
    if _GLYPHS is None:
        from fontTools.ttLib import TTFont
        _GLYPHS = set(TTFont(os.path.join(FONT_DIR, SANS[""])).getBestCmap().keys())
    return _GLYPHS


def _s(v, limit=4000):
    return str(v if v is not None else "").strip()[:limit]


class Doc(FPDF):
    def __init__(self, footer_left=""):
        super().__init__(format="A4", unit="mm")
        self.set_auto_page_break(False)
        self.set_margins(M, TOP, M)
        self.footer_left = footer_left
        for style, f in SANS.items():
            self.add_font("sans", style, os.path.join(FONT_DIR, f))
        for style, f in MONO.items():
            self.add_font("mono", style, os.path.join(FONT_DIR, f))
        self.set_title("Hob")
        self.set_creator("Hob")

    def clean(self, text):
        text = _s(text, 20000).replace("\r", "")
        text = re.sub(r"[\u200b-\u200f\ufe0f\u2060]", "", text)
        out = []
        for ch in text:
            if ch == "\n" or self._has(ch):
                out.append(ch)
            elif ch in "\u2018\u2019":
                out.append("'")
            elif ch in "\u201c\u201d":
                out.append('"')
        return re.sub(r"[ \t]{2,}", " ", "".join(out)).strip()

    def _has(self, ch):
        # Characters the font can't draw (emoji, mostly from TikTok captions) are dropped.
        return ord(ch) in _glyphs()

    def footer(self):
        self.set_y(PAGE_H - 12)
        self.set_font("mono", "", 7)
        self.set_text_color(*MUTE)
        self.cell(0, 4, self.clean(self.footer_left), align="L")
        self.set_x(M)
        self.cell(0, 4, f"{self.page_no()} / {{nb}}", align="R")

    # -- helpers
    def font(self, fam="sans", style="", size=10, color=INK):
        self.set_font(fam, style, size)
        self.set_text_color(*color)

    def multi_cell(self, *a, **k):
        k.setdefault("align", "L")
        return super().multi_cell(*a, **k)

    def lines(self, w, text, lh):
        """How many mm a multi_cell of this width/text would take."""
        if not text:
            return 0
        return len(self.multi_cell(w, lh, text, dry_run=True, output="LINES")) * lh

    def goto(self, n):
        """Switch to page n. fpdf2 remembers the last font/colours across pages, but each page's
        content stream has its own state, so forget them and let the next set_* call write them out."""
        font = (self.font_family, self.font_style + ("U" if self.underline else ""), self.font_size_pt)
        draw, fill = self.draw_color, self.fill_color
        self.page = n
        self.font_family = ""
        self.current_font = None
        self.draw_color = self.fill_color = None
        if font[0]:
            self.set_font(*font)
        if draw is not None:
            self.set_draw_color(draw)
        if fill is not None:
            self.set_fill_color(fill)

    def need(self, h, col):
        """Make sure h mm fit in the current column; move to the next (existing or new) page if not."""
        if self.get_y() + h <= BOTTOM:
            return
        if self.page < self.pages_count:
            self.goto(self.page + 1)
        else:
            self.add_page()
        self.set_y(TOP)
        self.set_x(col[0])


# ---------------------------------------------------------------- recipe

def _photo(image_bytes, ratio=4 / 3, width_px=900):
    """Crop to 4:3 and recompress as JPEG so the PDF stays small. Returns a file-like object or None."""
    if not image_bytes:
        return None
    try:
        from PIL import Image
        im = Image.open(io.BytesIO(image_bytes))
        im = im.convert("RGB")
        w, h = im.size
        if w / h > ratio:
            nw = int(h * ratio)
            im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
        else:
            nh = int(w / ratio)
            im = im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
        if im.width > width_px:
            im = im.resize((width_px, int(width_px / ratio)), Image.LANCZOS)
        out = io.BytesIO()
        im.save(out, "JPEG", quality=82, optimize=True)
        out.seek(0)
        return out
    except Exception:
        return None


def recipe_pdf(d, image_bytes=None):
    """d: {name, categories[], description, meta[[k,v]], servesNote, ingredients[{title}|{amount, food, note}],
    steps[{title?, text}], notes[{title, text}], nutrition[[k,v]], tags[], source{label,url}}"""
    name = _s(d.get("name"), 300) or "Recipe"
    src = d.get("source") or {}
    pdf = Doc(footer_left=f"Hob  ·  {src.get('label')}" if src.get("label") else "Hob")
    name = pdf.clean(name)
    pdf.set_title(name)
    pdf.alias_nb_pages()
    pdf.add_page()
    full_w = PAGE_W - 2 * M

    # ---- header: text on the left, photo on the right
    photo = _photo(image_bytes)
    img_w = 64 if photo else 0
    img_h = img_w * 3 / 4
    text_w = full_w - (img_w + 8 if photo else 0)
    if photo:
        pdf.image(photo, x=PAGE_W - M - img_w, y=TOP, w=img_w, h=img_h)

    y = TOP
    cats = [pdf.clean(c) for c in (d.get("categories") or [])[:6] if _s(c)]
    if cats:
        pdf.set_xy(M, y)
        pdf.font("mono", "", 7.5, MUTE)
        pdf.multi_cell(text_w, 4, " / ".join(cats).upper())
        y = pdf.get_y() + 1.5
    pdf.set_xy(M, y)
    size = 24 if len(name) < 40 else 20 if len(name) < 80 else 16
    pdf.font("sans", "B", size)
    pdf.multi_cell(text_w, size * 0.42, name)
    y = pdf.get_y() + 3

    desc = pdf.clean(d.get("description"))
    if desc:
        if len(desc) > 600:
            desc = desc[:600].rsplit(" ", 1)[0] + "…"
        pdf.set_xy(M, y)
        pdf.font("sans", "", 9.5, INK2)
        pdf.multi_cell(text_w, 4.6, desc)
        y = pdf.get_y() + 3

    meta = [(pdf.clean(k), pdf.clean(v)) for k, v in (d.get("meta") or [])[:5] if _s(v)]
    if meta:
        # Below the photo if the text ran out first, otherwise straight under the text.
        cell_w = min(36, text_w / len(meta)) if y < TOP + img_h - 14 else min(36, full_w / len(meta))
        row_w = cell_w * len(meta)
        pdf.set_draw_color(*LINE)
        pdf.set_line_width(0.25)
        pdf.line(M, y, M + row_w, y)
        for i, (k, v) in enumerate(meta):
            x = M + i * cell_w
            pdf.set_xy(x, y + 2)
            pdf.font("mono", "", 6.5, MUTE)
            pdf.cell(cell_w - 2, 3, k.upper())
            pdf.set_xy(x, y + 5.6)
            pdf.font("sans", "B", 9.5)
            v = re.sub(r"\s*\(.+\)\s*$", "", v)
            pdf.cell(cell_w - 2, 4.5, v)
            if i:
                pdf.line(x - 2.5, y, x - 2.5, y + 11.5)
        y += 11.5
        pdf.line(M, y, M + row_w, y)

    y = max(y, TOP + img_h) + 7

    # ---- heavy rule, then two columns: ingredients | method
    pdf.set_draw_color(*INK)
    pdf.set_line_width(0.6)
    pdf.line(M, y, PAGE_W - M, y)
    y += 5
    start_page = pdf.page

    left = (M, 60)
    right = (M + 60 + 9, full_w - 60 - 9)

    # ingredients
    pdf.set_xy(left[0], y)
    pdf.font("sans", "B", 12)
    pdf.cell(left[1], 6, "Ingredients")
    serves = pdf.clean(d.get("servesNote"))
    if serves:
        pdf.set_xy(left[0], y + 6.5)
        pdf.font("mono", "", 7.5, MUTE)
        pdf.cell(left[1], 4, serves)
        pdf.set_y(y + 12)
    else:
        pdf.set_y(y + 9)
    amt_w = 19
    for ing in (d.get("ingredients") or [])[:200]:
        if ing.get("title"):
            t = pdf.clean(ing["title"]).upper()
            pdf.need(10, left)
            pdf.set_x(left[0])
            pdf.set_y(pdf.get_y() + 1.5)
            pdf.font("mono", "B", 7.5, INK)
            pdf.set_x(left[0])
            pdf.multi_cell(left[1], 4, t)
            pdf.set_y(pdf.get_y() + 0.5)
            continue
        amount = pdf.clean(ing.get("amount"))
        food = pdf.clean(ing.get("food"))
        note = pdf.clean(ing.get("note"))
        what = food + (f", {note}" if food and note else note)
        if not (amount or what):
            continue
        w_what = left[1] - (amt_w if amount else 0)
        pdf.font("mono", "B", 8)
        h_amt = pdf.lines(amt_w - 1.5, amount, 4.3)
        pdf.font("sans", "", 9)
        h = max(pdf.lines(w_what, what, 4.3), h_amt, 4.3) + 2.2
        pdf.need(h, left)
        top = pdf.get_y()
        if amount:
            pdf.set_xy(left[0], top + 1.1)
            pdf.font("mono", "B", 8)
            pdf.multi_cell(amt_w - 1.5, 4.3, amount)
        # food in ink, the note in grey, flowing as one paragraph
        x0 = left[0] + (amt_w if amount else 0)
        pdf.set_left_margin(x0)
        pdf.set_right_margin(PAGE_W - (left[0] + left[1]))
        pdf.set_xy(x0, top + 1.1)
        if food:
            pdf.font("sans", "", 9, INK)
            pdf.write(4.3, food)
        if note:
            pdf.font("sans", "", 9, MUTE)
            pdf.write(4.3, (", " if food else "") + note)
        pdf.set_margins(M, TOP, M)
        pdf.set_draw_color(*LINE)
        pdf.set_line_width(0.2)
        pdf.line(left[0], top + h, left[0] + left[1], top + h)
        pdf.set_y(top + h)

    # method (starts back at the top of the columns)
    pdf.goto(start_page)
    pdf.set_xy(right[0], y)
    pdf.font("sans", "B", 12)
    pdf.cell(right[1], 6, "Method")
    pdf.set_y(y + 9)
    n = 0
    for st in (d.get("steps") or [])[:100]:
        if st.get("title"):
            pdf.need(12, right)
            pdf.set_y(pdf.get_y() + 2)
            pdf.set_x(right[0])
            pdf.font("sans", "B", 10)
            pdf.multi_cell(right[1], 5, pdf.clean(st["title"]))
            pdf.set_y(pdf.get_y() + 1)
        text = pdf.clean(st.get("text"))
        if not text:
            continue
        n += 1
        pdf.font("sans", "", 10)
        h = pdf.lines(right[1] - 10, text, 5) + 4
        pdf.need(h, right)
        top = pdf.get_y()
        pdf.set_xy(right[0], top + 1.6)
        pdf.font("mono", "B", 8.5, MUTE)
        pdf.cell(9, 5, f"{n:02d}")
        pdf.set_xy(right[0] + 10, top + 1.6)
        pdf.font("sans", "", 10, INK)
        pdf.multi_cell(right[1] - 10, 5, text)
        pdf.set_y(top + h)
    if not n:
        pdf.set_x(right[0])
        pdf.font("sans", "I", 10, MUTE)
        pdf.cell(right[1], 6, "No method yet.")
        pdf.set_y(pdf.get_y() + 6)

    # notes, nutrition and tags follow the method
    notes = [(pdf.clean(x.get("title")), pdf.clean(x.get("text"))) for x in (d.get("notes") or [])[:20] if _s(x.get("text"))]
    if notes:
        pdf.set_y(pdf.get_y() + 5)
        pdf.font("sans", "", 9.5)
        for title, text in notes:
            body = f"{title}. {text}" if title else text
            h = pdf.lines(right[1] - 8, body, 4.6) + 5
            pdf.need(h + 5, right)
            top = pdf.get_y()
            pdf.set_fill_color(*WASH)
            pdf.rect(right[0], top, right[1], h, "F")
            pdf.set_fill_color(*MARK)
            pdf.rect(right[0], top, 1.1, h, "F")
            pdf.set_xy(right[0] + 5, top + 2.5)
            pdf.font("sans", "", 9.5, INK)
            pdf.multi_cell(right[1] - 8, 4.6, body)
            pdf.set_y(top + h + 2)

    nut = [(pdf.clean(k), pdf.clean(v)) for k, v in (d.get("nutrition") or [])[:12]]
    if nut:
        rows = (len(nut) + 1) // 2
        pdf.need(12 + rows * 5.5, right)
        pdf.set_y(pdf.get_y() + 4)
        pdf.set_x(right[0])
        pdf.font("sans", "B", 10)
        pdf.cell(30, 5, "Nutrition")
        pdf.font("mono", "", 7.5, MUTE)
        pdf.cell(40, 5, "per serving")
        top = pdf.get_y() + 6.5
        col_w = (right[1] - 6) / 2
        pdf.set_draw_color(*LINE)
        pdf.set_line_width(0.2)
        for i, (k, v) in enumerate(nut):
            cx = right[0] + (i // rows) * (col_w + 6)
            cy = top + (i % rows) * 5.5
            pdf.line(cx, cy, cx + col_w, cy)
            pdf.set_xy(cx, cy + 0.6)
            pdf.font("sans", "", 8.5, MUTE)
            pdf.cell(col_w / 2, 4.5, k)
            pdf.font("mono", "", 8.5, INK)
            pdf.cell(col_w / 2, 4.5, v, align="R")
        pdf.set_y(top + rows * 5.5)

    if src.get("url"):
        pdf.need(10, right)
        pdf.set_y(pdf.get_y() + 5)
        pdf.set_x(right[0])
        pdf.font("sans", "", 8.5, MUTE)
        url = _s(src["url"], 500)
        pdf.cell(right[1], 4.5, pdf.clean(f"From {src.get('label') or url}"), link=url if re.match(r"^https?://", url) else "")

    # make sure we end on the last page that has content
    pdf.goto(pdf.pages_count)
    return bytes(pdf.output())


# ---------------------------------------------------------------- shopping list

def list_pdf(d):
    """d: {heading, subheading?, lines[str]} -> a checklist."""
    heading = _s(d.get("heading"), 200) or "Shopping list"
    pdf = Doc(footer_left="Hob")
    heading = pdf.clean(heading)
    pdf.set_title(heading)
    pdf.alias_nb_pages()
    pdf.add_page()
    full_w = PAGE_W - 2 * M
    pdf.set_xy(M, TOP)
    pdf.font("sans", "B", 22)
    pdf.multi_cell(full_w, 9, heading)
    sub = pdf.clean(d.get("subheading"))
    items = [pdf.clean(x) for x in (d.get("lines") or [])[:500] if _s(x)]
    pdf.set_x(M)
    pdf.font("mono", "", 8, MUTE)
    pdf.multi_cell(full_w, 5, (sub + "  ·  " if sub else "") + f"{len(items)} item{'' if len(items) == 1 else 's'}")
    y = pdf.get_y() + 3
    pdf.set_draw_color(*INK)
    pdf.set_line_width(0.6)
    pdf.line(M, y, PAGE_W - M, y)
    pdf.set_y(y + 1)

    # two columns when the list is long
    two = len(items) > 22
    col_w = (full_w - 10) / 2 if two else full_w
    cols = [(M, col_w), (M + col_w + 10, col_w)] if two else [(M, col_w)]
    start_y = pdf.get_y()
    per_col = (len(items) + 1) // 2 if two else len(items)
    page0 = pdf.page
    for ci, col in enumerate(cols):
        pdf.goto(page0)
        pdf.set_y(start_y)
        for text in items[ci * per_col:(ci + 1) * per_col]:
            pdf.font("sans", "", 10.5)
            h = pdf.lines(col[1] - 9, text, 5) + 3.2
            pdf.need(h, col)
            top = pdf.get_y()
            pdf.set_draw_color(*INK2)
            pdf.set_line_width(0.3)
            pdf.rect(col[0] + 0.5, top + 2, 3.8, 3.8)
            pdf.set_xy(col[0] + 8, top + 1.6)
            pdf.multi_cell(col[1] - 9, 5, text)
            pdf.set_draw_color(*LINE)
            pdf.set_line_width(0.2)
            pdf.line(col[0], top + h, col[0] + col[1], top + h)
            pdf.set_y(top + h)
    pdf.goto(pdf.pages_count)
    return bytes(pdf.output())
