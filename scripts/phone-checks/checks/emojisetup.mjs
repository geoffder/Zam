// Setting up the shared emoji room, which nobody has done yet at this address, and
// choosing who may add emoji. Needs the fork's `shared_emoji_room` setting.
import { deflateSync, crc32 } from "node:zlib";
import {
    api,
    composer,
    dismissInstallNotice,
    expect,
    onPhone,
    openCommunity,
    openDrawer,
    openRoom,
    openSettings,
    seed,
} from "../phone.mjs";
import { PASSWORD, SERVER_NAME } from "../ports.mjs";

const enc = encodeURIComponent;
const stamp = Date.now();
const alias = `#emoji${stamp}:${SERVER_NAME}`;
const register = (username) =>
    api(null, "POST", "/register", {
        username,
        password: PASSWORD,
        auth: { type: "m.login.dummy" },
    });
const owner = await register(`owner${stamp}`);
const friend = await register(`friend${stamp}`);
for (const room of [seed.space, seed.rooms.random])
    await api(owner.access_token, "POST", `/join/${enc(room)}`, {});

function png() {
    const chunk = (type, data) => {
        const body = Buffer.concat([Buffer.from(type), data]);
        const ends = [Buffer.alloc(4), Buffer.alloc(4)];
        ends[0].writeUInt32BE(data.length);
        ends[1].writeUInt32BE(crc32(body));
        return Buffer.concat([ends[0], body, ends[1]]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(64, 0);
    header.writeUInt32BE(64, 4);
    header.set([8, 2], 8);
    const row = Buffer.alloc(1 + 64 * 3, 200);
    row[0] = 0; // no filter
    const rows = Buffer.concat(Array(64).fill(row));
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk("IHDR", header),
        chunk("IDAT", deflateSync(rows)),
        chunk("IEND", Buffer.alloc(0)),
    ]);
}
const file = (name) => ({ name, mimeType: "image/png", buffer: png() });

await onPhone(
    "emojisetup",
    async (page) => {
        await openSettings(page, "Emotes");
        const setUp = page.getByRole("button", { name: "Set up shared emoji" });
        expect(await setUp.isVisible(), "setting it up is offered");
        await setUp.scrollIntoViewIfNeeded();
        await page.screenshot({ path: "out/setup-1.png" });
        await setUp.tap();
        await page.waitForTimeout(4000);
        expect(!(await setUp.isVisible()), "and not again afterwards");

        const { room_id: room } = await api(
            owner.access_token,
            "GET",
            `/directory/room/${enc(alias)}`,
        );
        const as = (user, method, path, body) =>
            api(user.access_token, method, `/rooms/${enc(room)}/${path}`, body);
        const state = (type) => as(owner, "GET", `state/${type}/`);
        expect(
            (await state("m.room.create"))["m.federate"] === false &&
                (await state("m.room.join_rules")).join_rule === "public" &&
                (await state("m.room.encryption")).errcode === "M_NOT_FOUND",
            "the room is for this server only, open and unencrypted",
        );
        await api(friend.access_token, "POST", `/join/${enc(alias)}`, {});
        const post = () =>
            as(friend, "PUT", `send/m.room.message/${Date.now()}`, {
                msgtype: "m.text",
                body: "hi",
            });
        const addPack = (user, key) =>
            as(user, "PUT", `state/m.room.image_pack/${key}`, {
                // The server takes a repeat of what is there from anyone.
                pack: { display_name: `${key} ${Date.now()}` },
                images: {},
            });
        expect(
            (await post()).errcode === "M_FORBIDDEN" &&
                (await addPack(friend, "nope")).errcode === "M_FORBIDDEN",
            "others can't post in it or add emoji",
        );

        await page
            .getByPlaceholder("Pack name")
            .locator("visible=true")
            .first()
            .fill("meta");
        await page
            .locator('input[type=file][accept*="image"]')
            .first()
            .setInputFiles(file("first.png"));
        await page.waitForTimeout(1500);
        await page.screenshot({ path: "out/setup-2.png" });
        await page
            .getByRole("button", { name: /^(Add|Upload)/ })
            .locator("visible=true")
            .first()
            .tap();
        await page.waitForTimeout(3000);
        const packs = async () =>
            (await as(owner, "GET", "state"))
                .filter((e) => e.type === "m.room.image_pack")
                .map(({ content }) => content)
                .filter(({ images }) => images);
        const metaNames = async () =>
            Object.keys(
                (await packs()).find((p) => p.pack?.display_name === "meta")
                    ?.images ?? {},
            );
        expect(
            (await metaNames()).join() === "first",
            "a pack of any name can be added",
        );
        const drawn = await page
            .locator(".setting-row")
            .filter({ hasText: ":first:" })
            .locator("img")
            .evaluate((img) => img.naturalWidth);
        expect(drawn === 64, "and its emoji are drawn");
        expect(
            await page.getByRole("button", { name: /: meta$/ }).isVisible(),
            "the next one goes to that pack",
        );

        const search = page.getByPlaceholder("Let someone add emoji…");
        await search.scrollIntoViewIfNeeded();
        await page.waitForTimeout(500);
        await search.fill("friend");
        await page.waitForTimeout(800);
        await page.screenshot({ path: "out/setup-3.png" });
        await page.getByText(friend.user_id).last().tap();
        await page.waitForTimeout(2500);
        expect(
            (await post()).errcode === "M_FORBIDDEN" &&
                !!(await addPack(friend, "theirs")).event_id,
            "a friend who may add emoji can, but still not post",
        );
        await page.screenshot({ path: "out/setup-4.png" });
        await page.getByRole("button", { name: `Remove friend${stamp}` }).tap();
        await page.waitForTimeout(2500);
        expect(
            (await addPack(friend, "theirs")).errcode === "M_FORBIDDEN",
            "and no longer when it is taken away",
        );
        const everyone = page.getByRole("switch", {
            name: "Everyone can add emoji",
        });
        await everyone.tap();
        await page.waitForTimeout(2500);
        expect(
            !!(await addPack(friend, "theirs")).event_id,
            "everyone can be allowed to",
        );
        await everyone.tap();
        await page.waitForTimeout(2500);
        expect(
            (await addPack(friend, "theirs")).errcode === "M_FORBIDDEN",
            "and that be undone",
        );

        await page.reload();
        await page.waitForTimeout(6000);
        await dismissInstallNotice(page);
        const home = await openDrawer(page);
        await home.locator('button[aria-label="Home"]').first().tap();
        await page.waitForTimeout(1500);
        expect(
            (await home.getByText("Shared emoji").count()) === 0,
            "the room isn't listed for whoever set it up",
        );

        await openCommunity(page);
        await openRoom(page, "random");
        const box = await composer(page).boundingBox();
        await page.touchscreen.tap(303, box.y + box.height / 2);
        await page.waitForTimeout(2500);
        await page.getByRole("button", { name: "Create emoji" }).first().tap();
        await page.waitForTimeout(1500);
        await page
            .locator('input[type=file][accept*="image"]')
            .last()
            .setInputFiles(file("second.png"));
        await page.waitForTimeout(2000);
        await page.getByRole("button", { name: "My emojis" }).last().tap();
        await page.waitForTimeout(800);
        await page.screenshot({ path: "out/setup-5.png" });
        await page.getByText("meta", { exact: true }).last().tap();
        await page.waitForTimeout(800);
        await page.getByRole("button", { name: "Create", exact: true }).tap();
        await page.waitForTimeout(3000);
        expect(
            (await metaNames()).sort().join() === "first,second",
            "the emoji picker can add to it as well",
        );
    },
    {
        user: `owner${stamp}`,
        beforeLoad: `{
            const load = window.fetch;
            window.fetch = async (...args) => {
                const answer = await load(...args);
                if (!String(args[0]?.url ?? args[0]).includes("/config.json"))
                    return answer;
                const config = await answer.json();
                config.shared_emoji_room = ${JSON.stringify(alias)};
                return new Response(JSON.stringify(config), {
                    headers: { "content-type": "application/json" },
                });
            };
        }`,
    },
);
