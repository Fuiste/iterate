export interface ParsedArgs {
  readonly command: string | undefined;
  readonly positionals: ReadonlyArray<string>;
  readonly flags: Readonly<Record<string, string | boolean>>;
}

export const parseArgs = (argv: ReadonlyArray<string>): ParsedArgs => {
  const [command, ...rest] = argv;
  const positionals: Array<string> = [];
  const flags: Record<string, string | boolean> = {};

  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];
    if (!token) {
      continue;
    }

    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = rest[index + 1];

      if (!next || next.startsWith("--")) {
        flags[key] = true;
        continue;
      }

      flags[key] = next;
      index += 1;
      continue;
    }

    positionals.push(token);
  }

  return {
    command,
    positionals,
    flags,
  };
};

export const readStringFlag = (
  args: ParsedArgs,
  key: string,
): string | undefined => {
  const value = args.flags[key];
  return typeof value === "string" ? value : undefined;
};

export const readBooleanFlag = (args: ParsedArgs, key: string): boolean =>
  args.flags[key] === true;
