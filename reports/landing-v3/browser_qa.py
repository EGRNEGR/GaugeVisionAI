"""Local browser acceptance. Run from the repository root with Python Playwright."""
from __future__ import annotations

import argparse
import csv
import functools
import http.server
import io
import json
from pathlib import Path
import re
import statistics
import threading
import time

from playwright.sync_api import expect, sync_playwright
from serve import PreviewHandler


class QuietHandler(PreviewHandler):
    def log_message(self, *_):
        pass


ROOT = Path(__file__).resolve().parents[2]
REPORT = ROOT / "reports" / "landing-v3"
SCREENS = REPORT / "screens"
WIDTHS = [(360, 800), (390, 844), (768, 1024), (1440, 900), (1920, 1080)]
SECTIONS = {
    "shift": "#compare", "demo": "#demo", "release": "#evolution",
    "safety": "#reliability", "cost": "#economy", "notebook": "#notebook", "pilot": "#pilot",
    "shield": "#shield", "archive": "#archive",
}


def timed_route(browser, url, mobile, *, variant):
    context = browser.new_context(
        viewport={"width": 390 if mobile else 1440, "height": 844 if mobile else 900},
        device_scale_factor=1, has_touch=mobile, is_mobile=mobile, accept_downloads=True,
    )
    page = context.new_page()
    page.set_default_timeout(6500)
    faults = monitor(page)
    action = "tap" if mobile else "click"

    def activate(selector):
        getattr(page.locator(selector), action)()

    try:
        # Time includes reading pauses and a user-paced interaction demonstration.
        began = time.monotonic()
        page.goto(url, wait_until="load")
        expect(page.get_by_role("heading", level=1)).to_contain_text("журнал сам")
        expect(page.locator("[data-open-demo]")).to_be_in_viewport()
        if variant == "full":
            page.wait_for_timeout(6200)
        activate("[data-open-demo]")
        assert page.evaluate("location.hash") == "#demo"
        select = page.locator("#demo-device")
        if variant == "full":
            page.wait_for_timeout(4200)
        select.select_option("return")
        expect(page.locator(".trend-head h3")).to_have_text("Тренд МН-02")
        select.select_option("pressure")
        if variant == "full":
            page.wait_for_timeout(4300)
        activate(".play-actions [data-play]")
        expect(page.locator(".sample-value strong")).to_have_text("5,74")
        expect(page.locator(".sample-time > span")).to_have_text("20:00")
        expect(page.locator(".hero-entry [data-bind=value]")).to_have_text("5,74")
        expect(page.locator("#cover-ledger .cover-manual td").nth(2)).to_have_text("4,40 МПа")
        expect(page.locator("#cover-ledger tbody tr:last-child")).to_contain_text("5,74 МПа")
        expect(page.locator(".camera-sheet [data-bind=code]")).to_have_text("МН-01")
        expect(page.locator("#dial-title")).to_contain_text("5,74 МПа в 20:00")
        expect(page.locator("[data-bind=event]")).to_have_text("16:00 · превышена уставка")
        expect(page.locator("#trend-chart .chart-event")).to_have_attribute("data-step", "8")
        expect(page.locator(".chart-legend strong")).to_have_text("5,60 МПа")
        if variant == "full":
            page.wait_for_timeout(4400)
        activate("#readings summary")
        with page.expect_download() as downloaded:
            activate("#csv-download")
        blob = Path(downloaded.value.path()).read_bytes()
        assert blob.startswith(b"\xef\xbb\xbf") and b"\r\n" in blob
        records = list(csv.reader(io.StringIO(blob.decode("utf-8-sig")), delimiter=";"))
        assert records[0] == ["Время (ISO 8601)", "Прибор", "Показание", "Единица", "Уставка"]
        assert len(records) == 14 and all(row[1] == "МН-01" for row in records[1:])
        assert records[1] == ["2026-11-24T08:00:00+03:00", "МН-01", "4,40", "МПа", "В норме"]
        assert records[9] == ["2026-11-24T16:00:00+03:00", "МН-01", "5,62", "МПа", "Выше уставки"]
        assert records[-1] == ["2026-11-24T20:00:00+03:00", "МН-01", "5,74", "МПа", "Выше уставки"]
        compare_table_to_csv(page, records[1:])
        route_seconds = time.monotonic() - began
        activate("#readings summary")
        activate(".inline-next")
        expect(page.locator("#pilot-title")).to_be_in_viewport()
        if variant == "full":
            page.wait_for_timeout(3000)
            activate(".mast-nav a[href='#evolution']")
            expect(page.locator("#release-title")).to_be_in_viewport()
            page.wait_for_timeout(10000)
            activate(".mast-nav a[href='#reliability']")
            expect(page.locator("#reliability-title")).to_be_in_viewport()
            page.wait_for_timeout(10000)
            activate(".header-pilot")
            expect(page.locator("#pilot-title")).to_be_in_viewport()
            page.wait_for_timeout(7000)
        assert not faults, faults
        return {"route_seconds": round(route_seconds, 2), "decision_seconds": round(time.monotonic() - began, 2),
                "csv_rows": len(records) - 1, "csv_name": downloaded.value.suggested_filename}
    finally:
        context.close()


def compare_table_to_csv(page, records):
    dom = page.locator("#reading-rows tr").evaluate_all(
        "(rows) => rows.map(row => [...row.cells].map(cell => cell.textContent))"
    )
    expected = []
    for row in records:
        clock = row[0].split("T", 1)[1].split("+", 1)[0]
        time_label = clock.replace(".", ",") if "." in clock else clock[:5]
        expected.append([time_label, row[1], f"{row[2]} {row[3]}", row[4]])
    assert dom == expected, (dom, expected)
    assert page.locator("#chart-lines circle[data-step]").count() == len(records)


def monitor(page, *, localhost=True):
    faults = []
    page.on("pageerror", lambda exc: faults.append(str(exc)))
    page.on("console", lambda message: faults.append(message.text) if message.type == "error" else None)
    if localhost:
        page.on("response", lambda response: faults.append(f"{response.status} {response.url}") if response.status >= 400 else None)
        page.on("requestfailed", lambda request: faults.append(f"{request.failure} {request.url}") if request.failure != "net::ERR_ABORTED" else None)
    return faults


def visual_accessibility(page):
    pairs = page.evaluate("""() => {
        const color = (selector, style) => getComputedStyle(document.querySelector(selector))[style];
        return [
          [color('a.primary','color'), color('a.primary','backgroundColor')],
          [color('.hero-explain','color'), color('.gv30','backgroundColor')],
          [color('.sample-status','color'), color('.console-body','backgroundColor')],
          [color('.chart-text','fill'), color('.console-body','backgroundColor')]
        ];
    }""")

    def light(color):
        rgb = [int(value) / 255 for value in re.findall(r"\d+", color)[:3]]
        channels = [value / 12.92 if value <= .04045 else ((value + .055) / 1.055) ** 2.4 for value in rgb]
        return sum(weight * channel for weight, channel in zip((.2126, .7152, .0722), channels, strict=True))

    ratios = []
    for front, back in pairs:
        low, high = sorted([light(front), light(back)])
        ratios.append(round((high + .05) / (low + .05), 2))
    assert min(ratios) >= 4.5, (pairs, ratios)
    return dict(zip(("primary_cta", "hero_text", "data_status", "chart_axis"), ratios, strict=True))


def interactive(browser, url):
    context = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    page = context.new_page()
    page.set_default_timeout(8000)
    faults = monitor(page)
    page.goto(url, wait_until="load")
    contrast = visual_accessibility(page)
    if "tilda/emulation" in url:
        assert page.locator("#outside-vibe").evaluate("(el) => getComputedStyle(el).color") == "rgb(235, 23, 0)"
        assert page.locator("[data-record-type='1370']").count() == 7
        assert page.locator("video[src],iframe").count() == 0
    page.locator(".camera-trigger").click()
    start_rotation = page.locator("#dial-needle").evaluate("(el) => el.style.transform")
    page.wait_for_timeout(1050)
    assert page.locator("#dial-needle").evaluate("(el) => el.style.transform") != start_rotation
    page.locator(".camera-trigger").dblclick()
    period = page.locator("#demo-period")
    device = page.locator("#demo-device")
    device.select_option("temperature")
    period.select_option("recent")
    time_bound = page.locator(".sample-time > span").inner_text()
    page.wait_for_timeout(650)
    expect(page.locator(".sample-time > span")).to_have_text(time_bound)
    page.locator("[data-finish]").click()
    expect(page.locator(".sample-value strong")).to_have_text("66,0")
    expect(page.locator("[data-bind=event]")).to_have_text("18:00 · превышена уставка")
    page.locator("#readings summary").click()
    with page.expect_download() as downloaded:
        page.locator("#csv-download").click()
    rows = list(csv.reader(io.StringIO(Path(downloaded.value.path()).read_text(encoding="utf-8-sig")), delimiter=";"))[1:]
    assert [row[:4] for row in rows] == [
        ["2026-11-24T18:00:00+03:00", "ТМ-01", "65,2", "°C"],
        ["2026-11-24T19:00:00+03:00", "ТМ-01", "66,8", "°C"],
        ["2026-11-24T20:00:00+03:00", "ТМ-01", "66,0", "°C"],
    ]
    compare_table_to_csv(page, rows)
    period.select_option("empty")
    expect(page.locator("#chart-empty")).to_be_visible()
    expect(page.locator("#csv-download")).to_be_disabled()
    expect(page.locator("#reading-rows tr")).to_have_text("За этот период отсчётов нет.")
    period.select_option("shift")
    device.select_option("pressure")
    page.locator("[data-open-failure]").click()
    expect(page.locator("#failure-controls")).to_have_attribute("open", "")
    expect(page.locator("#failure-controls summary")).to_be_focused()
    select = page.locator("#demo-scenario")
    select.select_option("camera")
    expect(page.locator(".sample-status")).to_have_text("Отсчёт устарел")
    expect(page.locator(".sample-time > span")).to_have_text("13:00")
    expect(page.locator("[data-bind=camera]")).to_have_text("Кадры не поступают")
    expect(page.locator("[data-bind=delivery]")).to_have_text("Связь есть")
    page.locator("[data-recover]").click()
    expect(page.locator(".sample-status")).to_have_text("Свежее показание")
    expect(page.locator(".sample-time > span")).to_have_text("17:00")
    line = page.locator("#chart-lines .chart-path").get_attribute("d")
    assert line.count("M") == 2 and page.locator("[data-step='8']").count() == 0
    expect(page.locator("[data-bind=event]")).to_have_text("Выше уставки · момент перехода неизвестен")
    select.select_option("missing")
    expect(page.locator(".sample-status")).to_have_text("Нет данных")
    expect(page.locator(".sample-time > span")).to_have_text("—")
    expect(page.locator("#csv-download")).to_be_disabled()
    page.locator("[data-recover]").click()
    expect(page.locator(".sample-time > span")).to_have_text("17:00")
    expect(page.locator("#chart-lines circle[data-step]")).to_have_count(1)
    select.select_option("delivery")
    expect(page.locator(".sample-status")).to_have_text("Свежее показание")
    expect(page.locator(".queue-strip")).to_have_attribute("data-flow", "queued")
    expect(page.locator("[data-queued]")).to_have_text("3 в очереди")
    expect(page.locator("[data-bind=delivery]")).to_have_text("В очереди: 3")
    expect(page.locator(".sample-time > span")).to_have_text("16:00")
    page.locator("[data-recover]").click()
    expect(page.locator("[data-bind=delivery]")).to_have_text("Дослано: 3")
    expect(page.locator(".queue-strip")).to_have_attribute("data-flow", "forwarded")
    assert page.locator("#chart-lines .chart-path").get_attribute("d").count("M") == 1
    page.locator("#engineering summary").click()
    ignition = page.get_by_alt_text(re.compile("Ignition Perspective"))
    ignition.scroll_into_view_if_needed()
    page.wait_for_function("(img) => img.complete && img.naturalWidth > 0", arg=ignition.element_handle())
    page.locator("[data-close-engineering]").click()
    expect(page.locator("#engineering")).not_to_have_attribute("open", "")
    expect(page.locator("#engineering summary")).to_be_focused()

    page.locator("#calculator summary").first.click()
    points = page.locator("input[name=points]")
    optical = page.locator("#cost-optical")
    digital = page.locator("#cost-digital")
    expect(optical).to_have_text(re.compile("416.000 ₽"))
    expect(digital).to_have_text(re.compile("1.288.800 ₽"))
    points.fill("1")
    expect(optical).to_have_text(re.compile("302.000 ₽"))
    expect(digital).to_have_text(re.compile("128.880 ₽"))
    points.fill("5")
    expect(optical).to_have_text(re.compile("359.000 ₽"))
    expect(digital).to_have_text(re.compile("644.400 ₽"))
    for value in ("0", "-1", "2.5", ""):
        points.fill(value)
        expect(points).to_have_attribute("aria-invalid", "true")
        expect(page.locator("#cost-error")).to_contain_text("Укажите целое число")
        expect(page.locator("#cost-results")).to_be_hidden()
    points.fill("5")
    page.locator(".cost-details summary").click()
    surcharge = page.locator("input[name=install]")
    surcharge.fill("0")
    expect(optical).to_have_text(re.compile("343.000 ₽"))
    surcharge.fill("-1")
    expect(page.locator("#cost-error")).to_contain_text("Монтаж камеры")
    surcharge.fill("8000")
    expect(optical).to_have_text(re.compile("359.000 ₽"))
    page.get_by_role("navigation", name="Листы инженерного журнала").get_by_text("План замен").click()
    expect(page.locator("#notebook-budget")).to_have_attribute("open", "")
    funding = page.locator("#notebook-funding")
    result = page.locator("#notebook-budget-result")
    expect(result).to_have_text("Работы на 250 тыс. ₽. Остаток 0 тыс. ₽.")
    funding.focus()
    funding.press("Home")
    expect(result).to_have_text("Для обязательной замены не хватает 50 тыс. ₽.")
    funding.press("End")
    expect(result).to_have_text("Работы на 400 тыс. ₽. Остаток 50 тыс. ₽.")
    expect(page.locator('#notebook-budget [data-chosen=true]')).to_have_count(4)
    with page.expect_download() as plan:
        page.locator("#plan-download").click()
    plan_text = Path(plan.value.path()).read_text(encoding="utf-8")
    assert "Всего по плану: 400 тыс. ₽" in plan_text and "Резервная линия" in plan_text
    page.get_by_role("navigation", name="Листы инженерного журнала").get_by_text("Протоколы стенда").click()
    expect(page.locator("#notebook-protocol")).to_have_attribute("open", "")
    expect(page.locator("#notebook-protocol")).to_contain_text("19 из 19")
    page.locator("#pilot").scroll_into_view_if_needed()
    with page.expect_download() as card:
        page.locator("[data-pilot-brief]").click()
    assert "пилот" in Path(card.value.path()).read_text(encoding="utf-8").lower()
    assert not faults, faults

    page.goto(url, wait_until="load")
    context.set_offline(True)
    page.locator("[data-finish]").click()
    with page.expect_download() as offline_download:
        page.locator("#csv-download").click()
    assert Path(offline_download.value.path()).stat().st_size > 100
    context.close()

    reduced = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    page = reduced.new_page()
    page.goto(url, wait_until="load")
    page.keyboard.press("Tab")
    expect(page.locator(".skip")).to_be_focused()
    page.keyboard.press("Enter")
    expect(page.locator("#gv-main")).to_be_focused()
    page.keyboard.press("Tab")
    expect(page.locator("[data-open-demo]")).to_be_focused()
    assert page.locator("[data-open-demo]").evaluate("(el) => getComputedStyle(el).outlineWidth") == "3px"
    page.keyboard.press("Enter")
    expect(page.locator("#demo")).to_be_focused()
    page.keyboard.press("Tab")
    expect(page.locator("#demo-device")).to_be_focused()
    page.keyboard.press("ArrowDown")
    expect(page.locator("#demo-device")).to_have_value("return")
    page.keyboard.press("Tab")
    expect(page.locator("#demo-period")).to_be_focused()
    page.keyboard.press("Tab")
    expect(page.locator(".play-actions [data-play]")).to_be_focused()
    page.keyboard.press("Enter")
    expect(page.locator(".sample-value strong")).to_have_text("3,12", timeout=350)
    assert page.locator("#dial-needle").evaluate("(el) => getComputedStyle(el).transitionDuration") == "0s"
    reduced.close()
    return {"replay": "PASS", "temperature_recent_csv": "PASS", "empty_csv": "PASS", "failure_modes": "PASS",
            "live_cover_and_engineering_notebook": "PASS",
            "engineering": "PASS", "calculator": "PASS", "pilot_card": "PASS", "offline": "PASS",
            "keyboard_reduced_motion": "PASS", "console_and_http": "PASS", "contrast_ratios": contrast}


def showcase(browser, url, *, capture=False):
    results = {}
    for width, height in ((1440, 900), (390, 844)):
        mobile = width == 390
        page = browser.new_page(viewport={"width": width, "height": height}, has_touch=mobile, is_mobile=mobile)
        page.set_default_timeout(12000)
        faults = monitor(page)
        page.goto(url, wait_until="load")
        expect(page.locator("#gv30")).to_have_attribute("data-scenes-ready", "true")
        rail = page.get_by_role("navigation", name="Этапы сайта")
        assert rail.locator("a").count() == 11
        expect(rail.locator("a[aria-current]")).to_have_attribute("href", "#hero")
        if mobile:
            rail.get_by_role("button", name="Разделы").click()
        rail.locator("a[href='#compare']").click()
        assert page.evaluate("location.hash") == "#compare"
        expect(rail.locator("a[aria-current]")).to_have_attribute("href", "#compare")

        film = page.locator(".shift-film")
        run = film.locator(".film-run")
        frame = film.locator(".shift-film-frame")
        run.evaluate("(el) => el.scrollIntoView({block: 'start'})")
        expect(film).to_have_class(re.compile("is-scrubbing"))
        video = film.locator("video")
        page.wait_for_function("(v) => v.readyState >= 2 && v.currentTime < .1", arg=video.element_handle(), timeout=20000)
        expect(film).to_have_class(re.compile("is-decoded"))
        duration = video.evaluate("(v) => v.duration")
        assert 9 <= duration <= 11
        assert (".scrub-m.mp4" if mobile else ".scrub.mp4") in video.get_attribute("src")
        assert video.evaluate("(v) => v.paused && !v.controls")
        if capture:
            page.screenshot(path=SCREENS / f"full-film-{width}.png", animations="disabled")
        before_scroll = page.evaluate("scrollY")
        if mobile:
            touch = page.context.new_cdp_session(page)
            touch.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": 180, "y": 630}]})
            for y in range(600, 389, -30):
                touch.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": 180, "y": y}]})
                page.wait_for_timeout(40)
            page.wait_for_timeout(120)
            touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        else:
            page.mouse.move(10, 300)
            page.mouse.wheel(0, 220)
        page.wait_for_function("(before) => scrollY > before + 50", arg=before_scroll, timeout=5000)
        page.wait_for_function("(v) => v.currentTime > 1", arg=video.element_handle())
        assert abs(frame.bounding_box()["y"]) < 2, (width, frame.bounding_box(), run.bounding_box())
        if capture:
            page.screenshot(path=SCREENS / f"full-film-scroll-{width}.png", animations="disabled")
        run.evaluate("(el) => scrollBy(0, el.getBoundingClientRect().bottom - el.firstElementChild.clientHeight)")
        page.wait_for_function("(v) => v.currentTime >= v.duration - .15", arg=video.element_handle())
        expect(film.locator(".film-overlay")).to_contain_text("Стало")
        expect(rail.locator("a[aria-current]")).to_have_attribute("href", "#compare")
        if capture:
            page.screenshot(path=SCREENS / f"full-film-camera-{width}.png", animations="disabled")
        run.evaluate("(el) => el.scrollIntoView({block: 'start'})")
        page.wait_for_function("(v) => v.currentTime < .1", arg=video.element_handle())
        expect(film.locator(".film-overlay")).to_contain_text("Было")

        page.emulate_media(reduced_motion="reduce")
        expect(film).not_to_have_class(re.compile("is-scrubbing"))
        expect(video).to_be_hidden()
        film.locator("[data-film-still='1']").click()
        expect(film.locator(".shift-poster-after")).to_be_visible()
        expect(film.locator("[data-film-caption]")).to_contain_text("Камера")
        if capture:
            frame.screenshot(path=SCREENS / f"full-film-reduced-{width}.png", animations="disabled")
        if mobile:
            rail.get_by_role("button", name="Разделы").click()
        rail.locator("a[href='#pilot']").click()
        assert page.evaluate("location.hash") == "#pilot"
        expect(rail.locator("a[aria-current]")).to_have_attribute("href", "#pilot")

        shield = page.locator("#shield")
        shield.evaluate("(el) => el.scrollIntoView({block: 'start'})")
        expect(rail.locator("a[aria-current]")).to_have_attribute("href", "#shield")
        assert page.evaluate("location.hash") == "#pilot"
        point = shield.locator("#shield-point")
        if mobile:
            point.select_option("6")
        else:
            shield.get_by_role("button", name="Показание PI-107", exact=True).click()
        expect(shield.locator("#shield-reading")).to_contain_text("200,53 °C")
        shield.locator("#shield-count").select_option("16")
        expect(shield.locator("[data-shield='valid']")).to_have_text("47,9%")
        expect(shield.locator(".shield-limit")).to_be_visible()
        expect(point).to_be_hidden()
        shield.locator("#shield-count").select_option("4")
        expect(shield.locator("[data-shield='median']")).to_have_text("1,34%")
        shield.locator("#shield-count").select_option("8")
        expect(point).to_be_visible()
        if capture:
            page.wait_for_function("(i) => i.complete && i.naturalWidth > 0", arg=shield.locator("img").element_handle())
            shield.screenshot(path=SCREENS / f"full-shield-{width}.png", animations="disabled")
        page.locator("[data-reveal-forecast]").click()
        expect(page.locator("#forecast-model")).to_be_visible()
        if capture:
            page.locator("#notebook-forecast").screenshot(path=SCREENS / f"full-forecast-{width}.png", animations="disabled")
        archive = page.locator("#archive")
        archive.locator("[data-edition='1']").click()
        leaf = archive.locator("[data-edition-leaf='1']")
        expect(leaf).to_be_visible()
        page.wait_for_function("(i) => i.complete && i.naturalWidth > 0", arg=leaf.locator("img").element_handle())
        archive.locator("#dispatch-evidence summary").click()
        for image in archive.locator("#dispatch-evidence img").all():
            page.wait_for_function("(i) => i.complete && i.naturalWidth > 0", arg=image.element_handle())
        if capture:
            archive.screenshot(path=SCREENS / f"full-archive-{width}.png", animations="disabled")
        assert page.evaluate("document.documentElement.scrollWidth - innerWidth") == 0
        assert not faults, faults
        results[str(width)] = {"film_seconds": round(duration, 2), "shield_and_archive": "PASS", "animated_forecast": "PASS",
                               "scroll_scrub": "PASS"}
        page.close()
    fallback = browser.new_page(viewport={"width": 1440, "height": 900})
    fallback.route("**/*.mp4", lambda route: route.abort())
    fallback.goto(url)
    run = fallback.locator(".film-run")
    run.evaluate("(el) => el.scrollIntoView({block: 'start'})")
    fallback.wait_for_function("(v) => Boolean(v.error)", arg=run.locator("video").element_handle())
    expect(run.locator("video")).to_be_hidden()
    run.evaluate("(el) => scrollBy(0, el.getBoundingClientRect().bottom - el.firstElementChild.clientHeight)")
    expect(run.locator(".shift-poster-after")).to_have_css("opacity", "1")
    fallback.wait_for_function("(i) => i.complete && i.naturalWidth > 0", arg=run.locator(".shift-poster-after").element_handle())
    fallback.close()
    results["film_poster_fallback"] = "PASS"
    return results


def manual_dial(browser, url, *, capture=False):
    results = {}
    for width, height in ((1440, 900), (390, 844)):
        mobile = width == 390
        page = browser.new_page(viewport={"width": width, "height": height}, has_touch=mobile, is_mobile=mobile, accept_downloads=True)
        faults = monitor(page)
        page.goto(url, wait_until="load")
        dial = page.locator(".dial")
        dial.scroll_into_view_if_needed()
        positions = dial.evaluate("""svg => [[166,70],[230,88]].map(([x,y]) => {
            const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return {x:p.x,y:p.y};
        })""")
        start, end = positions
        if mobile:
            session = page.context.new_cdp_session(page)
            session.send("Input.dispatchTouchEvent", {"type":"touchStart", "touchPoints":[start]})
            session.send("Input.dispatchTouchEvent", {"type":"touchMove", "touchPoints":[end]})
        else:
            page.mouse.move(start["x"], start["y"])
            page.mouse.down()
            page.mouse.move(end["x"], end["y"], steps=4)
        reading = page.locator(".hero-entry [data-bind=value]")
        end_value = re.compile(r"6,(6[5-9]|7[0-5])")
        expect(reading).to_have_text(end_value)
        if mobile:
            session.send("Input.dispatchTouchEvent", {"type":"touchEnd", "touchPoints":[]})
        else:
            page.mouse.up()
        expect(page.locator("#cover-ledger tbody tr:last-child")).to_contain_text(end_value)
        expect(page.locator("#demo-period")).to_have_value("manual")

        slider = page.locator("#dial-input")
        slider.press("End")
        expect(reading).to_have_text("10,00")
        expect(page.locator(".sample-status")).to_have_text("Проба не записана")
        expect(page.locator("#cover-ledger tbody tr:last-child")).not_to_contain_text("10,00")
        page.locator("#dial-record").click()
        expect(page.locator("#cover-ledger tbody tr:last-child")).to_contain_text("10,00 МПа")
        expect(page.locator(".sample-status")).to_have_text("Проба записана")
        if capture:
            page.locator(".hero-grid").screenshot(path=SCREENS / f"full-manual-{width}.png", animations="disabled")
        with page.expect_download() as downloaded:
            page.locator("#csv-download").click()
        assert downloaded.value.suggested_filename.endswith("-manual.csv")
        records = list(csv.reader(io.StringIO(Path(downloaded.value.path()).read_text(encoding="utf-8-sig")), delimiter=";"))[1:]
        assert records[-1][1:4] == ["МН-01", "10,00", "МПа"], records
        compare_table_to_csv(page, records)
        page.locator("[data-finish]").click()
        expect(page.locator("#demo-period")).to_have_value("shift")
        page.locator("#demo-period").select_option("manual")
        expect(reading).to_have_text("10,00")
        assert not faults, faults
        results[str(width)] = {"drag": "PASS", "records_exported": len(records), "keyboard": "PASS"}
        page.close()
    return results


def file_bundle(browser):
    page = browser.new_page(viewport={"width": 320, "height": 800}, accept_downloads=True)
    faults = monitor(page)
    page.goto((REPORT / "dist" / "web" / "offline.html").as_uri(), wait_until="load")
    page.evaluate("document.fonts.ready")
    assert page.evaluate("Array.from(document.fonts).some(f => f.family.includes('Sofia Sans Extra Condensed') && f.status === 'loaded')")
    assert page.evaluate("document.documentElement.scrollWidth - innerWidth") == 0
    page.locator("[data-open-demo]").click()
    page.locator("[data-finish]").click()
    with page.expect_download() as downloaded:
        page.locator("#csv-download").click()
    assert Path(downloaded.value.path()).stat().st_size > 100 and not faults, faults
    with page.expect_download() as card:
        page.locator("[data-pilot-brief]").click()
    assert "пилот" in Path(card.value.path()).read_text(encoding="utf-8").lower()
    film = page.locator(".shift-film")
    film.locator(".film-run").evaluate("(el) => el.scrollIntoView({block: 'start'})")
    page.mouse.wheel(0, 100)
    video = film.locator("video")
    page.wait_for_function("(v) => v.currentTime > .1 && v.readyState >= 2", arg=video.element_handle(), timeout=15000)
    assert video.get_attribute("src").endswith("shift.scrub-m.mp4")
    assert not faults, faults
    page.close()
    return "PASS"


def screenshots(browser, url, prefix):
    results = {}
    for w, h in WIDTHS:
        page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1, reduced_motion="reduce")
        page.goto(url, wait_until="load")
        page.evaluate("document.fonts.ready")
        expect(page.locator("#gv30")).to_have_attribute("data-ready", "true")
        overflow = page.evaluate("document.documentElement.scrollWidth - innerWidth")
        assert overflow == 0, (w, overflow)
        # A full-page screenshot does not trigger lazy loading on every browser.
        proof = page.locator("#evolution img")
        proof.scroll_into_view_if_needed()
        page.wait_for_function("(img) => img.complete && img.naturalWidth > 0", arg=proof.element_handle())
        page.evaluate("scrollTo(0, 0)")
        page.screenshot(path=SCREENS / f"{prefix}-hero-{w}.png", animations="disabled")
        page.screenshot(path=SCREENS / f"{prefix}-full-{w}.png", full_page=True, animations="disabled")
        if w in (390, 1440):
            if prefix == "paper":
                page.locator(".console").screenshot(path=SCREENS / f"{prefix}-console-{w}.png", animations="disabled")
                page.locator("#reliability").screenshot(path=SCREENS / f"{prefix}-reliability-{w}.png", animations="disabled")
            page.locator("[data-finish]").click()
            page.locator("#engineering summary").click()
            page.locator("#calculator summary").first.click()
            for area, selector in SECTIONS.items():
                page.locator(selector).screenshot(path=SCREENS / f"{prefix}-{area}-{w}.png", animations="disabled")
            page.locator(".mast-nav a[href='#notebook']").click()
            expect(page.locator("#notebook-title")).to_be_in_viewport()
            page.get_by_role("navigation", name="Листы инженерного журнала").get_by_text("План замен").click()
            page.locator("#notebook-budget").screenshot(path=SCREENS / f"{prefix}-budget-{w}.png", animations="disabled")
            page.locator("#failure-controls summary").click()
            page.locator("#demo-scenario").select_option("camera")
            page.locator(".console").screenshot(path=SCREENS / f"{prefix}-stale-{w}.png", animations="disabled")
        page.close()
        results[str(w)] = {"height": h, "horizontal_overflow": overflow}
    return results


def profile(browser, base):
    js = """() => {
      const t = performance.getEntriesByType('navigation')[0];
      const resources = performance.getEntriesByType('resource').filter(r => r.startTime <= t.loadEventEnd);
      return {dcl_ms: Math.round(t.domContentLoadedEventEnd), load_ms: Math.round(t.loadEventEnd),
              encoded_bytes: t.encodedBodySize + resources.reduce((a,r) => a+r.encodedBodySize,0), requests: resources.length + 1,
              fcp_ms: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0)};
    }"""
    data = {}
    entries = [
        ("executive-31.html", "/site/v6/executive-31.html"),
        ("index.html", "/reports/landing-v3/dist/web/index.html"),
    ]
    for width, height in ((390, 844), (1440, 900)):
        by_page = {path: [] for path, _ in entries}
        for trial in range(5):
            for path, served in entries[::1 if trial % 2 == 0 else -1]:
                context = browser.new_context(viewport={"width": width, "height": height}, reduced_motion="reduce", device_scale_factor=1)
                page = context.new_page()
                cdp = context.new_cdp_session(page)
                cdp.send("Network.enable")
                cdp.send("Network.setCacheDisabled", {"cacheDisabled": True})
                cdp.send("Network.emulateNetworkConditions", {
                    "offline": False, "latency": 40, "downloadThroughput": 1.6 * 1024 * 1024 / 8,
                    "uploadThroughput": .75 * 1024 * 1024 / 8, "connectionType": "cellular4g",
                })
                cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
                page.goto(base + served, wait_until="load")
                page.wait_for_function("performance.getEntriesByName('first-contentful-paint').length > 0")
                by_page[path].append(page.evaluate(js))
                context.close()
        for path, samples in by_page.items():
            data[f"{path}-{width}"] = {"median": {k: statistics.median(x[k] for x in samples) for k in samples[0]}, "samples": samples}
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--phase", choices=("vertical", "pass1", "product", "final", "editorial", "polish", "showcase", "tilda", "cdn"), default="final")
    parser.add_argument("--capture-only", action="store_true", help="Update the screenshots for this phase")
    args = parser.parse_args()
    SCREENS.mkdir(exist_ok=True)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"
    routes = {
        "tilda": "/reports/landing-v3/dist/tilda/emulation.html",
        "cdn": "/reports/landing-v3/dist/tilda/emulation-cdn.html",
        "final": "/reports/landing-v3/dist/web/index.html",
        "editorial": "/reports/landing-v3/dist/web/index.html",
        "polish": "/reports/landing-v3/dist/web/index.html",
        "showcase": "/reports/landing-v3/dist/web/index.html",
    }
    url = base + routes.get(args.phase, "/site/v6/index.html")
    data = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(timeout=15000)
        data["browser"] = browser.version
        prefixes = {"final": "after", "editorial": "journal", "polish": "paper", "showcase": "full", "pass1": "pass1"}
        if args.phase in prefixes:
            data["viewports"] = screenshots(browser, url, prefixes[args.phase])
        if args.capture_only:
            server.shutdown()
            return
        for mobile in (False, True):
            data["touch" if mobile else "desktop"] = timed_route(
                browser, url, mobile, variant="full" if not mobile and args.phase == "final" else args.phase
            )
        if args.phase in {"product", "final", "editorial", "polish", "showcase", "tilda", "cdn"}:
            data["checks"] = interactive(browser, url)
        if args.phase in {"showcase", "tilda", "cdn"}:
            data["manual_dial"] = manual_dial(browser, url, capture=args.phase == "showcase")
            data["showcase"] = showcase(browser, url, capture=args.phase == "showcase")
        if args.phase in {"final", "editorial", "showcase"}:
            data["profile"] = profile(browser, base)
        if args.phase in {"final", "editorial", "polish", "showcase"}:
            data["offline_file_bundle"] = file_bundle(browser)
    server.shutdown()
    (REPORT / f"qa-{args.phase}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in data.items() if key != "profile"}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
