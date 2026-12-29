import { deflateSync, crc32 } from "node:zlib";
import { PASSWORD, SERVER_NAME, SERVER_PORT } from "./ports.mjs";

const API = "/_matrix/client/v3";
const enc = encodeURIComponent;

// The same chats on every run, so that results can be compared.
let state = 7;
const random = (below) => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return (state >> 8) % below;
};
const WORDS =
    "quick brown fox jumps over lazy dogs while we wait for dinner and talk about games music movies".split(
        " ",
    );
const words = (count) =>
    Array.from({ length: count }, () => WORDS[random(WORDS.length)]).join(" ");

async function call(token, method, path, body, type = "application/json") {
    const response = await fetch(`http://127.0.0.1:${SERVER_PORT}${path}`, {
        method,
        headers: {
            "content-type": type,
            ...(token && { authorization: `Bearer ${token}` }),
        },
        body: type === "application/json" ? JSON.stringify(body) : body,
    });
    const result = await response.json();
    if (!response.ok)
        throw new Error(`${method} ${path}: ${JSON.stringify(result)}`);
    return result;
}

/** A PNG with diagonal stripes in a color of its own. */
function picture(width, height, hue) {
    const chunk = (type, data) => {
        const body = Buffer.concat([Buffer.from(type), data]);
        const length = Buffer.alloc(4);
        length.writeUInt32BE(data.length);
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(crc32(body));
        return Buffer.concat([length, body, crc]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header.set([8, 2], 8); // 8 bits, RGB
    const rows = Buffer.alloc(height * (1 + width * 3));
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
            const light = ((x + y) / 40) & 1 ? 200 : 90;
            const at = y * (1 + width * 3) + 1 + x * 3;
            rows[at] = (light + hue * 47) & 255;
            rows[at + 1] = ((light + hue * 101 + (y / height) * 60) | 0) & 255;
            rows[at + 2] = (light + hue * 173) & 255;
        }
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk("IHDR", header),
        chunk("IDAT", deflateSync(rows)),
        chunk("IEND", Buffer.alloc(0)),
    ]);
}

/** Fills a new server with people and chats, and returns what the checks need. */
export async function seed() {
    const users = [];
    for (const username of ["tester", "alice", "bob", "carol", "dave"])
        users.push(
            await call(null, "POST", `${API}/register`, {
                username,
                password: PASSWORD,
                auth: { type: "m.login.dummy" },
            }),
        );
    const [me, ...friends] = users;
    const upload = async (data, name) =>
        (
            await call(
                me.access_token,
                "POST",
                `/_matrix/media/v3/upload?filename=${name}`,
                data,
                "image/png",
            )
        ).content_uri;

    const pictures = [];
    for (const [i, [w, h]] of [
        [1200, 900],
        [900, 1600],
        [1600, 500],
        [600, 600],
        [1080, 2340],
        [400, 300],
    ].entries())
        pictures.push({
            w,
            h,
            url: await upload(picture(w, h, i), `photo${i}.png`),
        });

    const create = async (name, options = {}) =>
        (
            await call(me.access_token, "POST", `${API}/createRoom`, {
                name,
                preset: "public_chat",
                ...options,
            })
        ).room_id;
    const setState = (room, type, key, content) =>
        call(
            me.access_token,
            "PUT",
            `${API}/rooms/${enc(room)}/state/${type}/${enc(key)}`,
            content,
        );

    const space = await create("Test Community", {
        creation_content: { type: "m.space" },
    });
    const rooms = {};
    for (const name of ["pictures", "general", "music", "random"]) {
        rooms[name] = await create(name, {
            initial_state: [
                {
                    type: "m.space.parent",
                    state_key: space,
                    content: { via: [SERVER_NAME], canonical: true },
                },
            ],
        });
        await setState(space, "m.space.child", rooms[name], {
            via: [SERVER_NAME],
            order: String(Object.keys(rooms).length),
        });
    }
    for (const friend of friends)
        for (const room of [space, ...Object.values(rooms)])
            await call(
                friend.access_token,
                "POST",
                `${API}/join/${enc(room)}`,
                {},
            );

    let sent = 0;
    const send = async (from, room, content) =>
        (
            await call(
                from.access_token,
                "PUT",
                `${API}/rooms/${enc(room)}/send/m.room.message/seed${sent++}`,
                content,
            )
        ).event_id;
    const someone = () => users[random(users.length)];
    const text = (body) => ({ msgtype: "m.text", body });
    const photo = () => {
        const { w, h, url } = pictures[random(pictures.length)];
        // One in four doesn't say how large it is, like from some bridges.
        const info = random(4) ? { w, h, size: 300000 } : {};
        return {
            msgtype: "m.image",
            body: "photo.png",
            url,
            info: { mimetype: "image/png", ...info },
        };
    };
    const reply = (body, eventId) => ({
        ...text(body),
        "m.relates_to": { "m.in_reply_to": { event_id: eventId } },
    });

    const inPictures = [];
    for (let i = 0; i < 500; i++) {
        const kind = random(100);
        const content =
            kind < 35 ? photo() : text(words(kind < 45 ? 60 : 2 + random(14)));
        const id = await send(someone(), rooms.pictures, content);
        if (kind >= 35) inPictures.push(id);
    }
    const oldMessage = inPictures[Math.floor(inPictures.length * 0.4)];
    await send(
        friends[0],
        rooms.pictures,
        reply("replying to an old one", oldMessage),
    );

    let last;
    for (let i = 0; i < 400; i++) {
        const kind = random(100);
        let content = text(words(kind < 25 ? 70 : 3 + random(18)));
        if (kind > 92) content = photo();
        else if (kind > 80 && last) content = reply(words(8), last);
        last = await send(someone(), rooms.general, content);
    }
    for (const room of [rooms.music, rooms.random])
        for (let i = 0; i < 60; i++)
            await send(someone(), room, text(words(3 + random(18))));

    // Enough emoji for the settings to show the search field.
    const images = {};
    for (let i = 0; i < 16; i++)
        images[i < 2 ? `stripes_${"ab"[i]}` : `block${i}`] = {
            url: await upload(picture(64, 64, i), `emoji${i}.png`),
            usage: i === 15 ? ["sticker"] : ["emoticon"],
            info: { w: 64, h: 64, mimetype: "image/png" },
        };
    const emojiPack = { pack: { display_name: "House set" }, images };
    const emojiRoom = await create("Emoji", {
        room_alias_name: "emoji",
        power_level_content_override: { events: { "m.room.image_pack": 0 } },
    });
    await setState(emojiRoom, "m.room.image_pack", "main", emojiPack);

    return { me, space, rooms, oldMessage, emojiRoom, emojiPack };
}
