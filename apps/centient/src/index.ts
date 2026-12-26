// Worker entry: HTTP requests go to the app; the crons (src/cron.ts) post installment interest, send bill reminders and
// forget old tickets once a day, and clear skipped notifications every 3 hours. Static files are served by Workers
// assets before this runs.
// In dev, `GET /cdn-cgi/local/scheduled?time=<ms>` runs the daily cron as of that moment (Miniflare, via the Vite
// plugin); add `&cron=0+*/3+*+*+*` for the other.
import { app } from './app';
import type { Env } from './context';
import { CLEAR_SKIPPED, clearSkipped, forgetTickets, postInterest, remindDue } from './cron';

export default {
  fetch: app.fetch,
  scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const now = event.scheduledTime;
    if (event.cron === CLEAR_SKIPPED) return ctx.waitUntil(clearSkipped(env, now));
    ctx.waitUntil(postInterest(env, now).then(() => remindDue(env, now)));
    ctx.waitUntil(forgetTickets(env, now));
  },
};
