export const JARVIS_ACTION_TYPES = [
  'OPEN_APPLICATION',
  'CREATE_REMINDER',
  'LOCK_SCREEN',
  'TAKE_SCREENSHOT',
] as const;

export type JarvisActionType = (typeof JARVIS_ACTION_TYPES)[number];
