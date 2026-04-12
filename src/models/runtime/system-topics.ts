export const SYSTEM_TOPICS = {
  ssh: "system-ssh",
  transferProgress: "transfer:progress",
  transferRetry: "transfer:retry",
  transferState: "transfer:state",
} as const;

export type SystemTopic = (typeof SYSTEM_TOPICS)[keyof typeof SYSTEM_TOPICS];
