import { type HealthReadModule, readHealthYear, sportOfWorkout } from "./healthYear";

type Workout = Awaited<ReturnType<HealthReadModule["queryWorkoutSamples"]>>[number];

function workout(type: number, more: Partial<Workout> = {}): Workout {
  return {
    workoutActivityType: type,
    startDate: new Date(2026, 4, 1, 8),
    duration: { quantity: 1800 },
    totalDistance: { quantity: 5000 },
    getWorkoutRoutes: async () => [
      {
        locations: [
          { latitude: 46, longitude: 11 },
          { latitude: 46.01, longitude: 11 },
        ],
      },
    ],
    ...more,
  };
}

function fake(workouts: Workout[]) {
  return {
    isHealthDataAvailable: () => true,
    requestAuthorization: jest.fn(async () => true),
    queryWorkoutSamples: jest.fn(async () => workouts),
  };
}

test("the sheet asks to read workouts and routes only, for that year only", async () => {
  const kit = fake([]);
  expect(await readHealthYear(kit, 2026)).toEqual([]);
  expect(kit.requestAuthorization).toHaveBeenCalledWith({
    toRead: ["HKWorkoutTypeIdentifier", "HKWorkoutRouteTypeIdentifier"],
  });
  expect(kit.queryWorkoutSamples).toHaveBeenCalledWith({
    filter: {
      date: { startDate: new Date(2026, 0, 1), endDate: new Date(2027, 0, 1) },
    },
    limit: 0,
    ascending: true,
  });
});

test("Apple's numbers of the sports", () => {
  expect(sportOfWorkout(37)).toBe("running");
  expect(sportOfWorkout(13)).toBe("cycling");
  expect(sportOfWorkout(52)).toBe("walking");
  expect(sportOfWorkout(20)).toBe("gym");
  expect(sportOfWorkout(24)).toBe("other");
});

test("a run with its route; one without a total; the gym; a route that fails", async () => {
  const progress = jest.fn();
  const found = await readHealthYear(
    fake([
      workout(37),
      workout(24, { totalDistance: undefined }),
      workout(50, { totalDistance: { quantity: 12 } }),
      workout(13, { getWorkoutRoutes: () => Promise.reject(new Error("no")) }),
    ]),
    2026,
    progress,
  );
  expect(found.map((a) => [a.sport, a.line?.length ?? null])).toEqual([
    ["running", 2],
    ["other", 2],
    ["gym", null],
    ["cycling", null],
  ]);
  expect(found[0]).toMatchObject({
    source: "health",
    durationS: 1800,
    distanceM: 5000,
  });
  expect(found[1].distanceM).toBeCloseTo(1112, -1);
  expect(found[2].distanceM).toBe(0);
  expect(found[3].distanceM).toBe(5000);
  expect(progress).toHaveBeenLastCalledWith(4, 4);
});
