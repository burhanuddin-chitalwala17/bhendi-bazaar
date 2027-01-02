/** Words for a spoken note (voice-input ux.md copy deck, ADR-0067), exactly as signed off. */

export const VOICE_COPY = {
  speak: "Speak instead of typing",
  /** The level meter and the progress line are read out as the words they stand for. */
  level: "Sound level",
  micBusy: "Your microphone is in use by another app. Close it and try again.",
  micUnsupported: "This browser can't record a voice note. Type it, or use your keyboard's own microphone.",
  stillWriting: "Your last note is still being written out.",
  stillTyping: "You can still type, or use your keyboard's own microphone.",

  starting: "Starting…",
  startingSlow: "Waiting for your browser to allow the microphone…",
  startingSlowHint: "Look beside the address bar for a microphone prompt and choose Allow. If none shows, check your computer's sound settings for a microphone.",
  cancel: "Cancel",
  recordingTitle: "Speak about your product",
  done: "Done",
  listening: (elapsed: string) => `${elapsed} of 2:00 · listening`,
  hint: "Speak in English, Hindi, Gujarati, Urdu or Hinglish. Tap Done when you've finished, or Start over.",
  startOver: "Start over",
  send: "Send",
  cantHear: "We can't hear you — speak closer to the phone.",
  secondsLeft: "15 seconds left",
  limitSent: "That's two minutes, so we sent it.",
  stoppedAt: (elapsed: string) => `Recording stopped at ${elapsed}.`,
  micStoppedAt: (elapsed: string) => `The microphone stopped at ${elapsed}.`,
  sendOrBin: "Send or bin your voice note first.",
  discardTitle: "Discard your voice note?",
  discard: "Discard",
  keepRecording: "Keep recording",
  /** Read out each 30 seconds of a recording (ux.md V2 phone/tablet/desktop). */
  announceTime: (elapsed: string) => `${elapsed} of 2:00`,

  writing: "Writing out your note…",
  stillWritingSlow: "Still writing it out — carry on, your words will appear here.",
  writtenOut: "Your note is written out",
  couldNot: "Couldn't write out your note just now.",
  tryAgain: "Try again",
  close: "Close",
  typeInstead: "Type instead",
  waitingForDraft: "Your note is saved on this phone. Add a photo or a name and it will be written out.",
  offline: "No connection. Your note is saved on this phone and will be written out when you're back online.",
  nothingHeard: "We didn't hear anything. Try again closer to the phone, or type it.",
  tooNoisy: "It was too noisy to make out. Try somewhere quieter, or type it.",

  fromVoice: "From your voice",
  writtenFromVoice: "Written from your voice note — correct any word. Your recording has been deleted.",
  partial: "We couldn't make out all of it — add anything missing.",
  overLimit: (n: number) => `${n}/2000 — shorten it to 2,000`,
  shorten: "Shorten your note to 2,000 characters first.",

  // The blocked microphone (V5): a sheet with the steps for the person's own browser.
  allowTitle: "Allow the microphone",
  blocked: "Your phone has blocked the microphone for Bhendi-Bazaar.Com.",
  stillBlocked: "Still blocked. Follow the steps above, then try again.",
  stepsChrome: "Tap the lock beside the address, then Permissions, then Microphone: Allow.",
  stepsSafari: "Tap aA beside the address, then Website Settings, then Microphone: Allow.",
  stepsOther: "Open your browser's settings for this site and allow the microphone.",

  // What a note's numbers become in the form (V4 Partial, Many items): rows the shop answers, never filled for them.
  heardTitle: "We heard some numbers — check them:",
  inStock: "In stock",
  twoPrices: (x: string, y: string) => `We heard two prices, ${x} and ${y}. Type the price.`,
} as const;
