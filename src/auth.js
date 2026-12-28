import { createRemoteJWKSet, jwtVerify } from "jose";

const keySets = new Map();

export async function accessOwner(request, env) {
  const team = env.ACCESS_TEAM;
  const audience = env.ACCESS_AUD;
  const owner = env.ACCESS_OWNER_EMAIL?.trim().toLowerCase();
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!team || !/^[a-z0-9-]+$/.test(team) || !audience || !owner || !token) return null;
  const issuer = `https://${team}.cloudflareaccess.com`;
  if (!keySets.has(issuer)) {
    keySets.set(issuer, createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer)));
  }
  return verifyAccessOwner(token, { issuer, audience, owner }, keySets.get(issuer));
}

export async function verifyAccessOwner(token, { issuer, audience, owner }, keys) {
  try {
    // Bind the verified identity to this Access application and its configured owner.
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "iat", "sub"],
    });
    return typeof payload.sub === "string" &&
      payload.sub &&
      typeof payload.email === "string" &&
      payload.email.toLowerCase() === owner
      ? payload.sub
      : null;
  } catch {
    return null;
  }
}
