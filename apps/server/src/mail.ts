import nodemailer from "nodemailer";
import type { SqlStore } from "@subzero/core";
import type { ServerDb } from "./db";

/** E-mail reminders are optional: enabled only when SMTP_HOST is configured. */
export function createMailer(env: NodeJS.ProcessEnv) {
  if (!env.SMTP_HOST) return null;
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT ?? 587),
    secure: env.SMTP_SECURE === "true",
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
  });
  const from = env.SMTP_FROM ?? "SUBZERO <subzero@localhost>";

  return {
    async sendPending(db: ServerDb, store: SqlStore, userId: string) {
      const settings = await store.getSettings();
      if (!settings.emailNotifications || !settings.email || !settings.notificationsEnabled) return;
      const pending = await db.all<{ id: string; title: string; body: string }>(
        `SELECT id, title, body FROM notifications WHERE user_id = $1 AND emailed_at IS NULL AND created_at > $2 ORDER BY created_at LIMIT 20`,
        // Only fresh reminders: enabling e-mail later must not send a backlog.
        [userId, new Date(Date.now() - 2 * 86_400_000).toISOString()],
      );
      for (const n of pending) {
        // Mark first: a crash after sending must not send the same mail again.
        const claimed = await db.run(`UPDATE notifications SET emailed_at = $1 WHERE id = $2 AND emailed_at IS NULL`, [new Date().toISOString(), n.id]);
        if (!claimed) continue;
        try {
          await transport.sendMail({ from, to: settings.email, subject: n.title, text: `${n.body}\n\n— SUBZERO` });
        } catch (e) {
          console.error("Mail failed:", (e as Error).message);
        }
      }
    },
  };
}
