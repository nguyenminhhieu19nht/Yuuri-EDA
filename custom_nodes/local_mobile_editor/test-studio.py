"""Browser regression test on a running editor. Requires Playwright and Edge.

The test uses a fresh context, bundled fixture and no generation requests.
Pass --screenshots to refresh the two public, empty-workspace screenshots.
"""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
FIXTURE = ROOT / 'test-fixtures/ui-fixture.png'
DOCS = ROOT.parents[1] / 'docs/images'


def check(browser, width, height):
    errors = []
    phone = width < 700
    page = browser.new_page(viewport={'width': width, 'height': height}, is_mobile=phone, has_touch=phone)
    page.on('pageerror', lambda error: errors.append(error.stack))
    page.add_init_script('localStorage.setItem("qwen-editor-settings-v1", JSON.stringify({tips:false, forecast:false}))')
    page.goto('http://127.0.0.1:8188/' + ('mobile' if phone else 'editor'), wait_until='networkidle')
    page.set_default_timeout(4500)
    assert not errors, errors
    assert page.evaluate('document.documentElement.lang') == 'vi'
    if '--screenshots' in sys.argv and width in (390, 1440):
        DOCS.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=DOCS / ('editor-mobile.png' if phone else 'editor-desktop.png'))
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
    page.locator('#start-text').click()
    page.locator('#t2i-inline-prompt').fill('A quiet lake')
    page.locator('#edit-mode').click()
    page.locator('[data-edit-choice=manual]').click()
    page.locator('#try-sample').click()
    page.locator('#active-photo').wait_for()
    for name, selector in [('mask', '#mask-stage'), ('request', '#prompt'), ('result', '#results'), ('source', '#active-photo')]:
        page.locator(f'#photo-dock [data-space={name}]').click()
        page.locator(selector).wait_for()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (width, name)
        if name == 'request':
            page.locator('#prompt').fill('Change the cabin roof to blue')
            assert page.locator('#run').is_visible()
    page.locator('#studio-tools button').first.click()
    assert page.evaluate('selected().denoise === 40 && selected().structure && selected().subject')
    page.evaluate('''async () => {
        const tab = selected();
        await ensureMaskCanvas(tab);
        tab.maskCanvas.getContext('2d').fillRect(0,0,20,20);
        tab.maskCount = 1;
        window.originalMask = tab.maskCanvas;
    }''')
    page.locator('#source-file').set_input_files(str(FIXTURE))
    page.locator('#studio-tools button').first.click()
    page.locator('.studio-role').first.select_option('color')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
    result = page.evaluate('''async () => {
        const tab = selected();
        const options = jobOptions(tab);
        const images = [...tab.images, ...Array(13).fill({uploaded:'ref.png'})];
        const graph = await buildGraph({...tab, lineGuide:true}, images, [], 42,
            {prepared:true, hasMask:true, imageName:'main.png', maskName:'mask.png'});
        const roles = referenceRoles({...tab, lineGuide:true, images});
        return [tab.maskCanvas === window.originalMask, options.reference_roles[0], options.share_references,
            graph['5'].inputs.prompt.includes('color only'), graph['20'].class_type,
            graph['5'].inputs['images.image_15'][0],graph['5'].inputs['images.image_16'][0],roles.at(-1)];
    }''')
    assert result == [True, 'color', False, True, 'LoadImageMask', '63', '40', 'lineart'], result
    page.locator('#develop-open').click()
    page.locator('#develop[open]').wait_for()
    if '--screenshots' in sys.argv and width == 1440:
        page.locator('#develop canvas').first.wait_for()
        page.screenshot(path=DOCS / 'adjust.png')
    assert not errors, errors
    page.close()
    print('PASS', width, height)


if __name__ == '__main__':
    with sync_playwright() as p:
        edge = p.chromium.launch(channel='msedge')
        for size in [(390, 844), (1440, 1000), (320, 700), (820, 1024)]:
            check(edge, *size)
        edge.close()
