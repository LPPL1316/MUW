import type { AccountOutcome } from "../api/accounts";
import { type ActivitiesPage, fetchActivities } from "../api/activities";
import { ofMuw, type YearActivity } from "./yearActivity";

/** More pages than an account can fill (2,000 activities, twenty a page):
 * a list that never ends is not waited for. */
const MAX_PAGES = 120;

type Options = {
  fetchFn?: typeof fetch;
  key?: string | null;
  /** Pages read so far; false stops. */
  goOn?: () => boolean;
};

/**
 * The account's activities from 1 January of `year` on (TASK-402), page
 * after page, the latest first, until one began before it. Nothing new of
 * the API: the list of «My activities», with its light lines.
 */
export async function fetchYear(
  baseUrl: string,
  token: string,
  year: number,
  { fetchFn, key, goOn = () => true }: Options = {},
): Promise<AccountOutcome<YearActivity[]>> {
  const from = new Date(year, 0, 1).getTime();
  const found: YearActivity[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES && goOn(); page += 1) {
    const outcome: AccountOutcome<ActivitiesPage> = await fetchActivities(
      baseUrl,
      token,
      cursor,
      { fetchFn, key },
    );
    if (outcome.kind !== "ok") {
      return outcome;
    }
    const read = outcome.value.activities
      .map(ofMuw)
      .filter((activity): activity is YearActivity => activity !== null);
    found.push(...read.filter((activity) => activity.startMs >= from));
    cursor = outcome.value.next;
    if (cursor === null || read.some((activity) => activity.startMs < from)) {
      break;
    }
  }
  return { kind: "ok", value: found };
}
