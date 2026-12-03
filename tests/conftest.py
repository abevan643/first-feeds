"""Shared set-up for the tests: serves the app locally and gives each test a fresh phone-sized browser."""
import functools
import http.server
import json
import os
import threading

import pytest
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8799
BASE = f"http://localhost:{PORT}/index.html"


@pytest.fixture(scope="session")
def server():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    httpd = http.server.ThreadingHTTPServer(("localhost", PORT), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    yield BASE
    httpd.shutdown()


@pytest.fixture(scope="session")
def browser():
    with sync_playwright() as p:
        b = p.chromium.launch()
        yield b
        b.close()


@pytest.fixture
def page(browser, server):
    """A phone-sized page with no saved data. Fails the test if the app logs any error."""
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-GB")
    pg = ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.goto(server)
    pg.evaluate("localStorage.clear()")
    pg.reload()
    pg.wait_for_timeout(300)
    pg.errors = errors
    yield pg
    ctx.close()
    assert not errors, f"Errors in the app: {errors}"


def load_state(pg, state, route="#home"):
    """Put a saved record on the phone and open a screen."""
    pg.evaluate("s => localStorage.setItem('feedingLog.v2', s)", json.dumps(state))
    pg.goto(BASE + route)
    pg.reload()
    pg.wait_for_timeout(300)


def saved(pg):
    return pg.evaluate("JSON.parse(localStorage.getItem('feedingLog.v2'))")
