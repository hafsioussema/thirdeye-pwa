"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import type { z } from "zod";
import { fieldErrors } from "@/lib/client/field-errors";

// Every form of the module checks what it sends with the API's own zod schema (src/lib/logistics/*schemas.ts) before
// sending it: the same rules on the phone and on the server, and the browser's own checks are off (`noValidate`). A
// problem shows under its field, in words, and the first field in error takes the focus.

export type Problem = { key: "required" | "tooShort" | "tooLong" | "min" | "max" | "format" | "pickOne" | "datesOrder" | "invalid"; values?: Record<string, number> };

const at = (body: unknown, path: PropertyKey[]) => path.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<PropertyKey, unknown>)[k] : undefined), body);
const isEmpty = (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

/** One problem per field (the first segment of the issue's path), the first one found. Pure. */
export function problemsOf(issues: readonly z.core.$ZodIssue[], body: unknown): Map<string, Problem> {
  const out = new Map<string, Problem>();
  for (const i of issues) {
    const field = String(i.path[0] ?? "_form");
    if (out.has(field)) continue;
    const empty = isEmpty(at(body, i.path));
    let p: Problem = { key: "invalid" };
    if (i.code === "too_small") {
      const min = Number(i.minimum);
      p = i.origin === "array" ? { key: "pickOne" } : i.origin === "string" ? (min <= 1 ? { key: "required" } : { key: "tooShort", values: { min } }) : { key: "min", values: { min } };
    } else if (i.code === "too_big") {
      const max = Number(i.maximum);
      p = i.origin === "string" ? { key: "tooLong", values: { max } } : i.origin === "number" ? { key: "max", values: { max } } : { key: "invalid" };
    } else if (empty) {
      p = { key: "required" };
    } else if (i.code === "invalid_format") {
      p = { key: "format" };
    } else if (i.code === "custom" && i.path.at(-1) === "to") {
      p = { key: "datesOrder" };
    }
    out.set(field, p);
  }
  return out;
}

/**
 * The checks of one form: `check(schema, body, form)` gives the parsed body, or null with the problems shown (and the
 * focus on the first field in error); `error(field)` is the text to show under a field; `fromServer` shows the fields a
 * 400 named. A form-specific text can replace the generic one: `error("ean", t("eanError"))`.
 */
export function useChecks() {
  const t = useTranslations("App.logistics.validation");
  const [problems, setProblems] = React.useState<Map<string, Problem>>(new Map());

  const check = React.useCallback(<S extends z.ZodType>(schema: S, body: unknown, form?: HTMLElement | null): z.output<S> | null => {
    const r = schema.safeParse(body);
    setProblems(r.success ? new Map() : problemsOf(r.error.issues, body));
    if (!r.success) requestAnimationFrame(() => form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
    return r.success ? r.data : null;
  }, []);

  return {
    check,
    error: (field: string, own?: string) => {
      const p = problems.get(field);
      return p ? (own ?? t(p.key, p.values)) : undefined;
    },
    has: (field: string) => problems.has(field),
    fromServer: (data: unknown) => setProblems(new Map([...fieldErrors(data)].map((f) => [f, { key: "invalid" as const }]))),
    clear: () => setProblems(new Map()),
  };
}

/** The text under a field that is not a <Field>: tie it with `aria-describedby={id}` and `aria-invalid` on the input. */
export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <span id={id} role="alert" className="text-sm font-medium text-danger">{message}</span> : null;
}
