import { createServer } from "node:http";
import { Readable } from "node:stream";
import { mkdir, readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createApp } from "../src/app.js";
import { openDatabase } from "./sqlite-d1.js";
import { createLocalChatGPT } from "./chatgpt-plan.js";
import { localPlanStore } from "./local-plan-store.js";

const root = new URL("../", import.meta.url);
const chatgptMode = process.argv.includes("--chatgpt");
const port = chatgptMode ? 8788 : Number(process.env.PORT || 8787);
const origin = `http://127.0.0.1:${port}`;
const read = (path) => readFile(new URL(path, root), "utf8");
const config = JSON.parse(await read("config/pearl.json"));
const workflows = Object.fromEntries(
  await Promise.all(config.modules.map(async (name) => [name, await read(`modules/${name}.md`)])),
);
const migrations = await Promise.all(
  (await readdir(new URL("migrations/", root)))
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map(async (name) => ({ name, sql: await read(`migrations/${name}`) })),
);
await mkdir(new URL("private/", root), { recursive: true });
const dbFile = chatgptMode ? "private/pearl-local.sqlite" : "private/pearl-preview.sqlite";
const database = openDatabase(
  (!chatgptMode && process.env.PEARL_PREVIEW_DB) || fileURLToPath(new URL(dbFile, root)),
  migrations,
);
const localPlan = chatgptMode
  ? await createLocalChatGPT({
      origin,
      store: localPlanStore(fileURLToPath(new URL("private/chatgpt-local/", root))),
    })
  : null;
const types = {
  html: "text/html; charset=utf-8",
  css: "text/css",
  js: "text/javascript",
  woff2: "font/woff2",
  png: "image/png",
};
const env = {
  DB: database,
  PEARL_DEMO: !chatgptMode,
  PEARL_LOCAL_PLAN: localPlan,
  ASSETS: {
    async fetch(request) {
      const pathname = new URL(request.url).pathname;
      const path = pathname === "/" ? "/index.html" : pathname;
      if (path !== "/index.html" && !/^\/assets\/[A-Za-z0-9_-]+\.(js|css|woff2|png)$/.test(path)) {
        return new Response("Not found", { status: 404 });
      }
      try {
        return new Response(await readFile(new URL(`dist${path}`, root)), {
          headers: { "Content-Type": types[path.split(".").at(-1)] },
        });
      } catch {
        return new Response("Not found", { status: 404 });
      }
    },
  },
  AI: localPlan ?? {
    async run() {
      return {
        response:
          "preview request received. this local preview saves workspaces and calendar edits, and simulates chat answers. the hosted app uses workers ai for live replies.",
      };
    },
  },
};
const app = createApp({
  authenticate: async () => "local-preview",
  policy: {
    project: await read("config/chatgpt-project-instructions.md"),
    workflows,
    coverLetter: await read("modules/cover-letters.md"),
    timezone: config.timezone,
  },
});
const server = createServer(async (incoming, outgoing) => {
  try {
    if (
      incoming.headers.host !== `127.0.0.1:${port}` &&
      (chatgptMode || incoming.headers.host !== `localhost:${port}`)
    ) {
      outgoing.writeHead(403).end();
      return;
    }
    const hasBody = incoming.method !== "GET" && incoming.method !== "HEAD";
    const request = new Request(`http://${incoming.headers.host}${incoming.url}`, {
      method: incoming.method,
      headers: incoming.headers,
      ...(hasBody ? { body: Readable.toWeb(incoming), duplex: "half" } : {}),
    });
    const response = (await localPlan?.route(request)) ?? (await app(request, env));
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body && incoming.method !== "HEAD") Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch {
    outgoing.writeHead(500).end("Preview request failed.");
  }
});
server.listen(port, "127.0.0.1", () =>
  console.log(`Pearl ${chatgptMode ? "local ChatGPT mode" : "preview"} at ${origin}`),
);
