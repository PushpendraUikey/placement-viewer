"""Log in to the placement site, and reuse that login for plain HTTP requests.

The blog is behind IITB SSO. `login()` opens a browser window with its own
profile; you sign in there by hand, and only the resulting iitb.ac.in cookies
are saved, in data/session.json (readable by you only). No password is seen
or stored by this code.
"""
import json
import os
import time
from pathlib import Path
from urllib.parse import urlsplit

import requests

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
SESSION_FILE = DATA / "session.json"
BLOG_URL = "https://campus.placements.iitb.ac.in/blog/placement/"
USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36"


class LoginRequired(Exception):
    """The saved session is missing or has expired."""


def login(timeout_s: int = 600) -> None:
    """Open a browser window and wait until the blog itself is showing."""
    from playwright.sync_api import Error, sync_playwright

    DATA.mkdir(mode=0o700, exist_ok=True)
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(DATA / "browser-profile"), channel="chrome", headless=False, no_viewport=True)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(BLOG_URL)
        deadline = time.time() + timeout_s
        while time.time() < deadline:
            try:
                # any tab counts: the student portal opens the blog in a new one
                if any(t.url.startswith(BLOG_URL) and t.query_selector("article") for t in ctx.pages):
                    save_cookies(ctx.cookies())
                    ctx.close()
                    return
                ctx.pages[0].wait_for_timeout(1000)
            except IndexError:
                raise LoginRequired("The login window was closed before login finished.")
            except Error:  # page was navigating; look again
                if not ctx.pages:
                    raise LoginRequired("The login window was closed before login finished.")
                time.sleep(1)
        ctx.close()
    raise LoginRequired("Timed out waiting for login.")


def write_private(path: Path, text: str) -> None:
    """Replace a file in one step, readable by you only. A crash part-way
    leaves the old file as it was."""
    tmp = path.with_name(path.name + ".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(text)
    os.replace(tmp, path)


def save_cookies(cookies: list[dict]) -> None:
    keep = [{k: c[k] for k in ("name", "value", "domain", "path")}
            for c in cookies if c["domain"].lstrip(".").endswith("iitb.ac.in")]
    write_private(SESSION_FILE, json.dumps(keep))


def http_session() -> requests.Session:
    if not SESSION_FILE.exists():
        raise LoginRequired("Not logged in yet.")
    s = requests.Session()
    s.headers["User-Agent"] = USER_AGENT
    for c in json.loads(SESSION_FILE.read_text()):
        s.cookies.set(c["name"], c["value"], domain=c["domain"], path=c["path"])
    return s


def get(s: requests.Session, url: str, **kw) -> requests.Response:
    """GET that turns 'bounced to a login page' into LoginRequired.

    When only the site's own session has expired, the SSO renews it silently but
    then lands on the home page instead of `url`. Asking once more gets the page."""
    for _ in range(2):
        r = s.get(url, timeout=30, **kw)
        if "sso.iitb.ac.in" in r.url or r.status_code == 401:
            break
        if urlsplit(r.url).path == urlsplit(url).path:
            return r
    raise LoginRequired("Session expired; log in again.")


if __name__ == "__main__":
    login()
    print("Logged in; session saved.")
