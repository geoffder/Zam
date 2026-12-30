// The classic room lists: without messages, with smaller pictures, and in the space's order.
import {
    api,
    expect,
    onPhone,
    openCommunity,
    openDrawer,
    openSettings,
    seed,
} from "../phone.mjs";

const me = seed.me.access_token;
const enc = encodeURIComponent;
await api(
    me,
    "PUT",
    `/rooms/${enc(seed.rooms.random)}/send/m.room.message/${Date.now()}`,
    { msgtype: "m.text", body: "newest of all" },
);

await onPhone("roomlist", async (page) => {
    await openCommunity(page);
    const pick = async (setting, choice) => {
        const row = page
            .locator(".setting-row")
            .filter({ hasText: setting })
            .last();
        await row.scrollIntoViewIfNeeded();
        await row.locator("button").last().tap();
        await page.waitForTimeout(700);
        await page.getByText(choice, { exact: true }).last().tap();
        await page.waitForTimeout(700);
    };
    const back = async () => {
        for (let i = 0; i < 2; i++) {
            await page.goBack();
            await page.waitForTimeout(800);
        }
        return openDrawer(page);
    };
    /** Names, picture sizes and heights of the rooms in the list. */
    const list = (drawer) =>
        drawer.evaluate((d) =>
            [...d.querySelectorAll("[data-nav-room]")].map((row) => ({
                text: row.innerText.trim(),
                name: row.querySelector("span[title]")?.title,
                picture: Math.round(
                    row.querySelector("button > *").getBoundingClientRect()
                        .width,
                ),
                height: Math.round(row.getBoundingClientRect().height),
            })),
        );

    await openSettings(page, "Appearance");
    expect(
        (await page.getByText("Picture size", { exact: true }).count()) === 0,
        "channels have no picture size",
    );
    await pick("Room list style", "Classic");
    let drawer = await back();
    let rooms = await list(drawer);
    expect(
        rooms[0].name === "random" && rooms[0].text.includes("newest of all"),
        "classic has the newest message, and its room first",
    );

    await openSettings(page, "Appearance");
    await pick("Room list style", "Classic, no messages");
    drawer = await back();
    rooms = await list(drawer);
    expect(
        !rooms.some((r) => r.text.includes("newest")) &&
            rooms.every((r) => r.picture === 32),
        `its other form has only pictures and names (${rooms[0].height}px high)`,
    );
    await page.screenshot({ path: "out/roomlist-large.png" });

    for (const [size, px] of [
        ["Medium", 24],
        ["Small", 20],
    ]) {
        await openSettings(page, "Appearance");
        await pick("Picture size", size);
        await page.screenshot({ path: `out/roomlist-${size}-setting.png` });
        drawer = await back();
        rooms = await list(drawer);
        expect(
            rooms.every((r) => r.picture === px),
            `${size} pictures are ${px}px (rows ${rooms[0].height}px high)`,
        );
        await page.screenshot({ path: `out/roomlist-${size}.png` });
    }

    await page.touchscreen.tap(288, 23); // the menu next to the space's name
    await page.waitForTimeout(800);
    await page
        .getByText("Sort rooms", { exact: true })
        .locator("visible=true")
        .last()
        .tap();
    await page.waitForTimeout(800);
    await page.screenshot({ path: "out/roomlist-sort.png" });
    await page
        .getByText("Default order", { exact: true })
        .locator("visible=true")
        .last()
        .tap();
    await page.waitForTimeout(1000);
    drawer = await openDrawer(page);
    const names = (await list(drawer)).map((r) => r.name).join();
    expect(
        names === "pictures,general,music,random",
        `the space's order works with pictures (${names})`,
    );
    await page.screenshot({ path: "out/roomlist-ordered.png" });
});
