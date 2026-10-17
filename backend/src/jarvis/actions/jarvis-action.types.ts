export const JARVIS_ACTION_TYPES = [
  'OPEN_APPLICATION',
  'CREATE_REMINDER',
  'SEND_MESSAGE',
  'CUSTOM',
] as const;

export type JarvisActionType = (typeof JARVIS_ACTION_TYPES)[number];
