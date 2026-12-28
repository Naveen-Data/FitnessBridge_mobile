import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { Snapshot, storage } from "./data";

/**
 * The last data loaded, shown on the next launch while the server answers.
 * A file, because the secure store holds only small values; iOS may clear it, which is fine.
 */
const file = () => new File(Paths.cache, "snapshot.json");

export async function readCache(url: string): Promise<Snapshot | undefined> {
  try {
    const text = Platform.OS === "web" ? await storage.get("snapshot") : file().exists ? await file().text() : null;
    const saved = text ? JSON.parse(text) : null;
    return saved?.url === url ? saved.data : undefined;
  } catch {
    return undefined; // A damaged copy only means waiting for the server.
  }
}

export async function writeCache(url: string, data: Snapshot) {
  const text = JSON.stringify({ url, data });
  if (Platform.OS === "web") return storage.set("snapshot", text);
  const target = file();
  if (!target.exists) target.create();
  target.write(text);
}
