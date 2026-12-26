import { File } from "expo-file-system";

import type { Pieces } from "./zip";

/**
 * The files of the year, as the person picks them in «Files» (TASK-402): one
 * archive, or as many files as they like. expo-document-picker is loaded at
 * its first use, only in an app built with it (`filePickerAvailable`, in
 * imports/pickActivityFile.ts).
 */

export type PickedFiles = {
  files: Pieces[];
  /** Closes the files and deletes the copies the picker made. */
  done: () => void;
};

/** A function that picks files, the phone's or a test's; null when nothing
 * was chosen. */
export type PickYearFiles = () => Promise<PickedFiles | null>;

type Picker = typeof import("expo-document-picker");

export const pickYearFiles: PickYearFiles = async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const picker: Picker = require("expo-document-picker");
  const result = await picker.getDocumentAsync({
    type: "*/*",
    multiple: true,
    copyToCacheDirectory: true,
  });
  if (result.canceled || result.assets.length === 0) {
    return null;
  }
  const open = result.assets.map((asset) => {
    const file = new File(asset.uri);
    return { file, handle: file.open() };
  });
  return {
    files: open.map(({ file, handle }) => ({
      size: handle.size ?? file.size,
      read(from, length) {
        handle.offset = from;
        return handle.readBytes(length);
      },
    })),
    done() {
      for (const { file, handle } of open) {
        try {
          handle.close();
          file.delete();
        } catch {
          // The cache is the system's to empty too.
        }
      }
    },
  };
};
