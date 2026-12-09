/**
 * Moving demo-mode work between computers. Without Supabase everything lives in
 * this browser (localStorage + IndexedDB), so a backup is one file holding the
 * data snapshot and every stored media file.
 *
 * File layout: "PWBK1\n" · uint32 LE manifest length · manifest JSON · blob bytes
 * back to back (sizes in the manifest). Binary, so videos don't grow by base64.
 * API keys and passwords are never part of it.
 */
import { localBlobs } from "@/lib/localBlobs";
import type { Snapshot } from "@/lib/repo/types";

const MAGIC = "PWBK1\n";
const DATA_KEY = "pw-creator-data-v1";

interface Manifest {
  app: "projectwo-creator";
  version: 1;
  exportedAt: string;
  data: Partial<Snapshot>;
  blobs: { key: string; type: string; size: number }[];
}

export interface BackupSummary {
  content: number;
  videos: number;
  media: number;
  bytes: number;
}

const LISTS = ["creators", "posts", "content", "trends", "videos", "media"] as const;

function readData(): Partial<Snapshot> {
  try {
    return JSON.parse(localStorage.getItem(DATA_KEY) || "{}") as Partial<Snapshot>;
  } catch {
    return {};
  }
}

/** Everything this browser holds, as one file. */
export async function createBackup(): Promise<{ blob: Blob; summary: BackupSummary }> {
  const data = readData();
  const keys = new Set((data.media ?? []).map((m) => m.localKey).filter((k): k is string => Boolean(k)));
  const parts: Blob[] = [];
  const blobs: Manifest["blobs"] = [];
  for (const key of keys) {
    const b = await localBlobs.get(key);
    if (!b) continue;
    blobs.push({ key, type: b.type, size: b.size });
    parts.push(b);
  }
  const manifest: Manifest = { app: "projectwo-creator", version: 1, exportedAt: new Date().toISOString(), data, blobs };
  const json = new TextEncoder().encode(JSON.stringify(manifest));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, json.length, true);
  const blob = new Blob([MAGIC, len, json, ...parts], { type: "application/octet-stream" });
  return { blob, summary: summarize(manifest, blob.size) };
}

function summarize(m: Manifest, bytes: number): BackupSummary {
  return { content: m.data.content?.length ?? 0, videos: m.data.videos?.length ?? 0, media: m.data.media?.length ?? 0, bytes };
}

async function readManifest(file: Blob): Promise<{ manifest: Manifest; offset: number }> {
  const head = new Uint8Array(await file.slice(0, MAGIC.length + 4).arrayBuffer());
  if (new TextDecoder().decode(head.slice(0, MAGIC.length)) !== MAGIC) throw new Error("Tohle není záloha Creatoru (soubor .pwbackup).");
  const len = new DataView(head.buffer).getUint32(MAGIC.length, true);
  const start = MAGIC.length + 4;
  const manifest = JSON.parse(await file.slice(start, start + len).text()) as Manifest;
  if (manifest.app !== "projectwo-creator") throw new Error("Tohle není záloha Creatoru.");
  return { manifest, offset: start + len };
}

function merge<T extends { id: string; updatedAt?: string }>(here: T[] = [], incoming: T[] = []): T[] {
  const map = new Map(here.map((x) => [x.id, x]));
  for (const item of incoming) {
    const cur = map.get(item.id);
    // Same item on both computers: keep the newer edit.
    if (!cur || (item.updatedAt ?? "") >= (cur.updatedAt ?? "")) map.set(item.id, item);
  }
  return [...map.values()];
}

/**
 * Adds a backup to what this browser already has (nothing here is deleted;
 * the same item on both sides keeps the newer version). Reload afterwards.
 */
export async function restoreBackup(file: Blob): Promise<BackupSummary> {
  const { manifest, offset } = await readManifest(file);
  let at = offset;
  for (const b of manifest.blobs) {
    await localBlobs.put(b.key, new Blob([file.slice(at, at + b.size)], { type: b.type }));
    at += b.size;
  }
  const here = readData();
  const incoming = manifest.data;
  const next: Partial<Snapshot> = { ...here };
  for (const k of LISTS) (next as Record<string, unknown>)[k] = merge(here[k] as { id: string }[] | undefined, incoming[k] as { id: string }[] | undefined);
  // Media files whose bytes were not in the backup can't be shown here.
  const stored = new Set(manifest.blobs.map((b) => b.key));
  next.media = (next.media ?? []).filter((m) => !incoming.media?.some((x) => x.id === m.id) || !m.localKey || stored.has(m.localKey));
  if (incoming.brand && (!here.brand || (incoming.brand.updatedAt ?? "") > (here.brand.updatedAt ?? ""))) next.brand = incoming.brand;
  localStorage.setItem(DATA_KEY, JSON.stringify(next));
  return summarize(manifest, file.size);
}

export const formatBytes = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} kB`);
