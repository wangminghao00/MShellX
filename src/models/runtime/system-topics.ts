export const SYSTEM_TOPICS = {
  scheduler: "system-scheduler",
  ssh: "system-ssh",
  sftp: "system-sftp",
  logger: "system-logger",
} as const;

export type SystemTopic = (typeof SYSTEM_TOPICS)[keyof typeof SYSTEM_TOPICS];
