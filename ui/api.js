export async function api(path, method = "GET", data, signal) {
  const body =
    data instanceof File
      ? {
          body: data,
          headers: {
            "Content-Type":
              data.type === "text/plain" ? "text/plain; charset=utf-8" : "application/octet-stream",
            "X-Pearl-File-Name": encodeURIComponent(data.name),
            ...(data.type === "text/plain" && { "X-Pearl-Extracted-Text": "1" }),
          },
        }
      : data === undefined
        ? {}
        : {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          };
  let response;
  try {
    response = await fetch(`/api/${path}`, { method, signal, ...body });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("pearl couldn’t connect. try again in a moment.", { cause: error });
  }
  if (!response.headers.get("Content-Type")?.includes("application/json")) {
    if (response.status >= 500)
      throw new Error("pearl’s server couldn’t finish the request. try again in a moment.");
    if (response.status === 413) throw new Error("the server rejected this upload as too large.");
    throw new Error("pearl is unavailable or your session expired. reload and try again.");
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "the request could not be completed.");
  return result;
}

export function webLink(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

export const label = (value) => value?.replaceAll("_", " ") ?? "";
