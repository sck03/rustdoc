import { Temporal } from "temporal-polyfill";
import type { PersonalSave } from "../../api/index.ts";

/** Move civil days in the business zone, preserving seconds, fractions and overnight duration. */
export function movePersonalDate(draft: PersonalSave, day: string, zone: string): PersonalSave {
  if (!draft.startAt) return { ...draft, dueOn: day };
  if (!day) throw new Error("带时刻的安排须保留日期，请先清空开始与结束时刻。");
  const from = Temporal.Instant.from(draft.startAt).toZonedDateTimeISO(zone).toPlainDate();
  const days = from.until(Temporal.PlainDate.from(day), { largestUnit: "days" }).days;
  const next = { ...draft, dueOn: day };
  for (const key of ["startAt", "endAt", "remindAt"] as const) {
    if (draft[key]) next[key] = Temporal.Instant.from(draft[key]).toZonedDateTimeISO(zone).toPlainDateTime()
      .add({ days }).toZonedDateTime(zone, { disambiguation: "reject" }).toInstant().toString();
  }
  return next;
}
