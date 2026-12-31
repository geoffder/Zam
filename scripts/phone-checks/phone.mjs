// What the checks share: a signed-in Zam on an emulated iPhone.
import { readFileSync } from "node:fs";
import { devices, webkit } from "playwright";
import { PASSWORD, SERVER_PORT, SITE_PORT, SLOW_PORT } from "./ports.mjs";

export const seed = JSON.parse(readFileSync("seed.json", "utf8"));

const DRAWER = ".will-change-transform:has([data-drag-kind=space])";
const API = `http://127.0.0.1:${SERVER_PORT}/_matrix/client/v3`;

let failures = 0;
/** Reports one result. */
export function expect(ok, what) {
    if (!ok) failures++;
    console.log(`  ${ok ? "ok    " : "FAILED"} ${what}`);
}

/** Calls the Matrix server directly. */
export async function api(token, method, path, body) {
    const response = await fetch(API + path, {
        method,
        headers: {
            "content-type": "application/json",
            ...(token && { authorization: `Bearer ${token}` }),
        },
        body: body && JSON.stringify(body),
    });
    return response.json();
}

/**
 * Runs `check` with a signed-in phone and ends the process with the result.
 * `beforeLoad` runs in the page before Zam does. `engine` is Safari's unless
 * the check needs something that only another browser can fake.
 */
export async function onPhone(
    name,
    check,
    { user = "tester", beforeLoad, engine = webkit, launch = {} } = {},
) {
    const browser = await engine.launch(launch);
    const context = await browser.newContext(devices["iPhone 13"]);
    if (beforeLoad) await context.addInitScript(beforeLoad);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
        await signIn(page, user);
        await check(page);
        expect(errors.length === 0, ["no page errors", ...errors].join(" | "));
    } catch (error) {
        expect(false, `ran to the end: ${error.message.slice(0, 400)}`);
    }
    if (failures) await page.screenshot({ path: `out/${name}.png` });
    await browser.close();
    process.exitCode = failures ? 1 : 0;
}

async function signIn(page, user) {
    await page.goto(`http://127.0.0.1:${SITE_PORT}/`);
    const password = page.locator("input[type=password]");
    await password.waitFor();
    const fields = page.locator("input[type=text]");
    await fields.nth(0).fill(`http://127.0.0.1:${SLOW_PORT}`);
    await fields.nth(1).fill(user);
    await password.fill(PASSWORD);
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: "Log In", exact: true }).click();
    // the offer to set up recovery
    await page.getByRole("button", { name: "Not now" }).tap({ timeout: 60000 });
    await dismissInstallNotice(page);
    await page.waitForTimeout(4000);
}

export const dismissInstallNotice = (page) =>
    page
        .locator('[aria-label="Dismiss install notice"]')
        .tap({ timeout: 3000 })
        .catch(() => {});

/** Slides the room list in, unless it already is. */
export async function openDrawer(page) {
    const isOpen = await page.evaluate(
        (drawer) =>
            document.querySelector(drawer).getBoundingClientRect().left > -5,
        DRAWER,
    );
    if (!isOpen) {
        await page.touchscreen.tap(26, 23);
        await page.waitForTimeout(700);
    }
    return page.locator(DRAWER);
}

export async function openCommunity(page) {
    const drawer = await openDrawer(page);
    await drawer.locator('button[aria-label="Test Community"]').tap();
    await page.waitForTimeout(1500);
}

export async function openRoom(page, name, wait = 3000) {
    const drawer = await openDrawer(page);
    await drawer.getByText(name, { exact: true }).last().tap();
    await page.waitForTimeout(wait);
}

export async function openSettings(page, tab) {
    const drawer = await openDrawer(page);
    await drawer
        .locator('button[title="Settings"], button[aria-label="Settings"]')
        .locator("visible=true")
        .last()
        .tap();
    await page.waitForTimeout(1500);
    await page.getByText(tab, { exact: true }).last().tap();
    await page.waitForTimeout(2500);
}

export const TIMELINE = '[data-zam-region="timeline"]';
export const composer = (page) =>
    page.locator("main [contenteditable=true]").last();

/** How far the open chat is from its newest message, in px. */
export const fromBottom = (page) =>
    page.evaluate((selector) => {
        const s = document.querySelector(selector);
        return Math.round(s.scrollHeight - s.scrollTop - s.clientHeight);
    }, TIMELINE);
