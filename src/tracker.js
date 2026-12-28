import { field, HttpError, requireObject } from "./http.js";

const knownStatuses = ["To Apply", "Applied", "OA / Screen", "Interviewing", "Offer", "Rejected"];
const aliases = {
  company: ["company", "employer", "organization"],
  role: ["role", "position", "job title"],
  status: ["status", "application status"],
  link: ["job link", "link", "application link", "posting url"],
  location: ["location"],
};

export function trackerData(values) {
  const rows = values.map((row) => row.map((cell) => String(cell).trim()));
  const headerIndex = rows.findIndex((row) =>
    ["company", "role", "status"].every((key) =>
      row.some((cell) => aliases[key].includes(cell.toLowerCase())),
    ),
  );
  if (headerIndex < 0)
    throw new HttpError(422, "the tracker needs company, role, and status column headers.");
  const header = rows[headerIndex];
  const columns = Object.fromEntries(
    Object.entries(aliases).map(([key, labels]) => [
      key,
      header.findIndex((cell) => labels.includes(cell.toLowerCase())),
    ]),
  );
  const listings = rows.slice(headerIndex + 1).flatMap((row, index) => {
    if (!row[columns.company] || !row[columns.role]) return [];
    const entry = Object.fromEntries(
      Object.entries(columns).map(([key, column]) => [key, row[column] ?? ""]),
    );
    return [
      {
        ...entry,
        row: headerIndex + index + 2,
        identity: JSON.stringify([entry.company, entry.role, entry.link, entry.location]),
      },
    ];
  });
  const counts = new Map(knownStatuses.map((status) => [status, 0]));
  for (const item of listings) {
    const status =
      knownStatuses.find((label) => label.toLowerCase() === item.status.toLowerCase()) ??
      (item.status || "no status");
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  const offers = counts.get("Offer");
  const submitted = knownStatuses.slice(1).reduce((sum, item) => sum + counts.get(item), 0);
  return {
    listings,
    columns,
    headerIndex,
    values: [header, ...listings.map((item) => rows[item.row - 1].slice(0, header.length))],
    metrics: {
      total: listings.length,
      offers,
      interviewRate: submitted ? (counts.get("Interviewing") + offers) / submitted : 0,
      statuses: [...counts].map(([status, count]) => ({ status, count })),
    },
    statuses: [...counts.keys()].filter((status) => status !== "no status"),
  };
}

export function columnLetter(index) {
  return String.fromCharCode(65 + index);
}

export function listingInput(data, statuses) {
  const input = requireObject(data);
  const company = field(input.company, "company", 120, true);
  const role = field(input.role, "role", 160, true);
  const status = field(input.status, "status", 100, true);
  if (!statuses.includes(status)) throw new HttpError(400, "choose a status from your tracker.");
  const location = field(input.location, "location", 160);
  const link = field(input.link, "listing link", 1000);
  if (link) {
    try {
      if (!/^https?:$/.test(new URL(link).protocol)) throw new Error();
    } catch {
      throw new HttpError(400, "enter an http or https listing link.");
    }
  }
  return { company, role, status, location, link };
}
