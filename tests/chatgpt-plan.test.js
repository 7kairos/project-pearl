import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { createLocalChatGPT } from "../scripts/chatgpt-plan.js";

const origin = "http://127.0.0.1:8788";
const scopes = "openid email offline_access resource.invoke chatgpt.tokens.use.direct";

test("local ChatGPT binds consent to its browser and uses a completed Responses stream", async () => {
  let record;
  let exchange;
  let refreshes = 0;
  let completionRequests = 0;
  let revoked = false;
  let nonce;
  const store = {
    load: async () => record,
    async save(value) {
      record = value;
    },
  };
  const connection = await createLocalChatGPT({
    origin,
    store,
    verify: async (token, audience, expectedNonce) => {
      assert.equal(token, "test-id");
      assert.equal(audience, "oaiapp_test");
      assert.equal(expectedNonce, nonce);
      return { sub: "test-account", email: "owner@example.test", email_verified: true };
    },
    async fetcher(url, options) {
      const { pathname } = new URL(url);
      if (pathname.endsWith("/token")) {
        const body = options.body;
        assert.equal(body.get("resource"), "https://api.openai.com/v1");
        assert.equal(body.get("client_id"), "oaiapp_test");
        if (body.get("grant_type") === "authorization_code") {
          exchange = body;
          return Response.json({
            id_token: "test-id",
            access_token: "test-access",
            refresh_token: "test-refresh",
            expires_in: 20,
            token_type: "Bearer",
            scope: scopes,
          });
        }
        assert.equal(body.get("grant_type"), "refresh_token");
        assert.equal(body.get("refresh_token"), "test-refresh");
        refreshes++;
        return Response.json({
          access_token: "test-new-access",
          refresh_token: "test-new-refresh",
          expires_in: 3600,
          token_type: "Bearer",
        });
      }
      if (pathname.endsWith("/openid-configuration")) {
        return Response.json({ revocation_endpoint: "https://auth.openai.com/test-revoke" });
      }
      if (pathname === "/test-revoke") {
        assert.equal(options.body.get("token"), "test-new-refresh");
        revoked = true;
        return new Response(null, { status: 200 });
      }
      assert.equal(options.headers.Authorization, "Bearer test-new-access");
      if (pathname === "/v1/models") {
        return Response.json({
          models: [
            { slug: "hidden", visibility: "hidden" },
            { slug: "test-model", visibility: "list" },
          ],
        });
      }
      assert.equal(pathname, "/v1/responses");
      assert.deepEqual(JSON.parse(options.body), {
        model: "test-model",
        instructions: "system policy",
        input: [{ role: "user", content: "sample" }],
        store: false,
        stream: true,
      });
      const completed = completionRequests++ < 2;
      return new Response(
        new ReadableStream({
          start(controller) {
            const data =
              'data: {"type":"response.output_text.delta","delta":"test reply"}\r\n\r\n' +
              (completed ? 'data: {"type":"response.completed"}\r\n\r\n' : "");
            const bytes = new TextEncoder().encode(data);
            controller.enqueue(bytes.slice(0, 68));
            controller.enqueue(bytes.slice(68));
            controller.close();
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      );
    },
  });
  const act = (action, from = origin) =>
    connection.route(
      new Request(`${origin}/api/local/chatgpt/${action}`, {
        method: "POST",
        headers: { Origin: from },
      }),
    );
  await assert.rejects(connection.run("", {}), { status: 401 });
  assert.equal((await act("connect", "https://example.test")).status, 403);
  const start = await act("connect");
  assert.equal(start.status, 200);
  const launch = new URL((await start.json()).authorizationUrl);
  assert.equal(launch.origin, "https://auth.openai.com");
  assert.equal(launch.searchParams.get("client_id"), "dynamic_agent_client");
  assert.match(launch.searchParams.get("ext_agent_host_id"), /^urn:uuid:/);
  assert.equal(launch.searchParams.get("redirect_uri"), `${origin}/auth/callback`);
  nonce = launch.searchParams.get("nonce");
  const state = launch.searchParams.get("state");
  const cookie = start.headers.get("Set-Cookie").split(";")[0];
  const callback = (value, headers) =>
    connection.route(
      new Request(`${origin}/auth/callback?state=${value}&code=test-code&client_id=oaiapp_test`, { headers }),
    );
  assert.equal((await callback(state)).status, 400);
  assert.equal((await callback("wrong", { Cookie: cookie })).status, 400);
  assert.equal((await callback(state, { Cookie: cookie })).headers.get("Location"), "/");
  assert.equal((await callback(state, { Cookie: cookie })).status, 400);
  assert.equal(
    createHash("sha256").update(exchange.get("code_verifier")).digest("base64url"),
    launch.searchParams.get("code_challenge"),
  );
  assert.equal(connection.status().connected, true);
  assert.equal(JSON.stringify(connection.status()).includes("test-access"), false);
  const messages = [
    { role: "system", content: "system policy" },
    { role: "user", content: "sample" },
  ];
  assert.deepEqual(await Promise.all([connection.run("", { messages }), connection.run("", { messages })]), [
    { response: "test reply" },
    { response: "test reply" },
  ]);
  assert.equal(refreshes, 1);
  await assert.rejects(connection.run("", { messages }), /before sending complete text/);
  assert.equal((await (await act("disconnect")).json()).connected, false);
  assert.equal(revoked, true);
  assert.equal(record.grant, undefined);
  assert.equal(
    new URL((await (await act("connect")).json()).authorizationUrl).searchParams.get("client_id"),
    "oaiapp_test",
  );
});

test("local ChatGPT requires plan consent in the token grant", async () => {
  const connection = await createLocalChatGPT({
    origin,
    store: {
      async load() {
        return null;
      },
      async save() {},
    },
    verify: async () => ({ sub: "id" }),
    fetcher: async () => Response.json({ scope: "openid profile email" }),
  });
  const start = await connection.route(
    new Request(`${origin}/api/local/chatgpt/connect`, {
      method: "POST",
      headers: { Origin: origin },
    }),
  );
  const state = new URL((await start.json()).authorizationUrl).searchParams.get("state");
  const response = await connection.route(
    new Request(`${origin}/auth/callback?state=${state}&code=example&client_id=oaiapp_example`, {
      headers: { Cookie: start.headers.get("Set-Cookie").split(";")[0] },
    }),
  );
  assert.equal(response.status, 303);
  assert.equal(connection.status().connected, false);
  assert.match(connection.status().notice, /plan usage wasn’t granted/);
});
