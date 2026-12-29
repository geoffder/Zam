// Opening a room must land on its newest message and stay there while images load.
import {
    expect,
    fromBottom,
    onPhone,
    openCommunity,
    openRoom,
} from "../phone.mjs";

await onPhone("rooms", async (page) => {
    await openCommunity(page);
    const off = [];
    const visits = 12;
    for (let i = 0; i < visits; i++) {
        const room = ["pictures", "general", "pictures", "music"][i % 4];
        await openRoom(page, room, 300);
        for (const wait of [0, 500, 900, 900]) {
            await page.waitForTimeout(wait);
            const gap = await fromBottom(page);
            if (gap > 1) off.push(`${room} ${gap}px`);
        }
    }
    expect(
        off.length === 0,
        `opened ${visits} rooms at the newest message ${off.join(", ")}`,
    );
});
