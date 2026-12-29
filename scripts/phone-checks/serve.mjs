import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { SERVER_PORT, SITE_PORT, SLOW_PORT } from "./ports.mjs";

const TYPES = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".wasm": "application/wasm",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".webmanifest": "application/manifest+json",
    ".woff2": "font/woff2",
};

const listen = (server, port) =>
    new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => resolve(server));
    });

/** The built app, with index.html for every unknown path. */
export function serveSite(dir) {
    const server = http.createServer(async (request, response) => {
        const { pathname } = new URL(request.url, "http://localhost");
        let path = join(dir, normalize(decodeURIComponent(pathname)));
        try {
            if ((await stat(path)).isDirectory())
                path = join(path, "index.html");
        } catch {
            path = join(dir, "index.html");
        }
        const body = await readFile(path).catch(() => null);
        response.writeHead(body ? 200 : 404, {
            "content-type": TYPES[extname(path)] ?? "application/octet-stream",
            "cache-control": "no-cache",
        });
        response.end(body);
    });
    return listen(server, SITE_PORT);
}

/** The Matrix server, with older messages and pictures arriving as late as they
 *  do on a phone. The scroll problems only show with that. */
export function serveSlowly(delay = 200) {
    const server = http.createServer((request, response) => {
        const forward = () => {
            const onward = http.request(
                {
                    host: "127.0.0.1",
                    port: SERVER_PORT,
                    path: request.url,
                    method: request.method,
                    headers: request.headers,
                },
                (answer) => {
                    response.writeHead(answer.statusCode, answer.headers);
                    answer.pipe(response);
                },
            );
            onward.on("error", () => response.destroy());
            response.on("close", () => onward.destroy());
            request.pipe(onward);
        };
        if (/\/messages\?|\/media\//.test(request.url))
            setTimeout(forward, delay * (0.5 + Math.random()));
        else forward();
    });
    return listen(server, SLOW_PORT);
}
