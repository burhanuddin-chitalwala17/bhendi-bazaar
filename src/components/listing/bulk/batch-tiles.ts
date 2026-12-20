import { PHOTO_STATE, type BatchPhotoDTO } from "@server/listing/bulk/batch.types";

/** One photo as the pick screen draws it (B1): the device's own copy and the server's record, as one tile. */
export const TILE = { PICKED: "picked", WAITING: "waiting", UPLOADING: "uploading", UPLOADED: "uploaded", FAILED: "failed" } as const;
export type TileState = (typeof TILE)[keyof typeof TILE];

export interface LocalPhoto {
  clientKey: string;
  name: string;
  bytes: number;
  /** An object URL of the shrunk bytes. */
  preview: string;
  status: TileState;
}

export interface PickTile {
  clientKey: string;
  state: TileState;
  /** The shrunk copy held on this device, else the stored picture's URL; null when neither exists yet. */
  preview: string | null;
  stored: string | null;
}

/**
 * The tiles of a batch: the server's photos in their order, each taking this device's word for a send in hand, then what
 * is picked and not yet registered. A photo the server holds as `UPLOADED` is uploaded whatever the device remembers.
 */
export function tilesOf(server: readonly BatchPhotoDTO[], local: readonly LocalPhoto[]): PickTile[] {
  const own = new Map(local.map((photo) => [photo.clientKey, photo]));
  const known = new Set(server.map((photo) => photo.clientKey));
  const fromServer = server.map((photo): PickTile => {
    const mine = own.get(photo.clientKey);
    const state =
      photo.state === PHOTO_STATE.UPLOADED ? TILE.UPLOADED
      : mine?.status === TILE.UPLOADING ? TILE.UPLOADING
      : photo.state === PHOTO_STATE.FAILED && mine?.status !== TILE.WAITING ? TILE.FAILED
      : TILE.WAITING;
    return { clientKey: photo.clientKey, state, preview: mine?.preview ?? null, stored: photo.ref };
  });
  const picked = local.filter((photo) => !known.has(photo.clientKey)).map((photo): PickTile => ({ clientKey: photo.clientKey, state: photo.status, preview: photo.preview, stored: null }));
  return [...fromServer, ...picked];
}

export const countOf = (tiles: readonly PickTile[], state: TileState) => tiles.filter((tile) => tile.state === state).length;
