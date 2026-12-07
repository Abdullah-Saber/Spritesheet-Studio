from __future__ import annotations

from pathlib import Path
import subprocess
import time
import urllib.request
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
SINGLE_FILE = DIST / "Spritesheet_Studio.html"


def exercise_single_file(page, html: str) -> dict:
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_content(html, wait_until="load")
    page.wait_for_function("Boolean(window.SpritesheetStudio?.getDiagnostics)")
    page.wait_for_timeout(350)

    initial = page.evaluate("window.SpritesheetStudio.getDiagnostics()")
    assert initial["spriteLoaded"], "Built-in sample sprite did not load"

    page.locator("#autoRig").click()
    page.wait_for_function("window.SpritesheetStudio.getDiagnostics().boneCount > 0")
    page.wait_for_timeout(250)
    rig = page.evaluate("window.SpritesheetStudio.getDiagnostics()")
    assert rig["rig"], "Auto-Rig did not produce diagnostics"
    assert rig["boneCount"] > 0, "Auto-Rig produced no bones"

    page.locator("#bl button").first.click()
    page.locator("#captureRestPose").click()
    page.wait_for_timeout(100)

    downloads = []
    for selector, kind in (("#dp", "png"), ("#dj", "json"), ("#da", "atlas")):
        with page.expect_download(timeout=30000) as download_event:
            page.locator(selector).click()
        download = download_event.value
        output = ROOT / "dist" / f"smoke-{kind}-{download.suggested_filename}"
        download.save_as(output)
        assert output.stat().st_size > 0, f"{kind} export is empty"
        downloads.append({"type": kind, "bytes": output.stat().st_size})

    assert not errors, f"Browser page errors: {errors}"
    return {
        "bone_count": rig["boneCount"],
        "coverage_percent": rig["rig"]["coveragePercent"],
        "downloads": downloads,
        "page_errors": errors,
    }


def check_modular_http_app() -> dict:
    server = subprocess.Popen(
        ["node", "scripts/dev.mjs"], cwd=ROOT,
        stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT
    )
    try:
        base = "http://127.0.0.1:4173"
        for _ in range(60):
            try:
                with urllib.request.urlopen(base + "/", timeout=0.5) as response:
                    index_html = response.read().decode("utf-8")
                break
            except Exception:
                time.sleep(0.1)
        else:
            raise RuntimeError("Development server did not start")

        resources = [
            "/main.js", "/engine/runtime.js",
            "/engine/core/index.js", "/engine/core/colors.js", "/engine/core/transforms.js", "/engine/core/bones.js",
            "/styles/tokens.css", "/styles/base.css", "/styles/components.css"
        ]
        sizes = {}
        for resource in resources:
            with urllib.request.urlopen(base + resource, timeout=3) as response:
                payload = response.read()
                assert response.status == 200, f"Failed to load {resource}"
                assert payload, f"Empty module/resource: {resource}"
                sizes[resource] = len(payload)

        assert 'type="module" src="./main.js"' in index_html
        assert "./engine/runtime.js" in (ROOT / "dist/main.js").read_text(encoding="utf-8")
        return {"http_resources": sizes, "index_module_entry": True}
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()


def main() -> None:
    subprocess.run(["node", "scripts/build.mjs", "--single"], cwd=ROOT, check=True)
    single_html = SINGLE_FILE.read_text(encoding="utf-8")

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path="/usr/bin/chromium",
            headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage"]
        )
        context = browser.new_context(accept_downloads=True, viewport={"width": 1440, "height": 1000})
        page = context.new_page()
        single_file_results = exercise_single_file(page, single_html)
        browser.close()

    modular_results = check_modular_http_app()
    print({"single_file_browser": single_file_results, "modular_http": modular_results})


if __name__ == "__main__":
    main()
