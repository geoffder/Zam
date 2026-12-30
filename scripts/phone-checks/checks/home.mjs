// With the DMs separate from Home, a setting hides Home's button while it is empty. A room
// outside the spaces brings it back.
import {
    api,
    expect,
    onPhone,
    openCommunity,
    openDrawer,
    openSettings,
    seed,
} from "../phone.mjs";
import { PASSWORD } from "../ports.mjs";

const enc = encodeURIComponent;
const username = `home${Date.now()}`;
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

await onPhone(
    "home",
    async (page) => {
        await openCommunity(page);
        const rail = await openDrawer(page);
        const button = (label) =>
            rail.locator(`button[aria-label^="${label}"]`);
        const home = button("Home");
        const dms = button("Direct messages");
        expect((await home.count()) === 1, "an empty Home has a button");
        await openSettings(page, "Appearance");
        const hide = page.getByRole("switch", {
            name: "Hide Home when it is empty",
        });
        await hide.scrollIntoViewIfNeeded();
        await page.waitForTimeout(500);
        await page.screenshot({ path: "out/home-setting.png" });
        await hide.tap();
        await page.goBack();
        await page.waitForTimeout(800);
        await page.goBack();
        await page.waitForTimeout(1200);
        await openDrawer(page);
        expect(
            (await dms.count()) === 1 && (await home.count()) === 0,
            "and none with the setting",
        );
        const { room_id: room } = await api(token, "POST", "/createRoom", {
            name: "Outside",
        });
        await page.waitForTimeout(3000);
        expect((await home.count()) === 1, "it is back with a room outside");
        await home.tap();
        await page.waitForTimeout(1500);
        await openDrawer(page);
        await api(token, "POST", `/rooms/${enc(room)}/leave`, {});
        await page.waitForTimeout(3000);
        expect((await home.count()) === 1, "it stays while it is open");
        await dms.tap();
        await page.waitForTimeout(1500);
        await openDrawer(page);
        expect((await home.count()) === 0, "and goes after that");
    },
    {
        user: username,
        beforeLoad: `localStorage.setItem(${JSON.stringify(`settings:splitHomeDms:${userId}`)}, "true");`,
    },
);
