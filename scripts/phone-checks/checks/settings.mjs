// Room settings must open from the open room, for that room, and close back to the chat.
import {
    expect,
    onPhone,
    openCommunity,
    openDrawer,
    openRoom,
} from "../phone.mjs";

await onPhone("settings", async (page) => {
    await openCommunity(page);
    await openRoom(page, "general");
    const header = page.locator('[data-zam-region="room-header"]');
    const settings = page.locator(
        '[role="dialog"][aria-labelledby="room-settings-title"]',
    );
    const entry = page
        .getByText("Room settings", { exact: true })
        .locator("visible=true");
    const ways = {
        "the menu": header.locator('button[aria-label^="More room options"]'),
        "the room's name": header.getByText("general", { exact: true }),
    };
    for (const [way, opener] of Object.entries(ways)) {
        await opener.first().tap();
        await page.waitForTimeout(700);
        await page.screenshot({
            path: `out/settings-${way.replaceAll(/\W+/g, "-")}.png`,
        });
        await entry.first().tap();
        await page.waitForTimeout(1500);
        const text = (await settings.count()) ? await settings.innerText() : "";
        await page.screenshot({
            path: `out/settings-open-${way.replaceAll(/\W+/g, "-")}.png`,
        });
        expect(/general/.test(text), `${way} opens the room's settings`);
        await page.goBack();
        await page.waitForTimeout(700);
        expect(
            (await settings.count()) === 0 && (await header.isVisible()),
            "going back returns to the chat",
        );
    }

    // The checks' config says the server doesn't federate, so there is none to pick.
    const drawer = await openDrawer(page);
    await drawer.locator('button[title="Explore rooms"]').first().tap();
    await page.getByText(/^Public rooms/).waitFor();
    expect(
        (await page.getByText("Change server").count()) === 0,
        "Explore rooms doesn't ask for a server",
    );
    await page.screenshot({ path: "out/settings-explore.png" });
});
