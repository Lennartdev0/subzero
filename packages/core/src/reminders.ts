import { nextCharge } from "./billing";
import { diffDays, type ISODate } from "./dates";
import { formatMoney, localeFor } from "./money";
import type { Language, NotificationKind, Settings, Subscription } from "./types";

export interface DueReminder {
  /** Stable key: the same reminder is never stored or shown twice. */
  key: string;
  subscriptionId: string;
  kind: NotificationKind;
  dueDate: ISODate;
  daysBefore: number;
  title: string;
  body: string;
}

/**
 * Reminders that should exist today. For each upcoming event only the single closest
 * configured offset fires (e.g. offsets 7/3/1 and 2 days left -> the "3 days" reminder),
 * so turning reminders on late never floods the user.
 */
export function dueReminders(subs: Subscription[], settings: Pick<Settings, "notificationsEnabled" | "defaultRemindDays" | "language">, today: ISODate): DueReminder[] {
  if (!settings.notificationsEnabled) return [];
  const out: DueReminder[] = [];
  for (const s of subs) {
    const offsets = s.remindDays ?? settings.defaultRemindDays;
    if (!offsets.length) continue;

    const events: { kind: NotificationKind; date: ISODate }[] = [];
    if (s.status === "trial" && s.trialEndsOn && s.trialEndsOn >= today) events.push({ kind: "trial_end", date: s.trialEndsOn });
    const charge = nextCharge(s, today);
    // A trial whose first charge is the trial end only needs the trial reminder.
    if (charge && !(s.status === "trial" && charge === s.trialEndsOn)) events.push({ kind: "renewal", date: charge });

    for (const e of events) {
      const left = diffDays(today, e.date);
      const offset = offsets.filter((o) => o >= left).sort((a, b) => a - b)[0];
      if (offset === undefined) continue;
      const { title, body } = reminderText(s, e.kind, left, settings.language);
      out.push({ key: `${s.id}:${e.kind}:${e.date}:${offset}`, subscriptionId: s.id, kind: e.kind, dueDate: e.date, daysBefore: offset, title, body });
    }
  }
  return out;
}

export function reminderText(s: Subscription, kind: NotificationKind, daysLeft: number, lang: Language): { title: string; body: string } {
  const amount = formatMoney(s.amountCents, s.currency, localeFor(lang));
  const yearly = s.intervalUnit === "year";
  if (lang === "en") {
    const when = daysLeft <= 0 ? "today" : daysLeft === 1 ? "tomorrow" : `in ${daysLeft} days`;
    if (kind === "trial_end") return { title: `${s.name}: trial ends ${when}`, body: `Your free trial of ${s.name} ends ${when}. Afterwards it costs ${amount}.` };
    return {
      title: `${s.name} renews ${when}`,
      body: yearly ? `Annual renewal: ${s.name} renews ${when} for ${amount}.` : `${s.name} renews ${when} for ${amount}.`,
    };
  }
  const when = daysLeft <= 0 ? "heute" : daysLeft === 1 ? "morgen" : `in ${daysLeft} Tagen`;
  if (kind === "trial_end") return { title: `${s.name}: Testphase endet ${when}`, body: `Deine kostenlose Testphase von ${s.name} endet ${when}. Danach kostet es ${amount}.` };
  return {
    title: `${s.name} verlängert sich ${when}`,
    body: yearly ? `Jährliche Verlängerung: ${s.name} wird ${when} für ${amount} verlängert.` : `${s.name} wird ${when} für ${amount} verlängert.`,
  };
}
