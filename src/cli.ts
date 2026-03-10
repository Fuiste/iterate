#!/usr/bin/env bun

import { runCli } from "./cli-runner";

const result = await runCli(process.argv.slice(2));

if (result.stdout) {
  process.stdout.write(`${result.stdout}\n`);
}

if (result.stderr) {
  process.stderr.write(`${result.stderr}\n`);
}

if (result.exitCode !== 0) {
  process.exit(result.exitCode);
}
