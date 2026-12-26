/** The side of the small picture on the line, in pixels: it shows at 40px, so twice that is sharp on a phone. */
const SIDE = 80;
const GIVE_UP_MS = 8_000;

/**
 * One frame of the picked video, drawn on the phone (video-input D4): the file goes to a hidden `<video>`, a frame to a canvas, and
 * the answer is a small data link, so no object URL outlives the call. Null where the browser cannot or the file will not open: the
 * line then keeps its icon. Never throws, and nothing waits on it.
 */
export function drawVideoFrame(file: File, giveUpMs = GIVE_UP_MS): Promise<string | null> {
  return new Promise((resolve) => {
    let url: string | null = null;
    let element: HTMLVideoElement | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (answer: string | null) => {
      clearTimeout(timer);
      if (element) {
        element.onloadeddata = element.onseeked = element.onerror = null;
        element.removeAttribute("src");
      }
      if (url) URL.revokeObjectURL(url);
      url = null;
      resolve(answer);
    };
    try {
      if (typeof document === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return resolve(null);
      element = document.createElement("video");
      url = URL.createObjectURL(file);
      timer = setTimeout(() => finish(null), giveUpMs);
      element.muted = true;
      element.preload = "auto";
      element.playsInline = true;
      const draw = () => {
        try {
          const video = element!;
          if (!video.videoWidth || !video.videoHeight) return finish(null);
          const scale = SIDE / Math.min(video.videoWidth, video.videoHeight);
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
          canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
          const context = canvas.getContext("2d");
          if (!context) return finish(null);
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const picture = canvas.toDataURL("image/jpeg", 0.7);
          finish(picture.startsWith("data:image/") ? picture : null);
        } catch {
          finish(null);
        }
      };
      element.onloadeddata = () => {
        // A frame a little in, not the black first one; a clip too short to seek is drawn where it is.
        const length = element!.duration;
        if (Number.isFinite(length) && length > 0.2) element!.currentTime = Math.min(1, length / 2);
        else draw();
      };
      element.onseeked = draw;
      element.onerror = () => finish(null);
      element.src = url;
    } catch {
      finish(null);
    }
  });
}
