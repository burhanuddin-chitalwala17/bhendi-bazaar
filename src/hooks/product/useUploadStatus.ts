import { useEffect, useState } from "react";

/**
 * What the gallery tells its form about an upload: whether one is running and how many files of the last one did
 * not go up, so "Write it for me" waits and a failed photo reads as one that was not uploaded (assist A13).
 */
export function useUploadStatus(onUploading?: (busy: boolean, failed: number) => void) {
  const [isUploading, setIsUploading] = useState(false);
  const [failedCount, setFailedCount] = useState(0);
  useEffect(() => onUploading?.(isUploading, failedCount), [isUploading, failedCount, onUploading]);
  return { isUploading, setIsUploading, failedCount, setFailedCount };
}
