"""Sign-in sessions for Hob.

People sign in with their Mealie username and password. Hob checks them with Mealie, then creates a
long-lived Mealie API token for that person and device and keeps it here, on the server. The browser
only gets a random session id in an HttpOnly cookie; the password is never stored and the Mealie
token never reaches the browser. Signing out deletes the Mealie token.

Sessions live in DATA_DIR/sessions.json (mode 600). Only a hash of each session id is stored.
"""
import hashlib
import json
import os
import secrets
import threading
import time

from pantry import DATA_DIR

FILE = os.path.join(DATA_DIR, "sessions.json")
COOKIE = "hob_session"
IDLE_REMEMBER = 60 * 86400   # "keep me signed in": 60 days since last use
IDLE_SHORT = 12 * 3600       # otherwise: 12 hours since last use
TOUCH_EVERY = 600            # write last-used times at most every 10 minutes

_lock = threading.Lock()
_sessions = None


def _hash(sid):
    return hashlib.sha256(sid.encode()).hexdigest()


def _load():
    global _sessions
    if _sessions is None:
        try:
            with open(FILE, encoding="utf-8") as fh:
                _sessions = json.load(fh)
        except (OSError, ValueError):
            _sessions = {}
    return _sessions


def _save():
    os.makedirs(DATA_DIR, exist_ok=True)
    tmp = FILE + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(_sessions, fh, indent=1)
    os.replace(tmp, FILE)


def _expired(s, now):
    return now - s.get("last", 0) > (IDLE_REMEMBER if s.get("remember") else IDLE_SHORT)


def max_age(remember):
    """Cookie lifetime: None = until the browser closes."""
    return IDLE_REMEMBER if remember else None


def create(token, token_id, user, remember, device=""):
    sid = secrets.token_urlsafe(32)
    now = int(time.time())
    with _lock:
        _load()[_hash(sid)] = {"token": token, "token_id": token_id, "user": user, "remember": bool(remember),
                               "device": device[:80], "created": now, "last": now}
        _save()
    return sid


def get(sid):
    """The session for this id, or None. Expired sessions are removed and returned in `ended`."""
    if not sid:
        return None
    now = int(time.time())
    with _lock:
        sessions = _load()
        s = sessions.get(_hash(sid))
        if not s:
            return None
        if _expired(s, now):
            ended.append(sessions.pop(_hash(sid)))
            _save()
            return None
        if now - s.get("last", 0) > TOUCH_EVERY:
            s["last"] = now
            _save()
        return s


def update_user(sid, user):
    with _lock:
        s = _load().get(_hash(sid))
        if s:
            s["user"] = user
            _save()


def destroy(sid):
    """Remove a session; returns it (so its Mealie token can be deleted) or None."""
    if not sid:
        return None
    with _lock:
        s = _load().pop(_hash(sid), None)
        if s:
            _save()
        return s


def prune():
    """Drop expired sessions; they are added to `ended`."""
    now = int(time.time())
    with _lock:
        sessions = _load()
        gone = [k for k, s in sessions.items() if _expired(s, now)]
        for k in gone:
            ended.append(sessions.pop(k))
        if gone:
            _save()


# Ended sessions whose Mealie tokens still need deleting (the server does that).
ended = []


# ---------------------------------------------------------------- slowing down password guessing

WINDOW = 15 * 60
MAX_FAILS = 8
_fails = {}
_fail_lock = threading.Lock()


def _recent(key, now):
    return [t for t in _fails.get(key, []) if now - t < WINDOW]


def throttled(*keys):
    """Seconds to wait if any key (an IP address, a username) has failed too often lately, else 0."""
    now = time.time()
    with _fail_lock:
        for k in keys:
            recent = _recent(k, now)
            if len(recent) >= MAX_FAILS:
                return int(WINDOW - (now - recent[0])) + 1
    return 0


def failed(*keys):
    now = time.time()
    with _fail_lock:
        for k in keys:
            _fails[k] = _recent(k, now) + [now]


def succeeded(*keys):
    with _fail_lock:
        for k in keys:
            _fails.pop(k, None)
