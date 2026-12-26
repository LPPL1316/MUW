import type { User } from "@shaperoute/shared-types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { sessionEnded } from "../account/messages";
import { useFollowsDoor } from "../social/followsDoor";
import { fetchYear } from "./fetchYear";
import { type HealthReadModule, readHealthYear } from "./healthYear";
import type { PickYearFiles } from "./pickYearFiles";
import { activitiesOfYear, type YearActivity } from "./yearActivity";
import { readYearFiles } from "./yearFiles";

/**
 * The activities of a year for its video (TASK-402, ADR-0336): the account's
 * from the API, and those the person adds from Apple Health or from files.
 * The added ones live in memory until the app closes: they are not saved,
 * and not sent.
 */

/** Where the added ones come from. */
export type AddedFrom = "health" | "file";

const NONE: YearActivity[] = [];
const added = new Map<string, YearActivity[]>();

/** Forgets every added activity; for the tests. */
export function forgetAdded(): void {
  added.clear();
}

export type Adding = { from: AddedFrom; done: number; of: number };

/** What came of the last adding: how many files gave nothing, or that
 * nothing could be read. */
export type AddNote =
  | { kind: "none"; from: AddedFrom }
  | { kind: "left"; count: number }
  | { kind: "failed" };

export type YearState = {
  /** The account's activities: on their way, here, or not. */
  status: "loading" | "ready" | "failed";
  retry: () => void;
  /** All of the year, each once, the first one first. */
  activities: YearActivity[];
  /** How many came from each place, before the same ones were joined. */
  counts: Record<AddedFrom, number>;
  adding: Adding | null;
  note: AddNote | null;
  addHealth: (kit: HealthReadModule) => void;
  addFiles: (pick: PickYearFiles) => void;
  remove: (from: AddedFrom) => void;
};

type Options = { fetchFn?: typeof fetch; apiKey?: string | null };

export function useYear(
  user: User,
  year: number,
  { fetchFn, apiKey }: Options = {},
): YearState {
  const { apiUrl, account } = useFollowsDoor();
  const { state, sessionEnded: onSessionEnded } = account;
  const token = state.status === "signedIn" ? state.session.token : null;
  const [tries, setTries] = useState(0);
  const asked = `${token ?? ""} ${year} ${tries}`;
  const [answer, setAnswer] = useState<{
    asked: string;
    activities: YearActivity[] | null;
  } | null>(null);
  const [adding, setAdding] = useState<Adding | null>(null);
  const [note, setNote] = useState<AddNote | null>(null);
  // Counts the changes of `added`, which React does not see.
  const [changes, setChanges] = useState(0);
  const here = useRef(true);
  const busy = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  useEffect(() => {
    if (token === null || apiUrl === null) {
      return;
    }
    let live = true;
    void fetchYear(apiUrl, token, year, {
      fetchFn,
      key: apiKey,
      goOn: () => live,
    }).then((outcome) => {
      if (!live) {
        return;
      }
      setAnswer({ asked, activities: outcome.kind === "ok" ? outcome.value : null });
      if (sessionEnded(outcome)) {
        onSessionEnded(token);
      }
    });
    return () => {
      live = false;
    };
  }, [apiKey, apiUrl, asked, fetchFn, onSessionEnded, token, year]);

  const keyOf = useCallback(
    (from: AddedFrom) => `${user.id} ${year} ${from}`,
    [user.id, year],
  );

  /** One adding at a time; what it finds is joined to what was there. */
  const add = useCallback(
    (
      from: AddedFrom,
      read: (
        onProgress: (done: number, of: number) => void,
      ) => Promise<{ activities: YearActivity[]; left: number } | null>,
    ) => {
      if (busy.current) {
        return;
      }
      busy.current = true;
      const key = keyOf(from);
      setNote(null);
      setAdding({ from, done: 0, of: 0 });
      void read((done, of) => {
        if (here.current) {
          setAdding({ from, done, of });
        }
      })
        .then((found): AddNote | null => {
          if (found === null || !here.current) {
            return null;
          }
          // Read again, Health takes the place of what it gave before.
          const before = from === "health" ? NONE : (added.get(key) ?? NONE);
          added.set(key, [...before, ...found.activities]);
          return found.left > 0
            ? { kind: "left", count: found.left }
            : found.activities.length === 0
              ? { kind: "none", from }
              : null;
        })
        .catch((): AddNote => ({ kind: "failed" }))
        .then((next) => {
          busy.current = false;
          if (here.current) {
            setAdding(null);
            setNote(next);
            setChanges((count) => count + 1);
          }
        });
    },
    [keyOf],
  );

  const addHealth = useCallback(
    (kit: HealthReadModule) =>
      add("health", async (onProgress) => ({
        activities: await readHealthYear(kit, year, onProgress, () => here.current),
        left: 0,
      })),
    [add, year],
  );

  const addFiles = useCallback(
    (pick: PickYearFiles) =>
      add("file", async (onProgress) => {
        const picked = await pick();
        if (picked === null) {
          return null;
        }
        try {
          return await readYearFiles(
            picked.files,
            year,
            onProgress,
            () => here.current,
          );
        } finally {
          picked.done();
        }
      }),
    [add, year],
  );

  const remove = useCallback(
    (from: AddedFrom) => {
      added.delete(keyOf(from));
      setNote(null);
      setChanges((count) => count + 1);
    },
    [keyOf],
  );

  const mine =
    answer !== null && answer.asked === asked ? answer.activities : undefined;
  const read = useMemo(() => {
    const health = added.get(keyOf("health")) ?? NONE;
    const file = added.get(keyOf("file")) ?? NONE;
    return {
      activities: activitiesOfYear([...(mine ?? NONE), ...file, ...health], year),
      // The same file picked twice counts once.
      counts: {
        health: activitiesOfYear(health, year).length,
        file: activitiesOfYear(file, year).length,
      },
    };
    // `changes` stands for what `added` holds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changes, keyOf, mine, year]);

  return {
    status:
      apiUrl === null || token === null || mine === null
        ? "failed"
        : mine === undefined
          ? "loading"
          : "ready",
    retry: useCallback(() => setTries((count) => count + 1), []),
    ...read,
    adding,
    note,
    addHealth,
    addFiles,
    remove,
  };
}
