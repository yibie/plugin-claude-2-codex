#!/usr/bin/env node
import { runCli } from "./cli";

try {
  process.exitCode = runCli(process.argv.slice(2));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
}
