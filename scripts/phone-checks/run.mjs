// Runs Zam in an emulated iPhone against a throwaway Matrix server. See README.md.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
    cpSync,
    copyFileSync,
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { homedir, userInfo } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { seed } from "./seed.mjs";
import { serveSite, serveSlowly } from "./serve.mjs";
import { SERVER_NAME, SERVER_PORT, SITE_PORT, SLOW_PORT } from "./ports.mjs";

const PLAYWRIGHT = "mcr.microsoft.com/playwright:v1.66.1-noble";
const SYNAPSE = "matrixdotorg/synapse:v1.167.1";
const CONTAINER = "zam-phone-checks-synapse";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const work = join(
    process.env.XDG_CACHE_HOME || join(homedir(), ".cache"),
    "zam-phone-checks",
);
const all = readdirSync(join(here, "checks"))
    .filter((file) => file.endsWith(".mjs"))
    .map((file) => file.slice(0, -4));

const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        site: { type: "string" },
        "no-build": { type: "boolean" },
        reset: { type: "boolean" },
        help: { type: "boolean", short: "h" },
    },
});
const unknown = positionals.filter((name) => !all.includes(name));
if (options.help || unknown.length) {
    if (unknown.length) console.error(`No such check: ${unknown.join(", ")}\n`);
    console.log(`npm run check:phone -- [checks] [options]

Checks: ${all.join(", ")} (all of them if none is given)

  --no-build     test what is in build/ already
  --site <dir>   test the build in another folder
  --reset        start over with a new server and new chats`);
    process.exit(unknown.length ? 2 : 0);
}

const docker = (...args) =>
    execFileSync("docker", args, { encoding: "utf8" }).trim();
const quietly = (...args) =>
    spawnSync("docker", args, { stdio: "ignore" }).status === 0;
const { uid, gid } = userInfo();
const user = ["--user", `${uid}:${gid}`, "-e", "HOME=/tmp"];

function prepareSite() {
    if (!options.site && !options["no-build"]) {
        console.log("Building Zam…");
        const build = spawnSync("npm", ["run", "build"], {
            cwd: repo,
            encoding: "utf8",
            maxBuffer: 1 << 28,
            env: {
                ...process.env,
                VITE_TG_PROXY_URL: "off",
                VITE_DISCORD_REFRESH_URL: "off",
            },
        });
        if (build.status !== 0)
            throw new Error(
                `The build failed:\n${build.stdout}${build.stderr}`,
            );
    }
    const from = options.site ? resolve(options.site) : join(repo, "build");
    if (!existsSync(join(from, "index.html")))
        throw new Error(`There is no build in ${from}`);
    const site = join(work, "site");
    rmSync(site, { recursive: true, force: true });
    cpSync(from, site, { recursive: true });
    writeFileSync(
        join(site, "config.json"),
        JSON.stringify({
            default_homeserver: `http://127.0.0.1:${SLOW_PORT}`,
            webpush_vapid_public_key: "",
            update_check: false,
            shared_emoji_room: `#emoji:${SERVER_NAME}`,
            disable_federation: true,
            appearance: {
                floating_message_box: true,
                hide_emoji_codes: true,
            },
        }),
    );
    return site;
}

async function startServer() {
    const data = join(work, "synapse");
    quietly("rm", "-f", CONTAINER);
    if (options.reset) {
        rmSync(data, { recursive: true, force: true });
        rmSync(join(work, "seed.json"), { force: true });
    }
    mkdirSync(data, { recursive: true });
    const mount = ["-v", `${data}:/data`];
    const config = join(data, "homeserver.yaml");
    if (!existsSync(config)) {
        docker(
            ...["run", "--rm", ...user, ...mount],
            ...["-e", `SYNAPSE_SERVER_NAME=${SERVER_NAME}`],
            ...["-e", "SYNAPSE_REPORT_STATS=no", SYNAPSE, "generate"],
        );
        const fast = "{per_second: 10000, burst_count: 10000}";
        writeFileSync(
            config,
            `${readFileSync(config, "utf8").replace(/^# vim:.*$/m, "")}
enable_registration: true
enable_registration_without_verification: true
federation_domain_whitelist: []
public_baseurl: "http://127.0.0.1:${SLOW_PORT}/"
rc_message: ${fast}
rc_registration: ${fast}
rc_room_creation: ${fast}
rc_login: {address: ${fast}, account: ${fast}}
rc_joins: {local: ${fast}, remote: ${fast}}
rc_joins_per_room: ${fast}
rc_invites: {per_room: ${fast}, per_user: ${fast}, per_issuer: ${fast}}
`,
        );
    }
    docker(
        ...["run", "-d", "--name", CONTAINER, ...user, ...mount],
        ...["-p", `127.0.0.1:${SERVER_PORT}:8008`, SYNAPSE],
    );
    const url = `http://127.0.0.1:${SERVER_PORT}/_matrix/client/versions`;
    for (let i = 0; i < 60; i++) {
        if (
            await fetch(url).then(
                (r) => r.ok,
                () => false,
            )
        )
            return;
        await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error(`The test server did not start: docker logs ${CONTAINER}`);
}

/** The checks run from the work folder, where Playwright gets installed. */
function prepareChecks() {
    const to = join(work, "checks");
    mkdirSync(join(to, "out"), { recursive: true });
    rmSync(join(to, "checks"), { recursive: true, force: true });
    cpSync(join(here, "checks"), join(to, "checks"), { recursive: true });
    for (const file of ["phone.mjs", "ports.mjs", "package.json"])
        copyFileSync(join(here, file), join(to, file));
    copyFileSync(join(work, "seed.json"), join(to, "seed.json"));
    if (!existsSync(join(to, "node_modules/playwright")))
        execFileSync("npm", ["install", "--no-audit", "--no-fund"], {
            cwd: to,
            stdio: ["ignore", "ignore", "inherit"],
            env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1" },
        });
    return to;
}

const failed = [];
const servers = [];
try {
    mkdirSync(work, { recursive: true });
    const site = prepareSite();
    await startServer();
    servers.push(await serveSlowly(), await serveSite(site));
    if (!existsSync(join(work, "seed.json"))) {
        console.log("Filling the test server with chats, once…");
        writeFileSync(join(work, "seed.json"), JSON.stringify(await seed()));
    }
    const folder = prepareChecks();
    for (const name of positionals.length ? positionals : all) {
        console.log(`\n${name}`);
        const run = spawn(
            "docker",
            [
                ...["run", "--rm", "--init", "--network", "host"],
                ...["--ipc", "host", ...user, "-v", `${folder}:/w`],
                ...["-w", "/w", PLAYWRIGHT, "node", `checks/${name}.mjs`],
            ],
            { stdio: "inherit" },
        );
        const code = await new Promise((done) => run.on("close", done));
        if (code !== 0) failed.push(name);
    }
    console.log(
        failed.length
            ? `\nFAILED: ${failed.join(", ")}. Screenshots: ${join(folder, "out")}`
            : "\nEverything passed.",
    );
} finally {
    for (const server of servers) {
        server.close();
        server.closeAllConnections();
    }
    quietly("rm", "-f", CONTAINER);
}
process.exitCode = failed.length ? 1 : 0;
