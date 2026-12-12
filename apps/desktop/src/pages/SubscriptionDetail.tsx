import { ArrowLeft, Ban, Bell, ExternalLink, Pause, Pencil, Play, RotateCcw, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { USAGE_LEVELS, monthlyCost, nextCharge, type Subscription } from "@subzero/core";
import { ProviderLogo } from "../components/logos";
import { useSubscriptionForm } from "../components/SubscriptionForm";
import { Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Segmented, Skeleton } from "../components/ui";
import { useApp } from "../lib/app-state";
import { useFormat } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { openExternal } from "../lib/platform";
import { navigate } from "../lib/router";
import { STATUS_TONE } from "./Subscriptions";

export function SubscriptionDetail({ id }: { id: string }) {
  const { t } = useI18n();
  const { subscriptions, payments, priceHistory, settings, today, mutate, loading } = useApp();
  const f = useFormat();
  const form = useSubscriptionForm();
  const [confirm, setConfirm] = useState<null | "delete" | "cancel">(null);
  const s = subscriptions.find((x) => x.id === id);
  const subPayments = useMemo(() => payments.filter((p) => p.subscriptionId === id), [payments, id]);
  const prices = useMemo(() => priceHistory.filter((p) => p.subscriptionId === id), [priceHistory, id]);

  if (loading) return <Skeleton className="h-[400px] rounded-2xl" />;
  if (!s) {
    return (
      <Card>
        <EmptyState icon={<X size={22} />} title="404" action={<Button onClick={() => navigate({ page: "subscriptions" })}>{t("common.back")}</Button>} />
      </Card>
    );
  }

  const next = nextCharge(s, today);
  const paid = subPayments.reduce((sum, p) => sum + p.amountCents, 0);
  const update = (patch: Partial<Subscription>, msg?: string) => mutate((p) => p.updateSubscription(s.id, patch), msg);
  const remind = s.remindDays === null ? `${t("form.remindDefault", { days: settings.defaultRemindDays.join(", ") || "–" })}` : s.remindDays.length ? s.remindDays.join(", ") + " d" : t("form.remindNone");

  return (
    <div className="space-y-4">
      <button onClick={() => navigate({ page: "subscriptions" })} className="flex cursor-pointer items-center gap-1.5 text-sm text-subtle hover:text-fg">
        <ArrowLeft size={15} /> {t("nav.subscriptions")}
      </button>

      <Card className="animate-fade-up relative overflow-hidden p-6" glow>
        <div className="pointer-events-none absolute -top-24 right-0 h-56 w-56 rounded-full bg-accent/10 blur-3xl" />
        <div className="flex flex-wrap items-start gap-5">
          <ProviderLogo sub={s} size={64} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-semibold tracking-tight">{s.name}</h2>
              <Badge tone={STATUS_TONE[s.status]}>{t(`status.${s.status}`)}</Badge>
            </div>
            <p className="mt-1 text-sm text-subtle">
              {[s.planName, t(`category.${s.category}`), f.interval(s)].filter(Boolean).join(" · ")}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => form.open(s)}>
                <Pencil size={14} /> {t("common.edit")}
              </Button>
              {s.status === "active" || s.status === "trial" ? (
                <>
                  <Button size="sm" variant="outline" onClick={() => update({ status: "paused" })}>
                    <Pause size={14} /> {t("detail.pause")}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setConfirm("cancel")}>
                    <Ban size={14} /> {t("detail.cancel")}
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="outline" onClick={() => update({ status: "active" })}>
                  {s.status === "paused" ? <Play size={14} /> : <RotateCcw size={14} />} {s.status === "paused" ? t("detail.resume") : t("detail.reactivate")}
                </Button>
              )}
              {(s.cancelUrl || s.website) && (
                <Button size="sm" variant="ghost" onClick={() => openExternal((s.cancelUrl || s.website)!)}>
                  <ExternalLink size={14} /> {s.cancelUrl ? t("detail.cancelLink") : t("form.website")}
                </Button>
              )}
              <Button size="sm" variant="danger" onClick={() => setConfirm("delete")}>
                <Trash2 size={14} /> {t("common.delete")}
              </Button>
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-subtle">{t("detail.price")}</div>
            <div className="tabular text-3xl font-semibold tracking-tight">{f.money(s.amountCents, s.currency)}</div>
            <div className="text-xs text-subtle">{t("detail.monthlyEq", { amount: f.money(monthlyCost(s), s.currency) })}</div>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <dl className="space-y-3 text-sm">
            <Row label={t("subs.next")} value={next ? `${f.date(next)} · ${f.relative(next)}` : "—"} />
            {s.status === "trial" && s.trialEndsOn && <Row label={t("form.trialEnds")} value={f.date(s.trialEndsOn)} />}
            {s.pausedOn && <Row label={t("status.paused")} value={f.date(s.pausedOn)} />}
            {s.cancelledOn && <Row label={t("status.cancelled")} value={f.date(s.cancelledOn)} />}
            <Row label={t("detail.since")} value={f.date(s.anchorDate)} />
            <Row label={t("detail.paidTotal")} value={f.money(paid, s.currency)} />
            <Row label={t("form.priceSource")} value={`${s.priceSource ?? "manual"}${s.priceCheckedOn ? ` · ${f.date(s.priceCheckedOn)}` : ""}`} />
            <Row label={t("detail.notifications")} value={<span className="inline-flex items-center gap-1"><Bell size={12} /> {remind}</span>} />
          </dl>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <div className="mb-2 text-xs font-medium text-muted">{t("detail.usage")}</div>
          <Segmented
            value={s.usage ?? ""}
            onChange={(v) => update({ usage: (v || null) as Subscription["usage"] })}
            options={[...USAGE_LEVELS.map((u) => ({ value: u as string, label: t(`usage.${u}`) })), { value: "", label: t("usage.unrated") }]}
            className="flex-wrap"
          />
          {s.notes && (
            <>
              <div className="mt-5 mb-1 text-xs font-medium text-muted">{t("common.notes")}</div>
              <p className="text-sm whitespace-pre-wrap text-fg/90">{s.notes}</p>
            </>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={t("detail.history")} />
          {subPayments.length === 0 ? (
            <p className="px-5 pb-6 text-sm text-subtle">{t("detail.noPayments")}</p>
          ) : (
            <ul className="max-h-[360px] overflow-y-auto px-2 pb-3">
              {subPayments.map((p) => (
                <li key={p.id} className="group flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-surface-2">
                  <span className="flex-1 text-sm">{f.date(p.dueDate)}</span>
                  <span className="tabular text-sm">{f.money(p.amountCents, p.currency)}</span>
                  <button
                    onClick={() => mutate((x) => x.deletePayment(p.id))}
                    title={t("detail.deletePayment")}
                    aria-label={t("detail.deletePayment")}
                    className="cursor-pointer rounded p-1 text-subtle opacity-0 group-hover:opacity-100 hover:text-danger focus:opacity-100"
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title={t("detail.priceHistory")} />
          <ul className="px-5 pb-5 text-sm">
            {prices.map((p, i) => (
              <li key={p.id} className="flex justify-between border-b border-border py-2 last:border-0">
                <span className="text-muted">{f.date(p.validFrom)}</span>
                <span className="tabular">
                  {f.money(p.amountCents, p.currency)} {i === 0 && <Badge tone="accent">{t("status.active")}</Badge>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t("detail.deleteTitle", { name: s.name })}
        body={t("detail.deleteBody")}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        danger
        onConfirm={async () => {
          const ok = await mutate((p) => p.deleteSubscription(s.id).then(() => true), t("detail.deleted", { name: s.name }));
          if (ok) navigate({ page: "subscriptions" });
        }}
      />
      <ConfirmDialog
        open={confirm === "cancel"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t("detail.cancel")}
        body={`${s.name}: ${t("status.cancelled")} · ${f.date(today)}`}
        confirmLabel={t("common.confirm")}
        cancelLabel={t("common.cancel")}
        onConfirm={() => void update({ status: "cancelled" })}
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-subtle">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}
