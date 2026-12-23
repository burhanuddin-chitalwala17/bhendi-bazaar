import { deleteObject, headObject, presignPut, readObject } from "@server/content/private-media/private-object-store";
import { VOICE_MAX_BYTES } from "@server/content/voice/voice.types";

/**
 * A voice note's view of the private store (voice-input D1), which video-input moved to `content/private-media/`: the same four
 * calls under their old names, with a note's size cap. Only `content/voice/` imports this.
 */

/** Permission to write one recording of one type at one key, for ten minutes. */
export const presignVoiceUpload = (objectKey: string, contentType: string): Promise<string> => presignPut(objectKey, contentType);

/** What the store holds at a key, or null when nothing does. */
export const headVoice = (objectKey: string) => headObject(objectKey);

/** The bytes, for the job. Past 3 MB it refuses without reading the body. */
export const readVoice = (objectKey: string): Promise<Buffer> => readObject(objectKey, VOICE_MAX_BYTES);

/** Remove a recording. A key already gone is success. */
export const deleteVoice = (objectKey: string): Promise<void> => deleteObject(objectKey);
