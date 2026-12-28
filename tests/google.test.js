import assert from "node:assert/strict";
import test from "node:test";
import { exportPKCS8, generateKeyPair, jwtVerify } from "jose";
import {
  deleteGoogleEvent,
  googleCalendarEvents,
  googleCalendarOverlay,
  googleConnections,
  googleTracker,
  saveGoogleEvent,
  writeGoogleTracker,
} from "../src/google.js";
import { trackerData } from "../src/tracker.js";

test("google connections use separate read-only scopes and fixed shared resources", async () => {
  const { privateKey, publicKey } = await generateKeyPair("RS256", { extractable: true });
  const env = {
    GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      type: "service_account",
      client_email: "pearl@example.test",
      private_key: await exportPKCS8(privateKey),
    }),
    GOOGLE_CALENDAR_ID: "calendar@example.test",
    GOOGLE_TRACKER_ID: "synthetic_tracker_id",
    GOOGLE_TRACKER_TAB: "Taylor's tracker",
  };
  const scopes = [];
  async function googleFetch(input, options) {
    const url = new URL(input);
    if (url.hostname === "oauth2.googleapis.com") {
      const { payload } = await jwtVerify(options.body.get("assertion"), publicKey, {
        issuer: "pearl@example.test",
        audience: "https://oauth2.googleapis.com/token",
        algorithms: ["RS256"],
      });
      assert.equal(options.method, "POST");
      assert.equal(options.redirect, "manual");
      assert.equal(payload.sub, undefined);
      scopes.push(payload.scope);
      return Response.json({ access_token: "synthetic-token", expires_in: 3600 });
    }
    assert.equal(options.method, undefined);
    assert.equal(options.headers.Authorization, "Bearer synthetic-token");
    if (url.hostname === "www.googleapis.com") {
      assert.match(decodeURIComponent(url.pathname), /\/calendar@example\.test\/events$/);
      assert.equal(url.searchParams.get("singleEvents"), "true");
      assert.equal(
        url.searchParams.get("fields"),
        "nextPageToken,summary,items(id,summary,start,end,status)",
      );
      return Response.json({
        items: [
          {
            id: "1",
            start: { date: "2027-01-12" },
            end: { date: "2027-01-13" },
            description: "omit private notes",
          },
          {
            id: "2",
            summary: "class",
            start: { dateTime: "2027-01-12T10:00:00-08:00" },
            end: { dateTime: "2027-01-12T11:00:00-08:00" },
          },
          { id: "3", status: "cancelled", start: { date: "2027-01-12" }, end: { date: "2027-01-13" } },
        ],
      });
    }
    assert.equal(url.hostname, "sheets.googleapis.com");
    assert.equal(
      decodeURIComponent(url.pathname),
      "/v4/spreadsheets/synthetic_tracker_id/values/'Taylor''s tracker'!A1:Z2001",
    );
    return Response.json({
      values: [
        ["Employer", "Role", "Status"],
        ["Example Studio", "Design intern", "Applied"],
      ],
    });
  }
  assert.deepEqual(googleConnections(env), { calendar: true, calendarWrite: false, tracker: true });
  const result = await googleCalendarEvents(env, "2027-01-01T08:00:00Z", "2027-02-01T08:00:00Z", googleFetch);
  assert.deepEqual(result.events, [
    {
      id: "google-1",
      source: "google",
      title: "busy",
      startDate: "2027-01-12",
      endDateExclusive: "2027-01-13",
    },
    {
      id: "google-2",
      source: "google",
      title: "class",
      startAt: "2027-01-12T18:00:00.000Z",
      endAt: "2027-01-12T19:00:00.000Z",
    },
  ]);
  assert.deepEqual((await googleTracker(env, googleFetch)).values, [
    ["Employer", "Role", "Status"],
    ["Example Studio", "Design intern", "Applied"],
  ]);
  assert.deepEqual(scopes, [
    "https://www.googleapis.com/auth/calendar.events.readonly",
    "https://www.googleapis.com/auth/spreadsheets.readonly",
  ]);
  await assert.rejects(
    googleTracker(env, async () => new Response("private provider diagnostics", { status: 403 })),
    (error) => error.status === 502 && !error.message.includes("private provider diagnostics"),
  );
});

test("google calendar saves only to the configured calendar with idempotent creates and checked edits", async () => {
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  const env = {
    GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      type: "service_account",
      client_email: "pearl@example.test",
      private_key: await exportPKCS8(privateKey),
    }),
    GOOGLE_CALENDAR_ID: "calendar@example.test",
    GOOGLE_CALENDAR_WRITE_ENABLED: "true",
  };
  const input = {
    title: "test appointment",
    startLocal: "2027-01-12T10:00",
    timezone: "America/Los_Angeles",
    requestId: "a".repeat(32),
  };
  let saved;
  const fetcher = async (url, options) => {
    if (new URL(url).hostname === "oauth2.googleapis.com")
      return Response.json({ access_token: "test", expires_in: 3600 });
    assert.match(decodeURIComponent(url.pathname), /\/calendar@example\.test\/events/);
    assert.equal(options.redirect, "manual");
    if (options.method === "POST") {
      assert.equal(url.searchParams.get("sendUpdates"), "none");
      if (saved) return new Response(null, { status: 409 });
      saved = JSON.parse(options.body);
      assert.equal(saved.id, `pearl${input.requestId}`);
      assert.equal(saved.end.dateTime, "2027-01-12T19:00:00.000Z");
      return Response.json(saved);
    }
    if (options.method === "PATCH") {
      assert.equal(options.headers["If-Match"], '"prior-version"');
      assert.deepEqual(JSON.parse(options.body), { summary: "updated title" });
      return new Response(null, { status: 412 });
    }
    return Response.json(saved);
  };
  assert.equal((await saveGoogleEvent(env, undefined, input, fetcher)).title, input.title);
  assert.equal((await saveGoogleEvent(env, undefined, input, fetcher)).id, `google-${saved.id}`);
  await assert.rejects(saveGoogleEvent(env, undefined, { ...input, title: "different title" }, fetcher), {
    status: 409,
  });
  await assert.rejects(
    saveGoogleEvent(
      env,
      saved.id,
      { ...input, title: "updated title", fields: ["title"], etag: '"prior-version"' },
      fetcher,
    ),
    { status: 412 },
  );
});

test("tracker edits use the discovered header row and update only the selected status cell", async () => {
  const rows = [
    [],
    ["", "Tracker"],
    ["", "TOTAL APPLICATIONS", "", "Status"],
    [],
    [
      "",
      "Company",
      "Role",
      "Location",
      "Resume",
      "Type",
      "Status",
      "Deadline",
      "Days Left",
      "Date Applied",
      "Job Link",
      "Notes",
    ],
    ["", "Example", "Design intern", "Troy", "", "", "Applied", "", "", "", "https://example.test/design"],
    ["", "Another", "Software intern", "", "", "", "Interviewing"],
    ["", "Future", "Intern", "", "", "", "To Apply"],
  ];
  const parsed = trackerData(rows);
  assert.equal(parsed.metrics.total, 3);
  assert.equal(parsed.metrics.interviewRate, 0.5);
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  const env = {
    GOOGLE_TRACKER_ID: "synthetic_tracker_id",
    GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      type: "service_account",
      client_email: "pearl@example.test",
      private_key: await exportPKCS8(privateKey),
    }),
  };
  const mutations = [];
  async function fetcher(url, options) {
    if (new URL(url).hostname === "oauth2.googleapis.com")
      return Response.json({ access_token: "test", expires_in: 3600 });
    if (!options.method) return Response.json({ range: "'Internship Tracker'!A1:Z2001", values: rows });
    mutations.push({
      range: decodeURIComponent(url.pathname),
      method: options.method,
      raw: url.searchParams.get("valueInputOption"),
      values: JSON.parse(options.body).values,
    });
    return Response.json({ updatedRange: "test" });
  }
  await writeGoogleTracker(
    env,
    { company: "New", role: "Design intern", status: "To Apply", link: "https://example.test/new" },
    "POST",
    fetcher,
  );
  assert.match(mutations[0].range, /'Internship Tracker'!B5:B:append$/);
  assert.deepEqual(mutations[0].values, [
    ["New", "Design intern", null, null, null, "To Apply", null, null, null, "https://example.test/new"],
  ]);
  const input = { identity: parsed.listings[0].identity, previousStatus: "Applied", status: "Offer" };
  await writeGoogleTracker(env, input, "PUT", fetcher);
  assert.match(mutations[1].range, /'Internship Tracker'!G6$/);
  assert.deepEqual(mutations[1].values, [["Offer"]]);
  assert.equal(mutations[1].raw, "RAW");
  await assert.rejects(writeGoogleTracker(env, { ...input, previousStatus: "To Apply" }, "PUT", fetcher), {
    status: 409,
  });
  assert.equal(mutations.length, 2);
});

test("linked events are read from their own calendar and Google deletion targets only the primary calendar", async () => {
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  const env = {
    GOOGLE_CALENDAR_ID: "primary@example.test",
    GOOGLE_OVERLAY_CALENDAR_ID: "linked@example.test",
    GOOGLE_CALENDAR_WRITE_ENABLED: "true",
    GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      type: "service_account",
      client_email: "pearl@example.test",
      private_key: await exportPKCS8(privateKey),
    }),
  };
  const calls = [];
  const fetcher = async (url, options) => {
    if (new URL(url).hostname === "oauth2.googleapis.com")
      return Response.json({ access_token: "test", expires_in: 3600 });
    calls.push({ path: decodeURIComponent(url.pathname), options });
    if (options.method === "DELETE") return new Response(null, { status: 204 });
    return Response.json({
      summary: "Linked school calendar",
      items: [
        { id: "event1", summary: "example", start: { date: "2027-02-01" }, end: { date: "2027-02-02" } },
      ],
    });
  };
  const overlay = await googleCalendarOverlay(env, "2027-02-01T00:00:00Z", "2027-03-01T00:00:00Z", fetcher);
  assert.equal(overlay.events[0].id, "overlay-event1");
  assert.equal(overlay.name, "Linked school calendar");
  assert.match(calls[0].path, /\/linked@example\.test\/events$/);
  await deleteGoogleEvent(env, "event1", '"version"', fetcher);
  assert.match(calls[1].path, /\/primary@example\.test\/events\/event1$/);
  assert.equal(calls[1].options.headers["If-Match"], '"version"');
  await assert.rejects(deleteGoogleEvent(env, "event1", "*", fetcher), { status: 409 });
  assert.equal(calls.length, 2);
});
