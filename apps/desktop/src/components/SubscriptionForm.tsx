import { zodResolver } from "@hookform/resolvers/zod";
import { ImagePlus, Search, Sparkles } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  CATEGORIES,
  INTERVAL_PRESETS,
  STATUSES,
  USAGE_LEVELS,
  getProvider,
  isISODate,
  parseMoney,
  searchProviders,
  type IntervalUnit,
  type Provider,
  type Subscription,
  type SubscriptionInput,
} from "@subzero/core";
import { useApp } from "../lib/app-state";
import { useI18n } from "../lib/i18n";
import { pickImageDataUrl } from "../lib/platform";
import { ProviderLogo } from "./logos";
import { Button, cn, Dialog, Field, Input, Select } from "./ui";

type Preset = keyof typeof INTERVAL_PRESETS | "custom";

const formSchema = z
  .object({
    providerId: z.string().nullable(),
    name: z.string().trim().min(1).max(120),
    planName: z.string().max(120),
    price: z.string().refine((v) => parseMoney(v) !== null),
    currency: z.string().regex(/^[A-Z]{3}$/),
    preset: z.enum(["weekly", "monthly", "quarterly", "halfyearly", "yearly", "custom"]),
    customCount: z.coerce.number().int().min(1).max(120),
    customUnit: z.enum(["day", "week", "month", "year"]),
    anchorDate: z.string().refine(isISODate),
    category: z.enum(CATEGORIES),
    status: z.enum(STATUSES),
    trialEndsOn: z.string(),
    usage: z.string(),
    remindMode: z.enum(["default", "none", "custom"]),
    remindCustom: z.string(),
    notes: z.string().max(5000),
    website: z.string().max(500).refine((v) => !v || /^https?:\/\//i.test(v)),
    cancelUrl: z.string().max(500).refine((v) => !v || /^https?:\/\//i.test(v)),
    priceSource: z.string().max(300),
    priceFrom: z.string(),
  })
  .refine((v) => v.status !== "trial" || isISODate(v.trialEndsOn), { path: ["trialEndsOn"] })
  .refine((v) => v.remindMode !== "custom" || parseDays(v.remindCustom) !== null, { path: ["remindCustom"] });
type FormValues = z.input<typeof formSchema>;

function parseDays(s: string): number[] | null {
  const parts = s.split(/[,;\s]+/).filter(Boolean);
  if (!parts.length || parts.length > 10) return null;
  const nums = parts.map(Number);
  return nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 365) ? [...new Set(nums)].sort((a, b) => b - a) : null;
}

function presetOf(unit: IntervalUnit, count: number): Preset {
  return (Object.entries(INTERVAL_PRESETS).find(([, p]) => p.unit === unit && p.count === count)?.[0] as Preset) ?? "custom";
}

const FormCtx = createContext<{ open: (sub?: Subscription, providerId?: string) => void }>({ open: () => undefined });
export const useSubscriptionForm = () => useContext(FormCtx);

export function SubscriptionFormProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; sub?: Subscription; providerId?: string; key: number }>({ open: false, key: 0 });
  const value = useMemo(() => ({ open: (sub?: Subscription, providerId?: string) => setState((s) => ({ open: true, sub, providerId, key: s.key + 1 })) }), []);
  return (
    <FormCtx.Provider value={value}>
      {children}
      <SubscriptionDialog key={state.key} open={state.open} sub={state.sub} initialProvider={state.providerId} onOpenChange={(o) => setState((s) => ({ ...s, open: o }))} />
    </FormCtx.Provider>
  );
}

function SubscriptionDialog({ open, onOpenChange, sub, initialProvider }: { open: boolean; onOpenChange: (o: boolean) => void; sub?: Subscription; initialProvider?: string }) {
  const { t, locale } = useI18n();
  const { mutate, settings, today } = useApp();
  const [step, setStep] = useState<"search" | "details">(sub || initialProvider ? "details" : "search");
  const [query, setQuery] = useState("");
  const [logo, setLogo] = useState<string | null>(sub?.logo ?? null);
  const results = useMemo(() => searchProviders(query, 8), [query]);

  const defaults = (p?: Provider): FormValues => ({
    providerId: sub?.providerId ?? p?.id ?? null,
    name: sub?.name ?? p?.name ?? query.trim(),
    planName: sub?.planName ?? "",
    price: sub ? (sub.amountCents / 100).toLocaleString(locale, { minimumFractionDigits: 2 }) : "",
    currency: sub?.currency ?? settings.currency,
    preset: sub ? presetOf(sub.intervalUnit, sub.intervalCount) : "monthly",
    customCount: sub?.intervalCount ?? 1,
    customUnit: sub?.intervalUnit ?? "month",
    anchorDate: sub?.anchorDate ?? today,
    category: sub?.category ?? p?.category ?? "other",
    status: sub?.status ?? "active",
    trialEndsOn: sub?.trialEndsOn ?? "",
    usage: sub?.usage ?? "",
    remindMode: !sub || sub.remindDays === null ? "default" : sub.remindDays.length === 0 ? "none" : "custom",
    remindCustom: sub?.remindDays?.join(", ") ?? "",
    notes: sub?.notes ?? "",
    website: sub?.website ?? p?.website ?? "",
    cancelUrl: sub?.cancelUrl ?? p?.cancelUrl ?? "",
    priceSource: sub?.priceSource ?? "",
    priceFrom: today,
  });

  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: defaults(getProvider(initialProvider)) });
  const { register, handleSubmit, watch, reset, setValue, formState } = form;
  const provider = getProvider(watch("providerId"));
  const preset = watch("preset");
  const status = watch("status");
  const remindMode = watch("remindMode");
  const priceChanged = sub && parseMoney(watch("price")) !== sub.amountCents;

  useEffect(() => {
    if (status === "trial" && !watch("trialEndsOn")) setValue("trialEndsOn", watch("anchorDate"));
  }, [status, setValue, watch]);

  const choose = (p?: Provider) => {
    reset(defaults(p));
    setLogo(null);
    setStep("details");
  };

  const onSubmit = handleSubmit(async (v) => {
    const parsed = formSchema.parse(v);
    const interval = parsed.preset === "custom" ? { unit: parsed.customUnit, count: parsed.customCount } : INTERVAL_PRESETS[parsed.preset];
    const input: SubscriptionInput = {
      providerId: parsed.providerId,
      name: parsed.name,
      planName: parsed.planName || null,
      amountCents: parseMoney(parsed.price)!,
      currency: parsed.currency,
      intervalUnit: interval.unit,
      intervalCount: interval.count,
      anchorDate: parsed.anchorDate,
      category: parsed.category,
      status: parsed.status,
      trialEndsOn: parsed.status === "trial" ? parsed.trialEndsOn : null,
      usage: (parsed.usage || null) as SubscriptionInput["usage"],
      remindDays: parsed.remindMode === "default" ? null : parsed.remindMode === "none" ? [] : parseDays(parsed.remindCustom),
      notes: parsed.notes || null,
      website: parsed.website || null,
      cancelUrl: parsed.cancelUrl || null,
      logo,
      priceSource: parsed.priceSource || "manual",
      priceCheckedOn: sub && !priceChanged ? sub.priceCheckedOn : today,
    };
    const ok = sub
      ? await mutate((p) => p.updateSubscription(sub.id, input, { priceValidFrom: isISODate(parsed.priceFrom) ? parsed.priceFrom : today }), t("form.updated", { name: input.name }))
      : await mutate((p) => p.createSubscription(input), t("form.created", { name: input.name }));
    if (ok) onOpenChange(false);
  });

  const err = (k: keyof FormValues) => (formState.errors[k] ? (k === "price" ? t("form.invalidPrice") : t("form.required")) : undefined);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={sub ? t("form.editTitle") : t("form.addTitle")} wide>
      {step === "search" ? (
        <div>
          <div className="relative">
            <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-subtle" />
            <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("form.providerPlaceholder")} className="pl-9" aria-label={t("form.provider")} />
          </div>
          <div className="mt-3 grid gap-1">
            {results.map((p) => (
              <button key={p.id} type="button" onClick={() => choose(p)} className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-surface-2">
                <ProviderLogo providerId={p.id} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{p.name}</div>
                  <div className="text-xs text-subtle">
                    {t(`category.${p.category}`)}
                    {p.plans.length ? ` · ${p.plans.map((x) => x.name).slice(0, 3).join(", ")}` : ""}
                  </div>
                </div>
              </button>
            ))}
            <button type="button" onClick={() => choose()} className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border-strong px-3 py-2.5 text-left text-sm text-muted transition-colors hover:border-accent/50 hover:text-fg">
              <span className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] bg-surface-3 text-accent">
                <Sparkles size={16} />
              </span>
              {t("form.custom", { name: query.trim() || "…" })}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-5">
          <div className="flex items-center gap-4">
            <ProviderLogo sub={{ providerId: watch("providerId"), name: watch("name") || "?", logo, color: null }} size={52} />
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={async () => setLogo((await pickImageDataUrl()) ?? logo)}>
                <ImagePlus size={14} /> {t("form.logoPick")}
              </Button>
              {logo && (
                <Button type="button" size="sm" variant="ghost" onClick={() => setLogo(null)}>
                  {t("form.logoRemove")}
                </Button>
              )}
              {!sub && (
                <Button type="button" size="sm" variant="ghost" onClick={() => setStep("search")}>
                  <Search size={14} /> {t("form.provider")}
                </Button>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("form.name")} error={err("name")}>
              <Input {...register("name")} />
            </Field>
            <Field label={t("form.plan")}>
              {provider?.plans.length ? (
                <Select {...register("planName")}>
                  <option value="">{t("form.planNone")}</option>
                  {provider.plans.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input {...register("planName")} />
              )}
            </Field>
            <Field label={t("form.price")} error={err("price")}>
              <div className="flex gap-2">
                <Input {...register("price")} inputMode="decimal" placeholder="0,00" className="tabular min-w-0 flex-1" />
                <Select {...register("currency")} className="w-24 shrink-0">
                  {["EUR", "USD", "GBP", "CHF", "PLN", "SEK", "DKK", "NOK", "CZK"].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              </div>
            </Field>
            <Field label={t("form.interval")}>
              <Select {...register("preset")}>
                {(["weekly", "monthly", "quarterly", "halfyearly", "yearly", "custom"] as const).map((p) => (
                  <option key={p} value={p}>
                    {t(`interval.${p}`)}
                  </option>
                ))}
              </Select>
            </Field>
            {preset === "custom" && (
              <Field label={t("form.every")} className="sm:col-span-2">
                <div className="flex gap-2">
                  <Input type="number" min={1} max={120} {...register("customCount")} className="w-24" />
                  <Select {...register("customUnit")}>
                    {(["day", "week", "month", "year"] as const).map((u) => (
                      <option key={u} value={u}>
                        {t(`unit.${u}`)}
                      </option>
                    ))}
                  </Select>
                </div>
              </Field>
            )}
            {provider && !sub && <p className="text-xs text-subtle sm:col-span-2">{t("form.noCatalogPrice")}</p>}
            {priceChanged && (
              <Field label={t("form.priceFrom")} className="sm:col-span-2">
                <Input type="date" {...register("priceFrom")} />
              </Field>
            )}
            <Field label={t("form.firstCharge")} hint={t("form.firstChargeHint")} error={err("anchorDate")}>
              <Input type="date" {...register("anchorDate")} />
            </Field>
            <Field label={t("form.category")}>
              <Select {...register("category")}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t(`category.${c}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("form.status")}>
              <Select {...register("status")}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`status.${s}`)}
                  </option>
                ))}
              </Select>
            </Field>
            {status === "trial" ? (
              <Field label={t("form.trialEnds")} error={err("trialEndsOn")}>
                <Input type="date" {...register("trialEndsOn")} />
              </Field>
            ) : (
              <Field label={t("form.usage")}>
                <Select {...register("usage")}>
                  <option value="">{t("usage.unrated")}</option>
                  {USAGE_LEVELS.map((u) => (
                    <option key={u} value={u}>
                      {t(`usage.${u}`)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label={t("form.reminders")} error={err("remindCustom")} hint={remindMode === "custom" ? t("form.remindCustomHint") : undefined}>
              <div className="flex gap-2">
                <Select {...register("remindMode")}>
                  <option value="default">{t("form.remindDefault", { days: settings.defaultRemindDays.join(", ") || "–" })}</option>
                  <option value="none">{t("form.remindNone")}</option>
                  <option value="custom">{t("form.remindCustom")}</option>
                </Select>
                {remindMode === "custom" && <Input {...register("remindCustom")} placeholder="7, 3, 1" className="w-32 shrink-0" />}
              </div>
            </Field>
            {status === "trial" && (
              <Field label={t("form.usage")}>
                <Select {...register("usage")}>
                  <option value="">{t("usage.unrated")}</option>
                  {USAGE_LEVELS.map((u) => (
                    <option key={u} value={u}>
                      {t(`usage.${u}`)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label={t("form.priceSource")} hint={t("form.priceSourceHint")}>
              <Input {...register("priceSource")} placeholder="manual" />
            </Field>
            <Field label={t("form.website")} error={err("website")}>
              <Input {...register("website")} placeholder="https://" />
            </Field>
            <Field label={t("form.cancelUrl")} error={err("cancelUrl")} className="sm:col-span-2">
              <Input {...register("cancelUrl")} placeholder="https://" />
            </Field>
            <Field label={t("common.notes")} className="sm:col-span-2">
              <textarea
                {...register("notes")}
                rows={3}
                className={cn("w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm focus:border-accent/60 focus:ring-2 focus:ring-accent/20 focus:outline-none")}
              />
            </Field>
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" variant="primary" disabled={formState.isSubmitting}>
              {t("common.save")}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
