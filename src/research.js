import { field, HttpError, requireObject } from "./http.js";

const endpoint = "https://api.search.brave.com/res/v1/llm/context";

export function researchTarget(input) {
  const data = requireObject(input);
  const company = field(data.company, "Public company name", 100, true);
  const role = field(data.role, "Public role title", 120, true);
  const domain = field(data.domain, "Company domain", 120, true).toLowerCase();
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(domain)) {
    throw new HttpError(400, "Enter the official company domain without a URL or path.");
  }
  return { company, role, domain };
}

export async function researchCompany(target, key, fetcher = fetch) {
  if (!target) return { status: "not_requested", sources: [] };
  if (!key) return { status: "unconfigured", sources: [] };
  const { company, role, domain } = target;
  const query = [company, "mission goals team work responsibilities", role, `site:${domain}`].join(" ");
  try {
    const response = await fetcher(endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Subscription-Token": key,
      },
      body: JSON.stringify({ q: query, maximum_number_of_urls: 6, maximum_number_of_tokens: 3000 }),
    });
    if (!response.ok) return { status: "unavailable", sources: [] };
    const data = await response.json();
    const sources = [];
    for (const result of Array.isArray(data.grounding?.generic) ? data.grounding.generic : []) {
      if (!result || typeof result.url !== "string" || !Array.isArray(result.snippets)) continue;
      let url;
      try {
        url = new URL(result.url);
      } catch {
        continue;
      }
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        (url.hostname !== domain && !url.hostname.endsWith(`.${domain}`))
      )
        continue;
      const excerpt = result.snippets
        .filter((item) => typeof item === "string")
        .join("\n")
        .trim()
        .slice(0, 2000);
      if (!excerpt) continue;
      sources.push({ url: url.href, title: String(result.title || url.hostname).slice(0, 200), excerpt });
      if (sources.length === 5) break;
    }
    return { status: sources.length ? "found" : "no_official_results", sources };
  } catch {
    return { status: "unavailable", sources: [] };
  }
}

export async function searchPublicJobs(query, key, fetcher = fetch) {
  if (!query) return { status: "not_requested", sources: [] };
  if (!key) return { status: "unconfigured", sources: [] };
  try {
    const response = await fetcher(endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Subscription-Token": key,
      },
      body: JSON.stringify({
        q: `${query} internship jobs employer careers apply`,
        maximum_number_of_urls: 10,
        maximum_number_of_tokens: 4000,
      }),
    });
    if (!response.ok) return { status: "unavailable", sources: [] };
    const data = await response.json();
    const sources = [];
    const seen = new Set();
    for (const result of data.grounding?.generic ?? []) {
      let url;
      try {
        url = new URL(result?.url);
      } catch {
        continue;
      }
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        seen.has(url.href) ||
        !Array.isArray(result.snippets)
      )
        continue;
      const excerpt = result.snippets
        .filter((item) => typeof item === "string")
        .join("\n")
        .trim()
        .slice(0, 1400);
      if (!excerpt) continue;
      seen.add(url.href);
      sources.push({ url: url.href, title: String(result.title || url.hostname).slice(0, 180), excerpt });
      if (sources.length === 8) break;
    }
    return { status: sources.length ? "found" : "no_official_results", sources };
  } catch {
    return { status: "unavailable", sources: [] };
  }
}
