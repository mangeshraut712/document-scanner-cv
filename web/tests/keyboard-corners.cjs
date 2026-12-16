// Run against the locally served demo with Playwright and Chrome installed.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const test = require('node:test');

async function verifyPage(page) {
    const preview = page.locator('#rectifiedCanvas');
    await preview.waitFor();
    const marks = await preview.evaluate(canvas => {
        const ctx = canvas.getContext('2d');
        function ink(x, y, width, height) {
            const { data } = ctx.getImageData(x, y, width, height);
            let count = 0;
            for (let i = 0; i < data.length; i += 4) {
                if (data[i] < 120 && data[i + 3] === 255) count++;
            }
            return count;
        }
        // The printed title, upper-right registration mark and bottom-left
        // signature mark are all present on the straightened letter page.
        return [ink(322, 70, 320, 22), ink(767, 44, 46, 46), ink(44, 990, 50, 53)];
    });
    for (const count of marks) assert.ok(count > 50 && count < 2000, String(marks));
}

for (const width of [390, 1440]) {
    test(`example 2 and keyboard corner selection at ${width}px`, async t => {
        const browser = await chromium.launch({ channel: 'chrome' });
        t.after(() => browser.close());
        const page = await browser.newPage({
            viewport: { width, height: 900 }, reducedMotion: 'reduce'
        });
        const origin = process.env.SITE || 'http://127.0.0.1:8080';
        await page.route('**/*', route => new URL(route.request().url()).origin === origin
            ? route.continue() : route.abort());
        await page.goto(origin);
        await page.locator('[data-example="2"]').press('Enter');
        await verifyPage(page);
        await page.locator('#resetCorners').press('Enter');
        await page.keyboard.press('Tab');
        const x = page.getByRole('spinbutton', { name: 'X' });
        const y = page.getByRole('spinbutton', { name: 'Y' });
        await x.fill('768');
        await page.keyboard.press('Enter');
        assert.equal(await page.locator('#cornerCount').innerText(), '0/4');
        assert.equal(await page.locator('#cornerMarker').isVisible(), false);

        for (const [left, top] of [[30, 229], [571, 151], [727, 860], [132, 985]]) {
            assert.ok(await x.evaluate(field => field === document.activeElement));
            await x.fill(String(left));
            await page.keyboard.press('Tab');
            assert.ok(await y.evaluate(field => field === document.activeElement));
            await y.fill(String(top));
            const canvas = await page.locator('#cornerCanvas').boundingBox();
            const marker = await page.locator('#cornerMarker').boundingBox();
            assert.ok(Math.abs(marker.x + marker.width / 2 - canvas.x - canvas.width * left / 768) < 1);
            assert.ok(Math.abs(marker.y + marker.height / 2 - canvas.y - canvas.height * top / 1024) < 1);
            await page.keyboard.press('Enter');
        }
        assert.equal(await page.locator('#cornerCount').innerText(), '4/4');
        assert.ok(await page.locator('#pageFormat').evaluate(field => field === document.activeElement));
        await verifyPage(page);
        await page.locator('#undoCorner').press('Enter');
        assert.equal(await x.inputValue(), '132');
        assert.equal(await y.inputValue(), '985');
        assert.equal(await page.locator('#downloadBtn').isVisible(), false);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    });
}
