import type { LatLon } from "@shaperoute/shared-types";
import { Platform, TurboModuleRegistry } from "react-native";

import { SPORT_PROFILES } from "../sports";
import { lightLine, metresOf, type YearActivity, type YearSport } from "./yearActivity";

/**
 * The workouts of a year in Apple Health (TASK-402, ADR-0336): those of the
 * Fitness app and the Apple Watch, and of every app that writes there. Read
 * once, on the person's tap, for the video of the year: kept in memory as a
 * light line and three numbers, never saved and never sent, neither to MuW
 * nor to anybody else. Only on an iPhone whose build has HealthKit.
 */

type Moment = { latitude: number; longitude: number };

/** What of HealthKit's library is used to read; a fake's in the tests. */
export type HealthReadModule = {
  isHealthDataAvailable(): boolean;
  requestAuthorization(request: {
    toRead: ("HKWorkoutTypeIdentifier" | "HKWorkoutRouteTypeIdentifier")[];
  }): Promise<boolean>;
  queryWorkoutSamples(options: {
    filter: { date: { startDate: Date; endDate: Date } };
    limit: number;
    ascending: boolean;
  }): Promise<
    readonly {
      readonly workoutActivityType: number;
      readonly startDate: Date;
      /** In seconds, as the library reads it. */
      readonly duration: { readonly quantity: number };
      /** In metres. */
      readonly totalDistance?: { readonly quantity: number };
      getWorkoutRoutes(): Promise<readonly { readonly locations: readonly Moment[] }[]>;
    }[]
  >;
};

/** HKWorkoutActivityType of what is a workout at the gym for MuW: strength
 * (functional and traditional), core training, HIIT, cross training. */
const GYM_TYPES: ReadonlySet<number> = new Set([20, 50, 59, 63, 11]);

export function sportOfWorkout(type: number): YearSport {
  if (GYM_TYPES.has(type)) {
    return "gym";
  }
  return (
    SPORT_PROFILES.find((sport) => sport.appleWorkout === type)?.activity ?? "other"
  );
}

/** HealthKit where the build has it; null in Expo Go and on Android. */
export function healthReader(): HealthReadModule | null {
  if (Platform.OS !== "ios" || TurboModuleRegistry.get("NitroModules") === null) {
    return null;
  }
  try {
    const library: HealthReadModule =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require("@kingstinct/react-native-healthkit") as typeof import("@kingstinct/react-native-healthkit");
    return library.isHealthDataAvailable() ? library : null;
  } catch {
    return null;
  }
}

/**
 * The workouts of `year`, after the phone's own sheet has asked for them.
 * Apple never says whether the person said no: there are then none. A
 * route that does not read leaves its workout without a line.
 */
export async function readHealthYear(
  kit: HealthReadModule,
  year: number,
  onProgress: (done: number, of: number) => void = () => {},
  goOn: () => boolean = () => true,
): Promise<YearActivity[]> {
  await kit.requestAuthorization({
    toRead: ["HKWorkoutTypeIdentifier", "HKWorkoutRouteTypeIdentifier"],
  });
  const workouts = await kit.queryWorkoutSamples({
    filter: {
      date: { startDate: new Date(year, 0, 1), endDate: new Date(year + 1, 0, 1) },
    },
    limit: 0,
    ascending: true,
  });
  const found: YearActivity[] = [];
  for (let i = 0; i < workouts.length && goOn(); i += 1) {
    const workout = workouts[i];
    const sport = sportOfWorkout(workout.workoutActivityType);
    let points: LatLon[] = [];
    if (sport !== "gym") {
      try {
        const routes = await workout.getWorkoutRoutes();
        points = routes.flatMap((route) =>
          route.locations.map((at): LatLon => [at.latitude, at.longitude]),
        );
      } catch {
        // Its numbers count all the same.
      }
    }
    found.push({
      startMs: workout.startDate.getTime(),
      durationS: workout.duration.quantity,
      // Without a total, the route's own metres.
      distanceM:
        sport === "gym" ? 0 : (workout.totalDistance?.quantity ?? metresOf(points)),
      sport,
      source: "health",
      line: lightLine(points),
    });
    onProgress(i + 1, workouts.length);
  }
  return found;
}
