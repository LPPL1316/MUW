import type { PersonalBest, User } from "@shaperoute/shared-types";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { t, tPlural } from "../i18n";
import { filePickerAvailable } from "../imports/pickActivityFile";
import { useOwnProfile } from "../profile/ProfileStats";
import { MusicRow } from "../share/MusicRow";
import { PostButton } from "../share/PostButton";
import { RunVideo } from "../share/RunVideo";
import { type VideoOutcome, videoProblem } from "../share/videoFile";
import { hearMusic, type Music } from "../share/videoMusic";
import type { VideoScene } from "../share/videoScene";
import {
  color,
  font,
  fontSize,
  fontWeight,
  MIN_TAP_SIZE,
  radius,
  space,
} from "../theme/tokens";
import { appUnits } from "../units/units";
import { type HealthReadModule, healthReader } from "./healthYear";
import { type PickYearFiles, pickYearFiles } from "./pickYearFiles";
import { type AddedFrom, type AddNote, useYear } from "./useYear";
import { activitiesText, far, hoursText, yearScene } from "./yearScene";
import { yearTotals } from "./yearTotals";

const NO_BESTS: PersonalBest[] = [];

/** The years to choose from, the one the page opens on first: this one, or
 * in January the one that has just ended. */
export function yearsAt(now: Date): number[] {
  const year = now.getFullYear();
  return now.getMonth() === 0 ? [year - 1, year] : [year, year - 1];
}

type Props = {
  user: User;
  /** The fakes of the tests: the day, Apple Health, the file picker. */
  now?: Date;
  health?: HealthReadModule | null;
  filesAvailable?: boolean;
  pickFiles?: PickYearFiles;
  fetchFn?: typeof fetch;
  apiKey?: string | null;
};

/**
 * «Your year» in «Profile» (TASK-402, ADR-0336): the video of all the
 * activities of a year, to post on Instagram. The account's activities are
 * there by themselves; those of other apps are added from Apple Health or
 * from files, the archive of Strava among them, read on the phone and only
 * for this video. Then the music, as for the video of a run, and «Export
 * video», which opens the share sheet.
 */
export function YearPage({
  user,
  now,
  health,
  filesAvailable = filePickerAvailable(),
  pickFiles = pickYearFiles,
  fetchFn,
  apiKey,
}: Props) {
  const [years] = useState(() => yearsAt(now ?? new Date()));
  const [kit] = useState(() => (health === undefined ? healthReader() : health));
  const [year, setYear] = useState(years[0]);
  const [music, setMusic] = useState<Music | null>(null);
  const [scene, setScene] = useState<{ video: VideoScene; music: Music | null } | null>(
    null,
  );
  const [made, setMade] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const own = useOwnProfile(user.public_id ?? null, { fetchFn, apiKey });
  const state = useYear(user, year, { fetchFn, apiKey });
  const { activities, adding, note, counts } = state;
  const totals = yearTotals(activities, year);
  const busy = adding !== null || scene !== null;

  async function exportVideo() {
    setProblem(null);
    if (!(await Sharing.isAvailableAsync())) {
      setProblem(videoProblem("no_sharing"));
      return;
    }
    hearMusic(null);
    setMade(0);
    setScene({
      video: yearScene(
        activities,
        year,
        user.username,
        own?.personal_bests ?? NO_BESTS,
      ),
      music,
    });
  }

  function videoEnded(outcome: VideoOutcome) {
    setScene(null);
    setProblem(videoProblem(outcome));
  }

  return (
    <View style={styles.page}>
      {scene !== null && (
        <RunVideo
          scene={scene.video}
          fallback={scene.video}
          music={scene.music}
          onProgress={setMade}
          onEnd={videoEnded}
        />
      )}
      <Text style={styles.text}>
        {t("All your activities of a year in one video, ready for Instagram.")}
      </Text>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {years.map((choice) => (
          <Pressable
            key={choice}
            style={[styles.chip, choice === year && styles.chipOn]}
            onPress={() => {
              setYear(choice);
              setProblem(null);
            }}
            disabled={busy}
            accessibilityRole="radio"
            accessibilityState={{ checked: choice === year, disabled: busy }}
          >
            <Text style={[styles.chipText, choice === year && styles.chipTextOn]}>
              {String(choice)}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.card} testID="year-totals">
        {activities.length > 0 ? (
          <>
            <Text style={styles.number}>
              {far(totals.distanceM)} {appUnits()}
            </Text>
            <Text style={styles.text}>
              {`${activitiesText(totals.count)} · ${hoursText(totals.durationS)}`}
            </Text>
          </>
        ) : state.status === "loading" ? (
          <Text style={styles.text}>{t("Loading your activities…")}</Text>
        ) : (
          state.status === "ready" && (
            <Text style={styles.text}>
              {t("No activities in {year} yet.", { year: String(year) })}
            </Text>
          )
        )}
        {state.status === "failed" && (
          <>
            <Text style={styles.problem} accessibilityRole="alert">
              {t("Your activities could not load.")}
            </Text>
            <View style={styles.actions}>
              <PostButton text={t("Try again")} onPress={state.retry} busy={busy} />
            </View>
          </>
        )}
      </View>

      {(kit !== null || filesAvailable) && (
        <View style={styles.card}>
          <Text style={styles.heading} accessibilityRole="header">
            {t("Add your activities from other apps")}
          </Text>
          {kit !== null && (
            <Source
              name={t("Apple Health and Fitness")}
              hint={t(
                "The workouts of your Apple Watch, of Fitness and of the apps that write to Apple Health.",
              )}
              count={counts.health}
              progress={progressOf(adding, "health")}
              busy={busy}
              onAdd={() => state.addHealth(kit)}
              onRemove={() => state.remove("health")}
            />
          )}
          {filesAvailable && (
            <Source
              name={t("Strava and other files")}
              hint={t(
                "Ask Strava for your archive on strava.com: Settings, My Account, Download your account. Save the .zip it sends you in «Files» and pick it here. GPX, TCX and FIT files of any app work too.",
              )}
              count={counts.file}
              progress={progressOf(adding, "file")}
              busy={busy}
              onAdd={() => state.addFiles(pickFiles)}
              onRemove={() => state.remove("file")}
            />
          )}
          {note !== null && (
            <Text style={styles.hint} accessibilityRole="alert">
              {noteText(note, year)}
            </Text>
          )}
          <Text style={styles.hint}>
            {t(
              "They are read on this phone, only for this video: MuW does not save them or send them anywhere.",
            )}
          </Text>
        </View>
      )}

      <MusicRow music={music} onChange={setMusic} />
      <View style={styles.actions}>
        <PostButton
          text={
            scene === null
              ? t("Export video")
              : t("Making the video… {percent}%", { percent: Math.round(made * 100) })
          }
          onPress={() => void exportVideo()}
          busy={busy || activities.length === 0}
          main
        />
      </View>
      <Text style={styles.hint}>
        {t("Only the lines of your activities, without a map or the names of places.")}
      </Text>
      {problem !== null && (
        <Text style={styles.problem} accessibilityRole="alert">
          {problem}
        </Text>
      )}
    </View>
  );
}

/** «Reading… 12 of 340»; null when nothing is read from there. */
function progressOf(
  adding: { from: AddedFrom; done: number; of: number } | null,
  from: AddedFrom,
): string | null {
  if (adding === null || adding.from !== from) {
    return null;
  }
  return adding.of === 0
    ? t("Reading…")
    : t("Reading… {done} of {count}", { done: adding.done, count: adding.of });
}

function noteText(note: AddNote, year: number): string {
  switch (note.kind) {
    case "failed":
      return t("These activities could not be read. Try again.");
    case "left":
      return tPlural(
        note.count,
        "{count} file left out: no positions, or not an activity.",
        "{count} files left out: no positions, or not an activity.",
      );
    case "none":
      return note.from === "health"
        ? t(
            "Apple Health gave no workouts of {year}. Check that MuW may read them in the Health app: Sharing, Apps, MuW.",
            { year: String(year) },
          )
        : t("No activities of {year} in these files.", { year: String(year) });
  }
}

type SourceProps = {
  name: string;
  hint: string;
  /** How many of the year came from it. */
  count: number;
  progress: string | null;
  busy: boolean;
  onAdd: () => void;
  onRemove: () => void;
};

/** One place activities come from: what it is, how many it gave. */
function Source({ name, hint, count, progress, busy, onAdd, onRemove }: SourceProps) {
  return (
    <View style={styles.source}>
      <Text style={styles.name}>{name}</Text>
      <Text style={styles.hint}>{hint}</Text>
      <View style={styles.row}>
        <Text style={styles.count}>
          {progress ?? (count > 0 ? activitiesText(count) : "")}
        </Text>
        {count > 0 && (
          <SmallButton
            text={t("Remove")}
            label={`${t("Remove")}, ${name}`}
            onPress={onRemove}
            busy={busy}
          />
        )}
        <SmallButton
          text={t("Add")}
          label={`${t("Add")}, ${name}`}
          onPress={onAdd}
          busy={busy}
        />
      </View>
    </View>
  );
}

function SmallButton({
  text,
  label,
  onPress,
  busy,
}: {
  text: string;
  label: string;
  onPress: () => void;
  busy: boolean;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.small, (busy || pressed) && styles.dim]}
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy }}
    >
      <Text style={styles.smallText}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: space.lg,
  },
  text: {
    color: color.textMuted,
    fontSize: fontSize.body,
  },
  hint: {
    color: color.textMuted,
    fontSize: fontSize.small,
  },
  problem: {
    color: color.error,
    fontSize: fontSize.body,
  },
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surface,
  },
  heading: {
    ...font.heading,
    color: color.text,
  },
  number: {
    ...font.display,
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  source: {
    gap: space.xs,
  },
  name: {
    color: color.text,
    fontSize: fontSize.input,
    fontWeight: fontWeight.semibold,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
  },
  count: {
    flex: 1,
    color: color.text,
    fontSize: fontSize.body,
    fontVariant: ["tabular-nums"],
  },
  small: {
    minHeight: MIN_TAP_SIZE,
    justifyContent: "center",
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.borderStrong,
    backgroundColor: color.surfaceRaised,
  },
  smallText: {
    color: color.text,
    fontSize: fontSize.body,
    fontWeight: fontWeight.semibold,
  },
  dim: {
    opacity: 0.6,
  },
  // As the chips of «Share your run» (MusicRow).
  chips: {
    flexDirection: "row",
    gap: space.sm,
  },
  chip: {
    minHeight: MIN_TAP_SIZE,
    justifyContent: "center",
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.borderStrong,
  },
  chipOn: {
    borderColor: color.text,
    backgroundColor: color.surfaceRaised,
  },
  chipText: {
    color: color.textMuted,
    fontSize: fontSize.body,
  },
  chipTextOn: {
    color: color.text,
    fontWeight: fontWeight.semibold,
  },
  actions: {
    flexDirection: "row",
  },
});
