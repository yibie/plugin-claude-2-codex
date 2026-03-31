import { convertClaudePlugin, discoverInstalledClaudePlugins, doctorCodexPlugin, installConvertedPlugin, migrateClaudePluginById, scanCommand } from "./converter";

function printUsage(): void {
  console.log(
    [
      "Usage:",
      "  cc2codex discover [--claude-plugins-root <path>]",
      "  cc2codex adopt <plugin-id> [--out <codex-plugin-path>] [--install] [--prefix <value>] [--force] [--claude-plugins-root <path>] [--codex-home <path>]",
      "  cc2codex migrate <plugin-id> [--out <codex-plugin-path>] [--install] [--prefix <value>] [--force] [--claude-plugins-root <path>] [--codex-home <path>]",
      "  cc2codex scan <claude-plugin-path>",
      "  cc2codex convert <claude-plugin-path> --out <codex-plugin-path> [--strict]",
      "  cc2codex install <converted-plugin-path> [--codex-home <path>] [--prefix <value>] [--force]",
      "  cc2codex doctor <codex-plugin-path>",
    ].join("\n"),
  );
}

function requireValue(args: string[], index: number, flag: string): string {
  const value = args[index + 1];
  if (!value) {
    throw new Error(`Missing value after ${flag}`);
  }

  return value;
}

export function runCli(argv: string[]): number {
  const [command, ...rest] = argv;

  if (!command || command === "--help" || command === "-h") {
    printUsage();
    return 0;
  }

  if (command === "scan") {
    const target = rest[0];
    if (!target) {
      throw new Error("scan requires <claude-plugin-path>");
    }

    console.log(JSON.stringify(scanCommand(target), null, 2));
    return 0;
  }

  if (command === "discover") {
    let claudePluginsRoot = "";
    for (let index = 0; index < rest.length; index += 1) {
      const arg = rest[index];
      if (arg === "--claude-plugins-root") {
        claudePluginsRoot = requireValue(rest, index, "--claude-plugins-root");
        index += 1;
      }
    }

    const result = discoverInstalledClaudePlugins({
      claudePluginsRoot: claudePluginsRoot || undefined,
    });
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  if (command === "convert") {
    const target = rest[0];
    if (!target) {
      throw new Error("convert requires <claude-plugin-path>");
    }

    let outPath = "";
    let strict = false;
    for (let index = 1; index < rest.length; index += 1) {
      const arg = rest[index];
      if (arg === "--out") {
        outPath = requireValue(rest, index, "--out");
        index += 1;
      } else if (arg === "--strict") {
        strict = true;
      }
    }

    if (!outPath) {
      throw new Error("convert requires --out <codex-plugin-path>");
    }

    const report = convertClaudePlugin(target, outPath, { strict });
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }

  if (command === "adopt" || command === "migrate") {
    const pluginId = rest[0];
    if (!pluginId) {
      throw new Error(`${command} requires <plugin-id>`);
    }

    let outPath = "";
    let install = false;
    let codexHome = "";
    let prefix = "";
    let force = false;
    let claudePluginsRoot = "";

    for (let index = 1; index < rest.length; index += 1) {
      const arg = rest[index];
      if (arg === "--out") {
        outPath = requireValue(rest, index, "--out");
        index += 1;
      } else if (arg === "--install") {
        install = true;
      } else if (arg === "--codex-home") {
        codexHome = requireValue(rest, index, "--codex-home");
        index += 1;
      } else if (arg === "--prefix") {
        prefix = requireValue(rest, index, "--prefix");
        index += 1;
      } else if (arg === "--force") {
        force = true;
      } else if (arg === "--claude-plugins-root") {
        claudePluginsRoot = requireValue(rest, index, "--claude-plugins-root");
        index += 1;
      }
    }

    const result = migrateClaudePluginById(pluginId, {
      outPath: outPath || undefined,
      install,
      codexHome: codexHome || undefined,
      prefix,
      force,
      claudePluginsRoot: claudePluginsRoot || undefined,
    });
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  if (command === "doctor") {
    const target = rest[0];
    if (!target) {
      throw new Error("doctor requires <codex-plugin-path>");
    }

    const result = doctorCodexPlugin(target);
    console.log(JSON.stringify(result, null, 2));
    return result.ok ? 0 : 1;
  }

  if (command === "install") {
    const target = rest[0];
    if (!target) {
      throw new Error("install requires <converted-plugin-path>");
    }

    let codexHome = "";
    let prefix = "";
    let force = false;
    for (let index = 1; index < rest.length; index += 1) {
      const arg = rest[index];
      if (arg === "--codex-home") {
        codexHome = requireValue(rest, index, "--codex-home");
        index += 1;
      } else if (arg === "--prefix") {
        prefix = requireValue(rest, index, "--prefix");
        index += 1;
      } else if (arg === "--force") {
        force = true;
      }
    }

    const result = installConvertedPlugin(target, { codexHome: codexHome || undefined, prefix, force });
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  throw new Error(`Unknown command: ${command}`);
}
