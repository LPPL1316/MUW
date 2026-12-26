import type { User } from "@shaperoute/shared-types";
import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";

import { t } from "../i18n";
import {
  color,
  fontSize,
  fontWeight,
  MIN_TAP_SIZE,
  radius,
  space,
} from "../theme/tokens";
import { tourTexts } from "../tour/tourTexts";
import { BlockedPeople } from "../social/BlockedPeople";
import { useBlocksVersion } from "../social/blockedNow";
import { FollowLists } from "../social/FollowLists";
import { useFollowsDoor } from "../social/followsDoor";
import { TAB_ICON_SIZE } from "../tabs/TabBar";
import { Tap } from "../ui/Tap";
import { photoBusyText, PhotoChoices } from "./PhotoChoices";
import { ProfileGallery } from "./ProfileGallery";
import { ProfileHeader } from "./ProfileHeader";
import { PersonalBests } from "./PersonalBests";
import { ProfileStats, totalsOf, useOwnProfile } from "./ProfileStats";
import { bioOf } from "./profileFields";
import { useProfilePhoto } from "./useProfilePhoto";

/** The gear of «Settings», from Lucide as the tab bar's icons (TASK-367). */
const GEAR = require("../../assets/ui/tabs/settings.png");

/** What «Profile» opens from its first page. */
export type ProfileSection = "favorites" | "activities" | "year" | "settings";

/** The pictures of the sections: emoji, the only colour that is not a token. */
export const SECTION_EMOJI: Record<ProfileSection, string> = {
  favorites: "❤️",
  activities: "🏃‍♂️",
  year: "🎬",
  settings: "⚙️",
};

type Props = {
  user: User;
  /** How many routes the account keeps; null until the list has come. */
  favorites: number | null;
  /** How many runs it recorded; null until the list has come. */
  activities: number | null;
  onOpen: (section: ProfileSection) => void;
  /** «Edit profile»: username and bio (TASK-116). */
  onEdit: () => void;
  /** «Guide», under «Settings»: how the app works and its tour (TASK-266). */
  onGuide?: () => void;
};

/**
 * The first page of «Profile» with an account (TASK-177): who it is, with
 * the bio and «Edit profile» (TASK-116), who asks to follow it, who does
 * and whom it follows (TASK-211), what it keeps in two tiles with their
 * number, the way to «Settings» (its gear at the top right since
 * TASK-367), and the drawings it made public
 * (TASK-117), as the others see them. Under the tiles, the way to «Your
 * year», its video (TASK-402). A tap on the circle opens the ways
 * to change the picture under it, as the row of «Settings» (TASK-207).
 * «Guide» (TASK-266), then «Blocked people», to unblock (TASK-121); after
 * a block the lists of who follows are read again: a block ends every
 * follow. «Messages» is a tab of its own (TASK-367). Its totals under «Edit profile»,
 * and its drawings and photos at the bottom, as the others see them
 * (TASK-324).
 */
export function ProfileHome({
  user,
  favorites,
  activities,
  onOpen,
  onEdit,
  onGuide,
}: Props) {
  const photo = useProfilePhoto();
  const blocks = useBlocksVersion();
  const { apiUrl, account } = useFollowsDoor();
  const publicId = user.public_id ?? null;
  // Null while it comes; the totals also from an API older than TASK-324.
  const own = useOwnProfile(publicId);
  const totals = own === null ? null : totalsOf(own);
  const [photoOpen, setPhotoOpen] = useState(false);
  const busyText = photoBusyText(photo.busy);
  return (
    <View style={styles.home}>
      {/* «Settings» at the top right, as Instagram's (TASK-367, ADR-0311). */}
      <Tap
        style={styles.gear}
        onPress={() => onOpen("settings")}
        accessibilityRole="button"
        accessibilityLabel={t("Settings")}
        hitSlop={space.xs}
      >
        <Image source={GEAR} style={styles.gearIcon} />
      </Tap>
      <View style={styles.top}>
        <ProfileHeader
          username={user.username}
          bio={bioOf(user)}
          photo={photo.uri}
          detail={user.email}
          winner={(user.contest_wins ?? 0) > 0}
          badges={own?.badges ?? null}
          photoButton={{
            open: photoOpen,
            busy: photo.busy !== null,
            onPress: () => {
              photo.clearProblem();
              setPhotoOpen(!photoOpen);
            },
          }}
        />
        {photoOpen && (
          // In a box, as under the row of «Settings»: apart from «Edit profile».
          <View style={styles.photoMenu}>
            <PhotoChoices photo={photo} onChosen={() => setPhotoOpen(false)} />
          </View>
        )}
        {busyText !== null && <Text style={styles.photoNote}>{busyText}</Text>}
        {photo.problem !== null && <Text style={styles.problem}>{photo.problem}</Text>}
        <Pressable
          style={({ pressed }) => [styles.edit, pressed && styles.pressed]}
          onPress={onEdit}
          accessibilityRole="button"
        >
          <Text style={styles.editText}>{t("Edit profile")}</Text>
        </Pressable>
        {totals !== null && <ProfileStats totals={totals} />}
        {/* The personal bests (TASK-368): none from an older API. */}
        {own?.personal_bests && <PersonalBests bests={own.personal_bests} />}
      </View>
      {/* Built again at every block and unblock: it reads its lists anew. */}
      <FollowLists key={blocks} />
      <View style={styles.tiles}>
        <Tile
          emoji={SECTION_EMOJI.favorites}
          name={t("Favorites")}
          count={favorites}
          onPress={() => onOpen("favorites")}
        />
        <Tile
          emoji={SECTION_EMOJI.activities}
          name={t("My activities")}
          count={activities}
          onPress={() => onOpen("activities")}
        />
      </View>
      {/* The video of the year (TASK-402). */}
      <SectionRow
        emoji={SECTION_EMOJI.year}
        name={t("Your year")}
        onPress={() => onOpen("year")}
      />
      {onGuide && <SectionRow emoji="❓" name={tourTexts().guide} onPress={onGuide} />}
      <BlockedPeople />
      <ProfileGallery
        publicId={publicId}
        own
        photos={totals !== null}
        apiUrl={apiUrl}
        token={account.state.status === "signedIn" ? account.state.session.token : null}
        onSessionEnded={account.sessionEnded}
      />
    </View>
  );
}

function Tile({
  emoji,
  name,
  count,
  onPress,
}: {
  emoji: string;
  name: string;
  count: number | null;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      // One name for the whole tile: the emoji is not read on its own.
      accessibilityLabel={count !== null ? `${name}, ${count}` : name}
    >
      <View style={styles.tileTop}>
        <View style={styles.badge}>
          <Text style={styles.emoji}>{emoji}</Text>
        </View>
        <Text style={styles.rowArrow}>›</Text>
      </View>
      <Text style={[styles.count, count === null && styles.countUnknown]}>
        {count !== null ? String(count) : "–"}
      </Text>
      <Text style={styles.tileName}>{name}</Text>
    </Pressable>
  );
}

/** A row of the first page that opens a page: «Settings», «Guide». */
function SectionRow({
  emoji,
  name,
  onPress,
}: {
  emoji: string;
  name: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={name}
    >
      <View style={styles.badge}>
        <Text style={styles.emoji}>{emoji}</Text>
      </View>
      <Text style={styles.rowText}>{name}</Text>
      <Text style={styles.rowArrow}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gear: {
    position: "absolute",
    top: 0,
    right: 0,
    zIndex: 1,
    width: MIN_TAP_SIZE,
    height: MIN_TAP_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  gearIcon: {
    width: TAB_ICON_SIZE,
    height: TAB_ICON_SIZE,
    tintColor: color.text,
  },
  home: {
    gap: space.lg,
  },
  top: {
    gap: space.md,
  },
  photoMenu: {
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surface,
  },
  photoNote: {
    color: color.textMuted,
    fontSize: fontSize.small,
    textAlign: "center",
  },
  problem: {
    color: color.error,
    fontSize: fontSize.body,
    textAlign: "center",
  },
  // Neutral, as «Log out»: the yellow belongs to the route.
  edit: {
    minHeight: MIN_TAP_SIZE,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.surfaceRaised,
    borderWidth: 1,
    borderColor: color.borderStrong,
  },
  editText: {
    color: color.text,
    fontSize: fontSize.body,
    fontWeight: fontWeight.semibold,
  },
  tiles: {
    flexDirection: "row",
    gap: space.md,
  },
  tile: {
    flex: 1,
    gap: space.xs,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surface,
  },
  tileTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: space.sm,
  },
  badge: {
    width: MIN_TAP_SIZE,
    height: MIN_TAP_SIZE,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: color.surfaceRaised,
  },
  emoji: {
    fontSize: fontSize.title - space.xs,
  },
  count: {
    color: color.text,
    fontSize: fontSize.display,
    fontWeight: fontWeight.bold,
  },
  countUnknown: {
    color: color.textFaint,
  },
  tileName: {
    color: color.textMuted,
    fontSize: fontSize.body,
    fontWeight: fontWeight.semibold,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surface,
  },
  pressed: {
    opacity: 0.6,
  },
  rowText: {
    flex: 1,
    color: color.text,
    fontSize: fontSize.input,
    fontWeight: fontWeight.semibold,
  },
  rowArrow: {
    color: color.textMuted,
    fontSize: fontSize.title,
  },
});
