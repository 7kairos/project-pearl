import { answerRequest, suggestMemory } from "./assistant.js";
import { buildBriefing, getBriefingInbox, getBriefingSettings, saveBriefingSettings } from "./briefings.js";
import { HttpError, json, readJson, requireObject } from "./http.js";
import { importRecords, listRecords, removeRecord, updateRecord } from "./records.js";
import {
  addWorkspaceFile,
  createChat,
  createSubject,
  createSubjectFolder,
  deleteChat,
  deleteSubject,
  deleteSubjectFolder,
  getChat,
  listSubjectFolders,
  listSubjects,
  removeWorkspaceFile,
  renameWorkspaceFile,
  requireScope,
  saveTurn,
  scopedContext,
  updateChat,
  updateSubject,
  updateSubjectFolder,
  workspace,
} from "./workspaces.js";
import { readDocument } from "./documents.js";
import { pearlModel } from "./ai.js";
import { forgetMemory, listMemory, memoryForReply, saveMemory } from "./personal-memory.js";
import {
  addEvent,
  calendarBounds,
  deleteEvent,
  emailAvailable,
  eventsFor,
  getEvent,
  recentReminders,
  updateEvent,
} from "./calendar.js";
import { interpretSchedule } from "./calendar-intake.js";
import { forecastFor } from "./weather.js";
import {
  deleteGoogleEvent,
  googleCalendarEvents,
  googleCalendarOverlay,
  googleConnections,
  googleEditableEvent,
  googleTracker,
  saveGoogleEvent,
  writeGoogleTracker,
} from "./google.js";

export function createApp({ authenticate, policy }) {
  return async (request, env) => {
    const url = new URL(request.url);
    // Verify the owner before serving private assets or API responses.
    const owner = await authenticate(request, env);
    if (!owner)
      return new Response("Pearl requires an authorized Cloudflare Access session.", {
        status: 401,
        headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
      });
    if (!url.pathname.startsWith("/api/")) {
      const asset = await env.ASSETS.fetch(request);
      const response = new Response(asset.body, asset);
      response.headers.set("Cache-Control", "private, no-store");
      response.headers.set(
        "Content-Security-Policy",
        "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
      );
      response.headers.set("X-Content-Type-Options", "nosniff");
      response.headers.set("Referrer-Policy", "no-referrer");
      return response;
    }
    const { method } = request;
    const path = url.pathname;
    const cronEnabled = env.BRIEFING_CRON_ENABLED === "true";
    try {
      if (method !== "GET" && request.headers.get("Origin") !== url.origin) {
        throw new HttpError(403, "Requests must come from the Pearl site.");
      }
      if (method === "GET" && path === "/api/status") {
        return json({
          preview: env.PEARL_DEMO === true,
          research: Boolean(env.BRAVE_SEARCH_KEY),
          cronEnabled,
          email: emailAvailable(env),
          google: googleConnections(env),
          ...(!env.PEARL_DEMO && !env.PEARL_LOCAL_PLAN && { model: pearlModel }),
          ...(env.PEARL_LOCAL_PLAN && { localChatGPT: env.PEARL_LOCAL_PLAN.status() }),
        });
      }
      if (method === "GET" && path === "/api/google/tracker") return json(await googleTracker(env));
      if (path === "/api/memory") {
        if (method === "GET") return json(await listMemory(env.DB, owner));
        if (method === "POST") return json(await saveMemory(env.DB, owner, await readJson(request)), 201);
      }
      if (path.startsWith("/api/memory/")) {
        const id = path.slice("/api/memory/".length);
        if (method === "PATCH") return json(await saveMemory(env.DB, owner, await readJson(request), id));
        if (method === "DELETE") {
          await forgetMemory(env.DB, owner, id);
          return json({ removed: true });
        }
      }
      if ((method === "POST" || method === "PUT") && path === "/api/google/tracker") {
        return json(
          await writeGoogleTracker(env, await readJson(request), method),
          method === "POST" ? 201 : 200,
        );
      }
      if (method === "POST" && path === "/api/google/events")
        return json(await saveGoogleEvent(env, undefined, await readJson(request)), 201);
      if (path.startsWith("/api/google/events/")) {
        const id = path.slice("/api/google/events/".length);
        if (method === "GET")
          return json(
            await googleEditableEvent(env, id, url.searchParams.get("timezone") ?? policy.timezone),
          );
        if (method === "PUT") return json(await saveGoogleEvent(env, id, await readJson(request)));
        if (method === "DELETE") {
          const { etag } = requireObject(await readJson(request));
          await deleteGoogleEvent(env, id, etag);
          return json({ removed: true });
        }
      }
      if (path === "/api/subjects") {
        if (method === "GET") return json(await listSubjects(env.DB, owner));
        if (method === "POST") return json(await createSubject(env.DB, owner, await readJson(request)), 201);
      }
      if (path === "/api/subject-folders") {
        if (method === "GET") return json(await listSubjectFolders(env.DB, owner));
        if (method === "POST")
          return json(await createSubjectFolder(env.DB, owner, await readJson(request)), 201);
      }
      if (path.startsWith("/api/subject-folders/")) {
        const id = path.slice("/api/subject-folders/".length);
        if (method === "PATCH")
          return json(await updateSubjectFolder(env.DB, owner, id, await readJson(request)));
        if (method === "DELETE") {
          await deleteSubjectFolder(env.DB, owner, id);
          return json({ removed: true });
        }
      }
      if (path.startsWith("/api/subjects/")) {
        const id = path.slice("/api/subjects/".length);
        if (method === "PATCH") return json(await updateSubject(env.DB, owner, id, await readJson(request)));
        if (method === "DELETE") {
          await deleteSubject(env.DB, owner, id);
          return json({ removed: true });
        }
      }
      if (path.startsWith("/api/workspaces/")) {
        const [, , , scope, resource, id] = path.split("/");
        if (method === "GET" && !resource)
          return json(await workspace(env.DB, owner, scope, url.searchParams.get("lane")));
        if (resource === "files" && scope !== "studying" && method === "POST" && !id) {
          await requireScope(env.DB, owner, scope);
          const file = await readDocument(request);
          const saved = await addWorkspaceFile(env.DB, owner, scope, file.name, file.text);
          return json(saved, saved.duplicate ? 200 : 201);
        }
        if (resource === "files" && scope !== "studying" && method === "PATCH" && id) {
          return json(await renameWorkspaceFile(env.DB, owner, scope, id, await readJson(request)));
        }
        if (resource === "files" && scope !== "studying" && method === "DELETE" && id) {
          await removeWorkspaceFile(env.DB, owner, scope, id);
          return json({ removed: true });
        }
        if (resource === "chats" && method === "POST" && !id) {
          return json(await createChat(env.DB, owner, scope, await readJson(request)), 201);
        }
        if (resource === "chats" && id && method === "GET")
          return json(await getChat(env.DB, owner, scope, id));
        if (resource === "chats" && id && method === "PATCH") {
          return json(await updateChat(env.DB, owner, scope, id, await readJson(request)));
        }
        if (resource === "chats" && id && method === "DELETE") {
          await deleteChat(env.DB, owner, scope, id);
          return json({ removed: true });
        }
        if (resource === "chats" && id && method === "POST") {
          const input = requireObject(await readJson(request));
          const chat = await getChat(env.DB, owner, scope, id);
          if (chat.archived)
            throw new HttpError(409, "this is a previous chat. open the ongoing chat to continue.");
          const question = typeof input.question === "string" ? input.question.trim() : "";
          if (!question || question.length > 6000)
            throw new HttpError(400, "write a question of up to 6,000 characters.");
          const personal = scope === "studying" || scope === "career";
          const remember = personal && /^remember(?:\s+that\s+|:\s*)[“"]?(.+?)[”"]?$/is.exec(question);
          if (remember) {
            await saveMemory(env.DB, owner, { note: remember[1] });
            const result = {
              reply: "saved to your memory. you can edit or remove it from the memory page.",
              sources: [],
            };
            const saved = await saveTurn(env.DB, owner, scope, id, question, result);
            return json({ ...result, title: saved?.title ?? chat.title });
          }
          const memory =
            scope === "studying" ? {} : await scopedContext(env.DB, owner, scope, chat, question);
          if (personal) {
            const notes = await memoryForReply(env.DB, owner, question);
            if (notes.length) memory.personalNotes = notes;
          }
          // Include tracker excerpts only when the user enables them for this message.
          if (scope === "career" && input.includeTracker === true) {
            const { values } = await googleTracker(env);
            const [header, ...rows] = values;
            const terms = question.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? [];
            const matches = rows
              .map((row) => row.join(" | ").slice(0, 420))
              .filter(Boolean)
              .map((text) => {
                const lower = text.toLowerCase();
                return { text, score: terms.filter((term) => lower.includes(term)).length };
              });
            matches.sort((a, b) => b.score - a.score);
            memory.googleTracker = {
              header: header?.join(" | ").slice(0, 420),
              rows: matches.slice(0, 8).map((match) => match.text),
              source: "Google Sheets internship tracker (selected excerpts only)",
            };
          }
          const history = chat.turns.slice(-4).flatMap((turn) => [
            { role: "user", content: turn.question.slice(0, 1200) },
            { role: "assistant", content: turn.answer.slice(0, 1800) },
          ]);
          const reply = answerRequest(
            env,
            owner,
            {
              area: scope === "career" || scope === "studying" ? scope : "coursework",
              question,
              history,
              ...(scope === "career" && {
                listing: input.listing,
                companyNotes: input.companyNotes,
                research: input.research,
                intent: input.intent,
                jobQuery: input.jobQuery,
              }),
            },
            policy,
            new Date(),
            { lane: chat.lane, memory: Object.keys(memory).length ? memory : undefined },
          );
          const suggestion = personal ? suggestMemory(env, question, memory.personalNotes) : null;
          const result = await reply;
          const saved = await saveTurn(env.DB, owner, scope, id, question, result);
          const suggestedNote = await suggestion;
          return json({
            ...result,
            title: saved?.title ?? chat.title,
            ...(suggestedNote && { suggestedNote }),
          });
        }
      }
      if (path === "/api/calendar" && method === "GET") {
        const begin = url.searchParams.get("begin");
        const end = url.searchParams.get("end");
        const timezone = url.searchParams.get("timezone") ?? policy.timezone;
        const events = await eventsFor(env.DB, owner, begin, end, timezone);
        let google = null;
        let overlay = null;
        if (googleConnections(env).calendar || env.GOOGLE_OVERLAY_CALENDAR_ID) {
          const { lower, upper } = calendarBounds(begin, end, timezone);
          if (googleConnections(env).calendar)
            google = googleCalendarEvents(env, lower, upper).catch((error) => ({
              events: [],
              error: error.message,
            }));
          if (env.GOOGLE_SERVICE_ACCOUNT_JSON && env.GOOGLE_OVERLAY_CALENDAR_ID) {
            overlay = googleCalendarOverlay(env, lower, upper).catch((error) => ({
              events: [],
              error: error.message,
            }));
          }
        }
        const [reminders, shared, linked] = await Promise.all([
          recentReminders(env.DB, owner),
          google,
          overlay,
        ]);
        return json({
          events: [...events, ...(shared?.events ?? []), ...(linked?.events ?? [])],
          reminders,
          email: emailAvailable(env),
          googleError:
            shared?.error ??
            (shared?.truncated ? "some google events are outside the current result limit." : ""),
          overlayName: linked?.name || "linked calendar",
          overlayError:
            linked?.error ??
            (linked?.truncated ? "some linked events are outside the current result limit." : ""),
        });
      }
      if (path === "/api/calendar" && method === "POST") {
        return json(await addEvent(env, owner, await readJson(request)), 201);
      }
      if (path === "/api/calendar/draft" && method === "POST") {
        return json(await interpretSchedule(env, owner, await readJson(request)));
      }
      if (path === "/api/calendar/reminders" && method === "GET")
        return json(await recentReminders(env.DB, owner));
      if (path.startsWith("/api/calendar/")) {
        const [, , , id, resource] = path.split("/");
        if (method === "GET" && resource === "weather") {
          return json(await forecastFor(await getEvent(env.DB, owner, id)));
        }
        if (method === "PUT" && !resource)
          return json(await updateEvent(env, owner, id, await readJson(request)));
        if (method === "DELETE" && !resource) {
          await deleteEvent(env.DB, owner, id, await readJson(request));
          return json({ removed: true });
        }
      }
      if (method === "GET" && path === "/api/records") return json(await listRecords(env.DB, owner));
      if (method === "POST" && path === "/api/records") {
        const { records } = requireObject(await readJson(request));
        return json(await importRecords(env.DB, owner, records), 201);
      }
      if (path.startsWith("/api/records/") && (method === "PUT" || method === "DELETE")) {
        const id = path.slice("/api/records/".length);
        const input = await readJson(request);
        if (method === "PUT") return json(await updateRecord(env.DB, owner, id, input));
        await removeRecord(env.DB, owner, id, input);
        return json({ removed: true });
      }
      if (method === "GET" && path === "/api/briefings") {
        const settings = await getBriefingSettings(env.DB, owner, policy.timezone);
        const inbox = await getBriefingInbox(env.DB, owner);
        return json({ settings, inbox, cronEnabled });
      }
      if (method === "POST" && path === "/api/briefings/preview") {
        const settings = await getBriefingSettings(env.DB, owner, policy.timezone);
        return json(buildBriefing(await listRecords(env.DB, owner), settings.timezone));
      }
      if (method === "PUT" && path === "/api/briefings/settings") {
        return json(await saveBriefingSettings(env.DB, owner, await readJson(request), cronEnabled));
      }
      if (method === "POST" && path === "/api/chat") {
        return json(await answerRequest(env, owner, await readJson(request), policy));
      }
      return json({ error: "This route does not exist." }, 404);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      return json({ error: "Pearl could not finish that request. Try again." }, 500);
    }
  };
}
