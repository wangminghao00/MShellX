export type RemoteFileInfo = {
  name: string;
  path: string;
  size: number;
  isDir: boolean;
  permissions: number;
  modified: number;
};

export type RemoteTextFile = {
  content: string;
  size: number;
};
