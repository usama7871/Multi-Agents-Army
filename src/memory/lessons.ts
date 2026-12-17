import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Reflection } from "../types/state.js";
import { dedupe, truncate } from "../util.js";

export interface Lesson {
  at: string;
  task: string;
  score: number;
  strategy: string;
  hints: string[];
}

const MAX_LESSONS = 20;
const MAX_HINTS = 3;
const MAX_HINT_CHARS = 160;

function isLesson(value: unknown): value is Lesson {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["at"] === "string" &&
    typeof record["task"] === "string" &&
    typeof record["score"] === "number" &&
    typeof record["strategy"] === "string" &&
    Array.isArray(record["hints"])
  );
}

export function loadLessons(file: string): Lesson[] {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isLesson).slice(-MAX_LESSONS);
  } catch {
    return [];
  }
}

/** Newest hints first, deduped, capped: this is what self-evolution injects. */
export function loadHints(file: string): string[] {
  const lessons = loadLessons(file).slice(-5).reverse();
  const hints = lessons.flatMap((lesson) => lesson.hints).filter((hint) => typeof hint === "string");
  return dedupe(hints)
    .slice(0, MAX_HINTS)
    .map((hint) => truncate(hint, MAX_HINT_CHARS));
}

export function saveLesson(
  file: string,
  task: string,
  score: number,
  reflection: Reflection,
): void {
  const lesson: Lesson = {
    at: new Date().toISOString(),
    task: truncate(task.replace(/\s+/g, " "), 160),
    score,
    strategy: reflection.strategyChange,
    hints: reflection.promptHints.map((hint) => truncate(hint, MAX_HINT_CHARS)),
  };
  const lessons = [...loadLessons(file), lesson].slice(-MAX_LESSONS);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(lessons, null, 2)}\n`, "utf8");
}
