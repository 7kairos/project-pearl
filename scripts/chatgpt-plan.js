import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { HttpError, json } from "../src/http.js";

const issuer = "https://auth.openai.com";
const resource = "https://api.openai.com/v1";
const authorization = `${issuer}/api/accounts/authorize`;
const tokenEndpoint = `${issuer}/api/accounts/oauth/token`;
const callbackPath = "/auth/callback";
const permission = "chatgpt.tokens.use.direct";
const scopes = `openid profile email offline_access resource.invoke ${permission}`;
const cookieName = "pearl_oauth";
const cookie = (value) =>
  `${cookieName}=${value}; HttpOnly; SameSite=Lax; Path=${callbackPath}; Max-Age=${value ? 600 : 0}`;
const keys = createRemoteJWKSet(new URL("/.well-known/jwks.json", issuer));
const accessError = () =>
  new HttpError(401, "connect your chatgpt plan in the local pearl header to use ai.");

function isClientId(value) {
  return typeof value === "string" && /^oaiapp_[A-Za-z0-9_-]+$/.test(value);
}

async function verifyIdentity(token, audience, nonce) {
  const { payload } = await jwtVerify(token, keys, {
    issuer,
    audience,
    algorithms: ["RS256"],
    requiredClaims: ["sub", "exp", "iat", "nonce"],
    clockTolerance: 5,
  });
  if (
    !payload.sub ||
    payload.nonce !== nonce ||
    (payload.azp !== undefined && payload.azp !== audience) ||
    (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== audience)
  )
    throw new Error("invalid identity");
  return payload;
}

function grant(tokens, prior = null) {
  const granted = typeof tokens.scope === "string" ? tokens.scope.split(/\s+/) : (prior?.scopes ?? []);
  if (!granted.includes(permission) || !granted.includes("resource.invoke")) {
    throw new HttpError(
      403,
      "chatgpt plan usage wasn’t granted. choose an eligible chatgpt workspace and allow plan use.",
    );
  }
  const refresh = tokens.refresh_token ?? prior?.refresh;
  if (
    typeof tokens.access_token !== "string" ||
    !tokens.access_token ||
    typeof refresh !== "string" ||
    !refresh ||
    tokens.token_type?.toLowerCase() !== "bearer" ||
    !Number.isFinite(tokens.expires_in) ||
    tokens.expires_in <= 0
  ) {
    throw new HttpError(502, "openai returned an incomplete chatgpt connection. try signing in again.");
  }
  return {
    access: tokens.access_token,
    refresh,
    scopes: granted,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  };
}

async function responseText(response) {
  if (!response.body || !response.headers.get("Content-Type")?.includes("text/event-stream")) {
    throw new HttpError(502, "chatgpt returned an unexpected response.");
  }
  let pending = "";
  let output = "";
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    for (;;) {
      const boundary = /\r?\n\r?\n/.exec(pending);
      if (!boundary) break;
      const eventData = pending
        .slice(0, boundary.index)
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      pending = pending.slice(boundary.index + boundary[0].length);
      if (!eventData || eventData === "[DONE]") continue;
      const event = JSON.parse(eventData);
      if (event.type === "response.output_text.delta" && typeof event.delta === "string")
        output += event.delta;
      if (event.type === "response.completed" && output.trim()) return output;
      if (
        ["response.failed", "response.incomplete", "error"].includes(event.type) ||
        output.length > 100_000
      ) {
        throw new HttpError(502, "chatgpt couldn’t complete the reply. try again.");
      }
    }
    if (pending.length > 2_000_000) break;
  }
  throw new HttpError(502, "chatgpt ended the reply before sending complete text.");
}

export async function createLocalChatGPT({ origin, store, fetcher = fetch, verify = verifyIdentity }) {
  const saved = await store.load();
  let record = saved ?? { host: `urn:uuid:${randomUUID()}` };
  let pending;
  let exchanging = false;
  let refreshing;
  let signingOut = false;
  let model;
  let modelList;
  let notice = "";
  const redirectUri = origin + callbackPath;
  if (!saved) await store.save(record);

  async function save(next) {
    await store.save(next);
    record = next;
  }

  function status() {
    return {
      connected: Boolean(record.grant) && !signingOut,
      email: record.grant ? record.email : "",
      model: model?.display_name ?? "",
      notice,
    };
  }

  async function token(fields) {
    const response = await fetcher(tokenEndpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({ ...fields, resource }),
    });
    if (response.status === 400 || response.status === 401) return null;
    if (!response.ok) throw new HttpError(502, "openai couldn’t complete the chatgpt sign-in. try again.");
    return response.json();
  }

  async function start() {
    if (record.grant) throw new HttpError(409, "your chatgpt plan is already connected.");
    if (exchanging || signingOut) throw new HttpError(409, "wait for the current chatgpt action to finish.");
    const random = () => randomBytes(32).toString("base64url");
    pending = {
      state: random(),
      nonce: random(),
      verifier: random(),
      browser: random(),
      clientId: record.clientId,
      expires: Date.now() + 600_000,
    };
    const url = new URL(authorization);
    url.search = new URLSearchParams({
      client_id: pending.clientId ?? "dynamic_agent_client",
      ...(pending.clientId ? {} : { agent_name_hint: "Pearl" }),
      ext_agent_host_id: record.host,
      response_type: "code",
      redirect_uri: redirectUri,
      scope: scopes,
      resource,
      state: pending.state,
      nonce: pending.nonce,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(pending.verifier).digest("base64url"),
    });
    const response = json({ authorizationUrl: url.href });
    response.headers.set("Set-Cookie", cookie(pending.browser));
    return response;
  }

  async function finish(request, query) {
    const browser = request.headers
      .get("Cookie")
      ?.split(/;\s*/)
      .find((value) => value.startsWith(`${cookieName}=`))
      ?.slice(cookieName.length + 1);
    const attempt = pending;
    if (
      !attempt ||
      attempt.expires < Date.now() ||
      browser !== attempt.browser ||
      query.get("state") !== attempt.state
    ) {
      return new Response(
        "this pearl sign-in expired or could not be verified. go back to pearl and try again.",
        {
          status: 400,
          headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
        },
      );
    }
    pending = undefined;
    exchanging = true;
    try {
      if (query.has("error"))
        throw new HttpError(403, "chatgpt plan access wasn’t approved. you can try again from pearl.");
      const returnedClient = query.get("client_id");
      const clientId = attempt.clientId ?? returnedClient;
      const code = query.get("code");
      if (!isClientId(clientId) || (returnedClient && returnedClient !== clientId) || !code) {
        throw new HttpError(400, "openai didn’t complete the pearl registration. try again.");
      }
      const tokens = await token({
        grant_type: "authorization_code",
        client_id: clientId,
        code,
        code_verifier: attempt.verifier,
        redirect_uri: redirectUri,
      });
      if (!tokens)
        throw new HttpError(401, "the chatgpt sign-in code expired or was declined. start again from pearl.");
      const identity = await verify(tokens.id_token, clientId, attempt.nonce);
      if (record.subject && identity.sub !== record.subject) {
        throw new HttpError(
          403,
          "choose the chatgpt account you previously connected to this copy of pearl.",
        );
      }
      await save({
        host: record.host,
        clientId,
        subject: identity.sub,
        email: identity.email_verified === true && typeof identity.email === "string" ? identity.email : "",
        grant: grant(tokens),
      });
      notice = "your chatgpt plan is connected. eligible ai requests now use your plan.";
    } catch (error) {
      notice =
        error instanceof HttpError ? error.message : "pearl couldn’t verify the chatgpt sign-in. try again.";
    } finally {
      exchanging = false;
    }
    return new Response(null, {
      status: 303,
      headers: {
        Location: "/",
        "Set-Cookie": cookie(""),
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  }

  async function access() {
    if (!record.grant || signingOut) throw accessError();
    if (record.grant.expiresAt > Date.now() + 60_000) return record.grant.access;
    refreshing ??= (async () => {
      const prior = record.grant;
      const tokens = await token({
        grant_type: "refresh_token",
        client_id: record.clientId,
        refresh_token: prior.refresh,
      });
      if (!tokens) {
        const { grant: expired, ...registration } = record;
        await save(registration);
        model = undefined;
        throw accessError();
      }
      await save({ ...record, grant: grant(tokens, prior) });
      return record.grant.access;
    })().finally(() => {
      refreshing = undefined;
    });
    const active = await refreshing;
    if (signingOut) throw accessError();
    return active;
  }

  async function disconnect() {
    if (exchanging || signingOut) throw new HttpError(409, "wait for the current chatgpt action to finish.");
    signingOut = true;
    pending = undefined;
    let revoked = true;
    try {
      await refreshing?.catch(() => {});
      const { grant: active, ...registration } = record;
      if (active) {
        try {
          const config = await fetcher(`${issuer}/.well-known/openid-configuration`, {
            redirect: "error",
            signal: AbortSignal.timeout(8_000),
          });
          if (!config.ok) throw new Error("discovery unavailable");
          const url = new URL((await config.json()).revocation_endpoint);
          if (url.origin !== issuer || url.username || url.password)
            throw new Error("unexpected revocation endpoint");
          const response = await fetcher(url, {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(8_000),
            body: new URLSearchParams({
              token: active.refresh,
              token_type_hint: "refresh_token",
              client_id: record.clientId,
            }),
          });
          revoked = response.ok;
        } catch {
          revoked = false;
        }
        await save(registration);
      }
      model = undefined;
      notice = revoked
        ? "signed out of chatgpt in pearl."
        : "signed out locally. open chatgpt settings to remove pearl’s access there as well.";
    } finally {
      signingOut = false;
    }
    return json(status());
  }

  async function requestModel(path, accessToken, body) {
    const result = await fetcher(resource + path, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      redirect: "error",
      signal: AbortSignal.timeout(body ? 120_000 : 15_000),
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    if (result.status === 401 || result.status === 403) {
      throw new HttpError(
        403,
        "chatgpt declined plan access. check pearl in your chatgpt usage settings or sign out and reconnect.",
      );
    }
    if (result.status === 429)
      throw new HttpError(
        429,
        "chatgpt’s current usage limit was reached. check your usage settings or try again later.",
      );
    if (!result.ok) throw new HttpError(502, "chatgpt couldn’t answer that request. try again.");
    return result;
  }

  return {
    status,
    async route(request) {
      const { pathname, searchParams } = new URL(request.url);
      if (pathname === callbackPath && request.method === "GET") return finish(request, searchParams);
      if (pathname !== "/api/local/chatgpt/connect" && pathname !== "/api/local/chatgpt/disconnect")
        return null;
      if (request.method !== "POST" || request.headers.get("Origin") !== origin) {
        return json({ error: "open pearl on this computer to manage chatgpt sign-in." }, 403);
      }
      try {
        return await (pathname.endsWith("/connect") ? start() : disconnect());
      } catch (error) {
        return json(
          {
            error:
              error instanceof HttpError
                ? error.message
                : "pearl couldn’t update the local chatgpt connection.",
          },
          error instanceof HttpError ? error.status : 502,
        );
      }
    },
    async run(_model, { messages }) {
      const accessToken = await access();
      if (!model) {
        modelList ??= (async () => {
          const result = await requestModel("/models", accessToken);
          const { models } = await result.json();
          const visible = models?.find(
            (item) => item.visibility === "list" && typeof item.slug === "string" && item.slug,
          );
          if (!visible) throw new HttpError(403, "no chatgpt models are available for this connection.");
          return visible;
        })().finally(() => {
          modelList = undefined;
        });
        const selected = await modelList;
        if (!record.grant || signingOut) throw accessError();
        model = selected;
      }
      const [instruction, ...input] = messages;
      const response = await requestModel("/responses", accessToken, {
        model: model.slug,
        instructions: instruction.content,
        input,
        store: false,
        stream: true,
      });
      return { response: await responseText(response) };
    },
  };
}
