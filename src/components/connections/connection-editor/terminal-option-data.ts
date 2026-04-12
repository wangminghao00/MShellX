export type TerminalOption = {
  value: string;
  label: string;
};

const option = (value: string, label = value): TerminalOption => ({
  value,
  label,
});

export const TERMINAL_ENCODING_OPTIONS = {
  terminal: [
    option("utf-8", "UTF-8"),
    option("gbk", "GBK"),
    option("gb18030", "GB18030"),
    option("latin1", "Latin-1"),
  ],
  legacyShell: [
    option("utf-8", "UTF-8"),
    option("gbk", "GBK"),
    option("latin1", "Latin-1"),
    option("cp437", "CP437"),
  ],
  serial: [
    option("utf-8", "UTF-8"),
    option("gbk", "GBK"),
    option("ascii", "ASCII"),
    option("latin1", "Latin-1"),
  ],
} as const;

export const TERMINAL_TYPE_OPTIONS = [
  option("xterm-256color"),
  option("xterm"),
  option("vt100"),
  option("ansi"),
] as const;
