import project from "../config/chatgpt-project-instructions.md";
import config from "../config/pearl.json";
import studying from "../modules/studying.md";
import coursework from "../modules/coursework.md";
import scheduling from "../modules/scheduling.md";
import career from "../modules/career.md";
import coverLetter from "../modules/cover-letters.md";
import { createApp } from "./app.js";
import { accessOwner } from "./auth.js";
import { deliverBriefings } from "./briefings.js";
import { sendDueReminders } from "./calendar.js";

export default {
  fetch: createApp({
    authenticate: accessOwner,
    policy: {
      project,
      workflows: { studying, coursework, scheduling, career },
      coverLetter,
      timezone: config.timezone,
    },
  }),
  async scheduled(event, env) {
    const now = new Date(event.scheduledTime);
    await Promise.all([
      deliverBriefings(env.DB, env.BRIEFING_CRON_ENABLED === "true", now),
      sendDueReminders(env, now),
    ]);
  },
};
