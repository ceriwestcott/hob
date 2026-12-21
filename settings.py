"""Household display settings (data/settings-<household>.json): which units and temperatures to show.

Recipes are always stored in metric; these only change how amounts are displayed.
Defaults come from HOB_UNITS (metric|imperial) and HOB_TEMPERATURE (c|f).
"""
import json
import os
import threading

from pantry import DATA_DIR, scoped_file
CHOICES = {"units": ("metric", "imperial"), "temperature": ("c", "f")}
_lock = threading.Lock()


def defaults():
    units = os.environ.get("HOB_UNITS", "metric").strip().lower()
    units = units if units in CHOICES["units"] else "metric"
    temp = os.environ.get("HOB_TEMPERATURE", "").strip().lower().lstrip("°")
    if temp not in CHOICES["temperature"]:
        temp = "f" if units == "imperial" else "c"
    return {"units": units, "temperature": temp}


def load(scope=None):
    out = defaults()
    try:
        with open(scoped_file("settings", scope)) as fh:
            saved = json.load(fh)
        for k, allowed in CHOICES.items():
            if saved.get(k) in allowed:
                out[k] = saved[k]
    except (OSError, ValueError):
        pass
    return out


def update(changes, scope=None):
    with _lock:
        cur = load(scope)
        for k, allowed in CHOICES.items():
            v = changes.get(k)
            if v is not None:
                if v not in allowed:
                    raise ValueError(f"{k} must be one of: {', '.join(allowed)}")
                cur[k] = v
        os.makedirs(DATA_DIR, exist_ok=True)
        path = scoped_file("settings", scope)
        tmp = path + ".tmp"
        with open(tmp, "w") as fh:
            json.dump(cur, fh, indent=1)
        os.replace(tmp, path)
        return cur
