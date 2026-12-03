"""
Automated checks for the feeding log. Run before every release:

    pip install pytest playwright
    playwright install chromium
    pytest tests

Each test describes one thing the app must do, or must never do.
"""
import datetime
import json
import os
import re

from conftest import BASE, ROOT, load_state, saved


def iso(hours_ago):
    return (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=hours_ago)).isoformat()


def baby(feeding="mixed", hours_old=60):
    return {"birthWeight": 3420, "born": iso(hours_old), "feeding": feeding}


def ready_state(**extra):
    s = {"theme": "light", "welcomed": True, "baby": baby(), "entries": []}
    s.update(extra)
    return s


# ---------- First use ----------

def test_first_use_shows_welcome_then_baby_details(page):
    assert page.is_visible("#welcome-start")
    assert page.locator(".tabbar").is_hidden()
    page.click("#welcome-start")
    page.wait_for_timeout(200)
    assert page.is_visible("#baby-form")


def test_baby_details_are_checked(page):
    page.click("#welcome-start")
    page.click("#baby-form button[type=submit]")
    assert page.is_visible("#b-error")
    page.fill("#b-weight", "34")  # kilograms by mistake
    page.fill("#b-born", "2026-12-01T10:00")
    page.click("[data-group=feeding] [data-value=breast]")
    page.click("#baby-form button[type=submit]")
    assert page.is_visible("#b-error")


# ---------- Feeding guide ----------

def test_guide_needs_ward_code(page):
    load_state(page, ready_state())
    page.click("#guide-edit")
    page.fill("#code-input", "0000")
    page.click("text=OK")
    assert page.is_visible("#code-error")
    assert "#guide" not in page.url


def test_guide_is_shown_not_calculated(page):
    load_state(page, ready_state())
    page.click("#guide-edit")
    page.fill("#code-input", "1234")
    page.click("text=OK")
    page.wait_for_timeout(200)
    page.fill("#g-ml", "25")
    page.click("#guide-form button[type=submit]")
    page.wait_for_timeout(200)
    assert "about 25 ml" in page.inner_text(".guide")


def test_next_weigh_suggested_as_day_3_5_or_7(page):
    born = datetime.datetime.now() - datetime.timedelta(days=1)
    load_state(page, ready_state(baby={"birthWeight": 3420, "born": born.astimezone(datetime.timezone.utc).isoformat(), "feeding": "mixed"}))
    page.click("#guide-edit")
    page.fill("#code-input", "1234")
    page.click("text=OK")
    page.wait_for_timeout(200)
    expected = (born.date() + datetime.timedelta(days=3)).isoformat()
    assert page.input_value("#g-weigh") == expected


def test_topup_volume_is_never_prefilled_from_guide(page):
    guide = {"mode": "topup", "ml": 30, "hours": 3, "milk": "formula", "method": "cup", "updatedAt": iso(1)}
    load_state(page, ready_state(guide=guide), "#add/bottle")
    assert page.input_value("#f-ml") == ""


# ---------- Logging ----------

def test_breastfeed_with_topup_makes_two_entries(page):
    load_state(page, ready_state(), "#add/breast")
    page.fill("#f-minutes", "15")
    page.click("[data-group=topupGiven] [data-value=yes]")
    page.fill("#f-ml", "20")
    page.click("#entry-form button[type=submit]")
    page.wait_for_timeout(300)
    types = sorted(e["type"] for e in saved(page)["entries"])
    assert types == ["bottle", "breast"]


def test_quick_wee_poo_vomit(page):
    load_state(page, ready_state())
    page.click("#btn-wee"); page.click("[data-val=large]"); page.wait_for_timeout(150)
    page.click("#btn-poo"); page.click("[data-val=yellow]"); page.wait_for_timeout(150)
    page.click("#btn-vomit"); page.click("[data-val=small]"); page.wait_for_timeout(150)
    entries = saved(page)["entries"]
    assert {(e["type"], e.get("size") or e.get("colour")) for e in entries} == {
        ("wee", "large"), ("poo", "yellow"), ("vomit", "small")}


def test_logged_by_is_remembered(page):
    load_state(page, ready_state())
    page.click("#btn-wee")
    page.click("[data-group=by] [data-value=partner]")
    page.click("[data-val=small]")
    page.wait_for_timeout(150)
    page.click("#btn-poo")
    assert page.get_attribute("[data-group=by] [data-value=partner]", "aria-pressed") == "true"


def test_undo_removes_new_entry(page):
    load_state(page, ready_state())
    page.click("#btn-wee"); page.click("[data-val=medium]"); page.wait_for_timeout(150)
    page.click("#undo-btn"); page.wait_for_timeout(150)
    assert saved(page)["entries"] == []


def test_entry_can_be_changed_and_deleted(page):
    load_state(page, ready_state(entries=[{"id": "w1", "type": "wee", "size": "small", "time": iso(1)}]))
    page.click("[data-edit=w1]")
    page.click("[data-group=size] [data-value=large]")
    page.click("#entry-form button[type=submit]")
    page.wait_for_timeout(200)
    assert saved(page)["entries"][0]["size"] == "large"
    page.click("[data-edit=w1]")
    page.click("#f-delete")
    page.click("[data-act=yes]")
    page.wait_for_timeout(200)
    assert saved(page)["entries"] == []


# ---------- Review ----------

def test_review_totals_last_24_hours_only(page):
    entries = [
        {"id": "a", "type": "bottle", "milk": "formula", "method": "cup", "ml": 20, "time": iso(2)},
        {"id": "b", "type": "bottle", "milk": "ebm", "method": "ng", "ml": 15, "time": iso(5)},
        {"id": "c", "type": "bottle", "milk": "formula", "method": "cup", "ml": 99, "time": iso(30)},  # outside 24 h
        {"id": "d", "type": "breast", "minutes": 12, "time": iso(3)},
        {"id": "e", "type": "wee", "size": "small", "time": iso(4)},
        {"id": "f", "type": "vomit", "size": "large", "time": iso(6)},
    ]
    load_state(page, ready_state(entries=entries), "#review")
    text = page.inner_text("#view")
    assert "35 ml" in text          # 20 + 15, not the 99 ml from 30 hours ago
    assert "Formula 20" in text
    assert "NG feeds" in text
    assert "1 large" in text


def test_review_flags_less_than_24_hours(page):
    load_state(page, ready_state(entries=[{"id": "w", "type": "wee", "size": "small", "time": iso(3)}]), "#review")
    assert "Logging started" in page.inner_text("#view")


def test_no_calculations_or_alerts(page):
    """The app must never work out ml/kg, requirements, or warn about the baby."""
    load_state(page, ready_state(entries=[{"id": "a", "type": "bottle", "milk": "formula", "method": "cup", "ml": 20, "time": iso(9)}]), "#review")
    text = page.inner_text("#view").lower()
    for banned in ["ml/kg", "per kg", "requirement", "below", "behind", "not enough", "too little"]:
        assert banned not in text
    source = open(os.path.join(ROOT, "js", "app.js")).read()
    assert "birthWeight *" not in source and "/ b.birthWeight" not in source and "/ state.baby.birthWeight" not in source


# ---------- Language ----------

def test_english_and_welsh_have_the_same_text_keys():
    en = json.load(open(os.path.join(ROOT, "lang", "en.json")))
    cy = json.load(open(os.path.join(ROOT, "lang", "cy.json")))
    assert set(en) == set(cy)
    assert len(cy["days"]) == 7 and len(cy["months"]) == 12


def test_every_text_key_used_in_the_code_exists():
    source = open(os.path.join(ROOT, "js", "app.js")).read()
    html = open(os.path.join(ROOT, "index.html")).read()
    used = set(re.findall(r'[^A-Za-z]t\("([A-Za-z0-9]+)"', source)) | set(re.findall(r'data-t="([A-Za-z0-9]+)"', html))
    en = json.load(open(os.path.join(ROOT, "lang", "en.json")))
    assert used - set(en) == set()


def test_welsh_switch(page):
    load_state(page, ready_state())
    page.click("#lang-toggle")
    page.wait_for_timeout(200)
    assert page.get_attribute("html", "lang") == "cy"
    assert "Pi-pi" in page.inner_text("#view")


# ---------- Settings, safety and accessibility ----------

def test_clear_all_data_returns_to_welcome(page):
    load_state(page, ready_state(entries=[{"id": "w", "type": "wee", "size": "small", "time": iso(1)}]), "#settings")
    page.click("#clear-all")
    page.click("[data-act=yes]")
    page.wait_for_timeout(300)
    assert saved(page)["entries"] == []
    assert page.is_visible("#welcome-start")


def test_text_size_setting(page):
    load_state(page, ready_state(), "#settings")
    page.click("[data-group=textSize] [data-value=xl]")
    assert "text-xl" in page.get_attribute("html", "class")
    page.reload(); page.wait_for_timeout(200)
    assert "text-xl" in page.get_attribute("html", "class")


def test_popups_hold_focus_and_close_with_escape(page):
    load_state(page, ready_state())
    page.focus("#btn-wee")
    page.keyboard.press("Enter")
    page.wait_for_timeout(150)
    assert page.evaluate("document.getElementById('modal').contains(document.activeElement)")
    for _ in range(12):
        page.keyboard.press("Tab")
        assert page.evaluate("document.getElementById('modal').contains(document.activeElement)")
    page.keyboard.press("Escape")
    page.wait_for_timeout(100)
    assert page.locator("#modal").is_hidden()
    assert page.evaluate("document.activeElement.id") == "btn-wee"


def test_button_text_contrast(page):
    """White or dark text on every big button must meet WCAG AA (4.5:1) in light and dark mode."""
    def ratio(fg, bg):
        def lum(rgb):
            def ch(c):
                c = c / 255
                return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
            r, g, b = rgb
            return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)
        a, b = sorted([lum(fg), lum(bg)], reverse=True)
        return (a + 0.05) / (b + 0.05)

    for theme in ["light", "dark"]:
        load_state(page, ready_state(theme=theme))
        colours = page.evaluate("""() => [...document.querySelectorAll('.big')].map(b => {
            const s = getComputedStyle(b); return [b.textContent.trim(), s.color, s.backgroundColor]; })""")
        for name, fg, bg in colours:
            f = [int(x) for x in re.findall(r"\d+", fg)[:3]]
            b = [int(x) for x in re.findall(r"\d+", bg)[:3]]
            assert ratio(f, b) >= 4.5, f"{name} button fails contrast in {theme} mode"


def test_private_tab_warning(browser, server):
    ctx = browser.new_context()
    ctx.add_init_script("Storage.prototype.setItem = function () { throw new Error('QuotaExceeded'); };")
    pg = ctx.new_page()
    pg.goto(server)
    pg.wait_for_timeout(300)
    assert pg.locator(".danger-warn").count() == 1
    ctx.close()


def test_works_offline_after_first_visit(browser, server):
    ctx = browser.new_context()
    pg = ctx.new_page()
    pg.goto(server)
    pg.wait_for_timeout(1500)
    pg.reload()
    pg.wait_for_timeout(800)
    ctx.set_offline(True)
    pg.goto(server)
    pg.wait_for_timeout(500)
    assert pg.is_visible("#welcome-start")
    ctx.close()
