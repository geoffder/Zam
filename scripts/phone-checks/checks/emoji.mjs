// Whoever joins a space can use its emoji there, with nothing to turn on. Once they
// may manage them, they can search, rename and delete some in its settings.
import {
    api,
    composer,
    expect,
    onPhone,
    openCommunity,
    openDrawer,
    openRoom,
    seed,
} from "../phone.mjs";
import { PASSWORD } from "../ports.mjs";

const enc = encodeURIComponent;
const username = `new${Date.now()}`;
const { access_token: token, user_id: userId } = await api(
    null,
    "POST",
    "/register",
    {
        username,
        password: PASSWORD,
        auth: { type: "m.login.dummy" },
    },
);
for (const room of [seed.space, seed.rooms.random])
    await api(token, "POST", `/join/${enc(room)}`, {});
// as it was, whatever the last run did
const packPath = `/rooms/${enc(seed.space)}/state/m.room.image_pack/main`;
await api(seed.me.access_token, "PUT", packPath, seed.emojiPack);
const levelsPath = `/rooms/${enc(seed.space)}/state/m.room.power_levels/`;
const levels = await api(seed.me.access_token, "GET", levelsPath);
const setLevel = (level) =>
    api(seed.me.access_token, "PUT", levelsPath, {
        ...levels,
        events: { ...levels.events, "m.room.image_pack": 50 },
        users: { ...levels.users, [userId]: level },
    });
await setLevel(0);
const packNames = async () =>
    Object.keys((await api(seed.me.access_token, "GET", packPath)).images);

await onPhone(
    "emoji",
    async (page) => {
        await openCommunity(page);
        await openRoom(page, "random");
        const box = composer(page);
        await box.tap();
        await box.pressSequentially("hi :stripes_a");
        await page.waitForTimeout(1200);
        await page.getByText(":stripes_a:").last().tap();
        await page.getByRole("button", { name: "Send message" }).tap();
        await page.waitForTimeout(2500);
        const { chunk } = await api(
            token,
            "GET",
            `/rooms/${enc(seed.rooms.random)}/messages?dir=b&limit=1`,
        );
        expect(
            chunk[0].content.formatted_body?.includes("data-mx-emoticon"),
            "a suggested emoji is sent inside the message",
        );

        const composerBox = await box.boundingBox();
        await page.touchscreen.tap(303, composerBox.y + composerBox.height / 2);
        await page.waitForTimeout(2500);
        expect(
            await page.getByText("House set").last().isVisible(),
            "the picker shows the space's set",
        );
        await page.touchscreen.tap(200, 100);
        await page.waitForTimeout(900);

        await setLevel(50);
        await page.waitForTimeout(3000);
        await openDrawer(page);
        await page.touchscreen.tap(288, 23); // the menu next to the space's name
        await page.waitForTimeout(900);
        await page
            .getByText("Space Settings")
            .locator("visible=true")
            .last()
            .tap();
        await page.waitForTimeout(1500);
        await page.getByText("Emotes").locator("visible=true").last().tap();
        await page.waitForTimeout(2000);

        const shown = () =>
            page.evaluate(() =>
                [...document.querySelectorAll(".setting-row p")]
                    .map((p) => p.innerText.trim())
                    .filter((text) => /^:.*:$/.test(text)),
            );
        const row = (name) =>
            page.locator(".setting-row").filter({ hasText: `:${name}:` });
        const search = page.getByPlaceholder("Search emoji…").first();
        await search.scrollIntoViewIfNeeded();
        await search.fill("stripes");
        await page.waitForTimeout(500);
        expect((await shown()).length === 2, "searching finds the two matches");

        await row("stripes_a").getByRole("button", { name: "Rename" }).tap();
        const name = page.locator('input[aria-label="Rename"]');
        const { width } = await name.boundingBox();
        expect(width > 200, `the rename field is ${Math.round(width)}px wide`);
        await name.fill("stripes_new");
        await name.press("Enter");
        await page.waitForTimeout(1500);
        const renamed = await packNames();
        expect(
            renamed.includes("stripes_new") && !renamed.includes("stripes_a"),
            "renaming saves the new name",
        );

        const remove = () => row("stripes_b").locator("button").last().tap();
        const answer = (label) =>
            page.getByRole("button", { name: label, exact: true }).last().tap();
        await remove();
        await page.waitForTimeout(600);
        await answer("Cancel");
        await page.waitForTimeout(800);
        expect(
            (await packNames()).includes("stripes_b"),
            "deleting asks first, and Cancel keeps it",
        );
        await remove();
        await page.waitForTimeout(600);
        await answer("Delete");
        await page.waitForTimeout(1500);
        expect(
            !(await packNames()).includes("stripes_b"),
            "confirming deletes it",
        );
    },
    { user: username },
);
