/**
 * Station-local clocks on the Amtrak map feed.
 *
 * Fleet times are wall clocks such as `11/29/2026 23:02:00`. The `tz` letter
 * selects the zone. Arizona stations are `America/Phoenix` even when the feed
 * labels them `M`, which is the quirk recorded in Amtrak-GTFS-RT.
 */

import { AmtrakError } from "./errors.js";

/**
 * A local time plus the IANA zone it belongs to.
 */
export interface TimePoint {
  /**
   * ISO-8601 local time with a numeric offset, such as `2026-11-29T23:02:00-05:00`.
   */
  local: string;

  /**
   * IANA zone, such as `America/New_York`.
   */
  timeZone: string;
}

const ZONES: Record<string, string> = {
  E: "America/New_York",
  C: "America/Chicago",
  M: "America/Denver",
  P: "America/Los_Angeles",
};

/**
 * Stations the feed marks `M` that stay on Mountain Standard Time all year.
 * Recorded by Amtrak-GTFS-RT's track selector.
 */
const ARIZONA = new Set(["BEN", "FLG", "KNG", "MRC", "TUS", "WLO", "WMJ", "YUM"]);

const WALL = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})(?:\s*([AP]M))?$/i;

/**
 * IANA zone for a fleet stop.
 *
 * @param letter - `E`, `C`, `M`, or `P`. Anything else falls back to Eastern.
 * @param code - Station code, used for the Arizona exception.
 * @returns An IANA time zone id.
 */
export function zoneForLetter(letter: string | undefined, code: string): string {
  if (ARIZONA.has(code.toUpperCase())) return "America/Phoenix";
  const key = (letter ?? "E").trim().toUpperCase();
  return ZONES[key] ?? ZONES.E;
}

/**
 * Offset of `timeZone` at `instant`, in milliseconds, such that local = UTC + offset.
 *
 * @param instant - Absolute instant.
 * @param timeZone - IANA zone.
 * @returns Offset in milliseconds.
 */
function offsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  let hour = pick("hour");
  if (hour === 24) hour = 0;
  const asUtc = Date.UTC(pick("year"), pick("month") - 1, pick("day"), hour, pick("minute"), pick("second"));
  return asUtc - instant.getTime();
}

/**
 * Formats `instant` as an ISO local time in `timeZone`.
 *
 * @param instant - Absolute instant.
 * @param timeZone - IANA zone.
 * @returns A {@link TimePoint}.
 */
export function formatInZone(instant: Date, timeZone: string): TimePoint {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  let hour = pick("hour");
  if (hour === "24") hour = "00";
  const offset = Math.round(offsetMs(instant, timeZone) / 60_000);
  const sign = offset >= 0 ? "+" : "-";
  const abs = Math.abs(offset);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return {
    local: `${pick("year")}-${pick("month")}-${pick("day")}T${hour}:${pick("minute")}:${pick("second")}${sign}${hh}:${mm}`,
    timeZone,
  };
}

/**
 * Parses a fleet wall clock into a {@link TimePoint}.
 *
 * @param value - `MM/DD/YYYY HH:mm:ss`, with an optional `AM` or `PM`.
 * @param timeZone - IANA zone the wall clock is in.
 * @returns The local time, or `null` when `value` is empty.
 * @throws {@link AmtrakError} when `value` is non-empty and not a wall clock.
 */
export function parseWallTime(value: unknown, timeZone: string): TimePoint | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const match = WALL.exec(value.trim());
  if (!match) throw new AmtrakError(`Unrecognized Amtrak time "${value}".`);
  let hour = Number(match[4]);
  const ampm = match[7]?.toUpperCase();
  if (ampm === "PM" && hour < 12) hour += 12;
  if (ampm === "AM" && hour === 12) hour = 0;
  const utcGuess = Date.UTC(Number(match[3]), Number(match[1]) - 1, Number(match[2]), hour, Number(match[5]), Number(match[6]));
  let instant = new Date(utcGuess - offsetMs(new Date(utcGuess), timeZone));
  const adjusted = offsetMs(instant, timeZone);
  instant = new Date(utcGuess - adjusted);
  return formatInZone(instant, timeZone);
}

/**
 * Reads an ISO-8601 instant that already carries an offset.
 *
 * @param value - A timestamp such as `2026-11-29T23:02:00-05:00`.
 * @param timeZone - Zone to print alongside the instant.
 * @returns The same instant formatted in `timeZone`, or `null` when empty.
 */
export function parseOffsetTime(value: unknown, timeZone: string): TimePoint | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const instant = new Date(value.trim());
  if (Number.isNaN(instant.getTime())) return null;
  return formatInZone(instant, timeZone);
}

/**
 * Today's calendar date in `timeZone`.
 *
 * @param now - Clock instant.
 * @param timeZone - IANA zone.
 * @returns `YYYY-MM-DD`.
 */
export function localDate(now: Date, timeZone: string): string {
  return formatInZone(now, timeZone).local.slice(0, 10);
}

/**
 * Whole minutes from `start` to `end`. Positive means `end` is later.
 *
 * @param start - Earlier or scheduled time.
 * @param end - Later or estimated time.
 * @returns Rounded minutes, or `null` when either instant is missing.
 */
export function minutesBetween(start: TimePoint | null, end: TimePoint | null): number | null {
  if (!start || !end) return null;
  const delta = Date.parse(end.local) - Date.parse(start.local);
  if (Number.isNaN(delta)) return null;
  return Math.round(delta / 60_000);
}

/**
 * Parses an ISO-8601 duration from a status document (`PT8M`, `PT-37M`, `PT1H2M`).
 *
 * @param value - Duration text.
 * @returns Minutes, late positive. `null` when it is not a duration.
 */
export function parseDurationMinutes(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const text = value.trim().toUpperCase();
  const negative = text.startsWith("-PT") || text.startsWith("PT-");
  const body = text.replace(/^-/, "").replace("PT-", "PT");
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(body);
  if (!match || (!match[1] && !match[2] && !match[3])) return null;
  const minutes = Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0) + Number(match[3] ?? 0) / 60;
  const rounded = Math.round(minutes);
  return negative ? -rounded : rounded;
}

/**
 * Minutes from a fleet comment such as `10 MI LATE` or `25 MI EARLY`.
 *
 * @param value - Comment text.
 * @returns Minutes, or `null` when the comment is not a delay phrase.
 */
export function parseDelayComment(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(\d+)\s*MI\s*(LATE|EARLY)$/i.exec(value.trim());
  if (!match) return null;
  const minutes = Number(match[1]);
  return match[2].toUpperCase() === "EARLY" ? -minutes : minutes;
}
