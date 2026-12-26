import session from "@shaperoute/shared-types/fixtures/session.json";
import type { Session } from "@shaperoute/shared-types";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Sharing from "expo-sharing";

import type { Account } from "../account/useAccount";
import { type FollowsDoor, FollowsContext } from "../social/followsDoor";
import { forgetAdded } from "./useYear";
import { YearPage, yearsAt } from "./YearPage";

jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => {}),
}));

const SESSION = session as Session;
const NOW = new Date(2026, 11, 27);

const RUN = {
  id: "run00001",
  started_at: new Date(2026, 4, 1, 8).toISOString(),
  place: null,
  shape: null,
  word: null,
  style: null,
  title: null,
  distance_m: 12_000,
  duration_s: 3600,
  score: null,
  fidelity: null,
  activity: "running",
  route_preview: null,
  track_preview: [
    [46, 11],
    [46.01, 11.01],
  ],
};

function api(activities: unknown[], status = 200) {
  return jest.fn(async (url: string) =>
    url.includes("/me/activities")
      ? new Response(
          JSON.stringify(
            status === 200 ? { activities, next: null, total: activities.length } : {},
          ),
          { status },
        )
      : new Response("{}", { status: 500 }),
  );
}

async function show(props: Partial<Parameters<typeof YearPage>[0]> = {}) {
  const door = {
    apiUrl: "http://api.test",
    account: {
      state: { status: "signedIn", session: SESSION },
      sessionEnded: jest.fn(),
    } as unknown as Account,
  } as unknown as FollowsDoor;
  const fetchFn = (props.fetchFn ?? api([RUN])) as typeof fetch;
  await render(
    <FollowsContext.Provider value={door}>
      <YearPage
        user={SESSION.user}
        now={NOW}
        health={null}
        filesAvailable={false}
        apiKey={null}
        {...props}
        fetchFn={fetchFn}
      />
    </FollowsContext.Provider>,
  );
  return fetchFn as unknown as jest.Mock;
}

beforeEach(() => {
  forgetAdded();
  jest.clearAllMocks();
});

test("this year first; in January the one that has just ended", () => {
  expect(yearsAt(NOW)).toEqual([2026, 2025]);
  expect(yearsAt(new Date(2027, 0, 3))).toEqual([2026, 2027]);
});

test("the account's activities of the year, counted", async () => {
  await show();
  expect(await screen.findByText("12 km")).toBeOnTheScreen();
  expect(screen.getByText("1 activity · 1 hour")).toBeOnTheScreen();
  // Without Apple Health and the file picker there is nothing to add.
  expect(screen.queryByText("Add your activities from other apps")).toBeNull();
});

test("a year without activities says so, and there is no video to make", async () => {
  await show();
  await screen.findByText("12 km");
  await fireEvent.press(screen.getByRole("radio", { name: "2025" }));
  expect(await screen.findByText("No activities in 2025 yet.")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Export video" })).toBeDisabled();
});

test("a list that does not come can be asked for again", async () => {
  await show({ fetchFn: api([], 500) as unknown as typeof fetch });
  expect(await screen.findByText("Your activities could not load.")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
});

test("the workouts of Apple Health are added on the phone, sent nowhere, and removed", async () => {
  const health = {
    isHealthDataAvailable: () => true,
    requestAuthorization: jest.fn(async () => true),
    queryWorkoutSamples: jest.fn(async () => [
      {
        workoutActivityType: 13,
        startDate: new Date(2026, 5, 1, 8),
        duration: { quantity: 7200 },
        totalDistance: { quantity: 50_000 },
        getWorkoutRoutes: async () => [],
      },
    ]),
  };
  const fetchFn = await show({ health });
  await screen.findByText("12 km");
  const asked = fetchFn.mock.calls.length;
  // Nothing is read before the tap.
  expect(health.requestAuthorization).not.toHaveBeenCalled();
  await fireEvent.press(
    screen.getByRole("button", { name: "Add, Apple Health and Fitness" }),
  );
  expect(await screen.findByText("62 km")).toBeOnTheScreen();
  expect(screen.getByText("2 activities · 3 hours")).toBeOnTheScreen();
  expect(fetchFn.mock.calls).toHaveLength(asked);
  await fireEvent.press(
    screen.getByRole("button", { name: "Remove, Apple Health and Fitness" }),
  );
  expect(screen.getByText("12 km")).toBeOnTheScreen();
});

test("files that give nothing say so, and their copies are let go", async () => {
  const done = jest.fn();
  const pickFiles = jest.fn(async () => ({
    files: [{ size: 5, read: () => new Uint8Array(5) }],
    done,
  }));
  await show({ filesAvailable: true, pickFiles });
  await screen.findByText("12 km");
  await fireEvent.press(
    screen.getByRole("button", { name: "Add, Strava and other files" }),
  );
  expect(
    await screen.findByText("1 file left out: no positions, or not an activity."),
  ).toBeOnTheScreen();
  expect(done).toHaveBeenCalledTimes(1);
});

test("a picker closed with nothing chosen changes nothing", async () => {
  await show({ filesAvailable: true, pickFiles: async () => null });
  await screen.findByText("12 km");
  const add = screen.getByRole("button", { name: "Add, Strava and other files" });
  await fireEvent.press(add);
  await waitFor(() => expect(add).toBeEnabled());
  expect(screen.queryByRole("alert")).toBeNull();
});

test("«Export video» makes the video of the year in the hidden page", async () => {
  await show();
  await screen.findByText("12 km");
  await fireEvent.press(screen.getByRole("button", { name: "Export video" }));
  const page = await screen.findByTestId("run-video", { includeHiddenElements: true });
  expect(screen.getByText("Making the video… 0%")).toBeOnTheScreen();
  // The page says it cannot: the reason is on the screen.
  await act(async () => {
    page.props.onMessage({
      nativeEvent: { data: JSON.stringify({ type: "ready", codec: null }) },
    });
  });
  expect(screen.getByText("This phone cannot make the video.")).toBeOnTheScreen();
  expect(Sharing.shareAsync).not.toHaveBeenCalled();
});
