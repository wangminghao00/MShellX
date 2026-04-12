export type RemoteFileInfo = {
  name: string;
  path: string;
  size: number;
  isDir: boolean;
  permissions: number;
  modified: number;
  uid: number | null;
  gid: number | null;
};

export type RemoteTextFile = {
  content: string;
  size: number;
};
