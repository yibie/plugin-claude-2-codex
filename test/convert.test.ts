import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  convertClaudePlugin,
  discoverInstalledClaudePlugins,
  doctorCodexPlugin,
  installConvertedPlugin,
  migrateClaudePluginById,
  resolveMarketplacePluginSource,
  scanCommand,
} from "../src/converter";

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("scan reports supported and unsupported Claude plugin capabilities", () => {
  const fixturePath = path.resolve("fixtures/complex-plugin");
  const report = scanCommand(fixturePath);

  assert.equal(report.sourceName, "complex-security-plugin");
  assert.equal(report.summary.supportedCount, 2);
  assert.equal(report.summary.partialCount, 2);
  assert.equal(report.summary.unsupportedCount, 3);
  assert.ok(report.manualActions.length > 0);
});

test("convert copies supported assets and preserves unsupported artifacts", () => {
  const fixturePath = path.resolve("fixtures/complex-plugin");
  const outputPath = makeTempDir("cc2codex-convert-");
  const report = convertClaudePlugin(fixturePath, outputPath);

  assert.equal(report.summary.partialCount, 2);
  assert.ok(fs.existsSync(path.join(outputPath, ".codex-plugin", "plugin.json")));
  assert.ok(fs.existsSync(path.join(outputPath, "skills", "code-review", "SKILL.md")));
  assert.ok(fs.existsSync(path.join(outputPath, "skills", "command-release-notes", "SKILL.md")));
  assert.ok(fs.existsSync(path.join(outputPath, ".codex", "agents", "complex-security-plugin-security-reviewer.toml")));
  assert.ok(fs.existsSync(path.join(outputPath, ".mcp.json")));
  assert.ok(fs.existsSync(path.join(outputPath, "migration-artifacts", "agents", "security-reviewer.md")));
  assert.ok(fs.existsSync(path.join(outputPath, "migration-artifacts", "hooks", "hooks.json")));
  assert.ok(fs.existsSync(path.join(outputPath, "migration-artifacts", ".lsp.json")));
  assert.ok(fs.existsSync(path.join(outputPath, "migration-artifacts", "settings.json")));
});

test("generated command skills are emitted in cleaned Codex format", () => {
  const fixturePath = path.resolve("fixtures/complex-plugin");
  const outputPath = makeTempDir("cc2codex-command-format-");
  convertClaudePlugin(fixturePath, outputPath);

  const content = fs.readFileSync(path.join(outputPath, "skills", "command-release-notes", "SKILL.md"), "utf8");
  assert.match(content, /## When to use/);
  assert.match(content, /## Outcome/);
  assert.match(content, /## Instructions/);
  assert.doesNotMatch(content, /Generated Skill/);
  assert.doesNotMatch(content, /generated from Claude command/i);
});

test("generated subagents use concise Codex-native review instructions", () => {
  const fixturePath = path.resolve("fixtures/complex-plugin");
  const outputPath = makeTempDir("cc2codex-subagent-format-");
  convertClaudePlugin(fixturePath, outputPath);

  const content = fs.readFileSync(path.join(outputPath, ".codex", "agents", "complex-security-plugin-security-reviewer.toml"), "utf8");
  assert.match(content, /name = "complex-security-plugin-security-reviewer"/);
  assert.match(content, /description = "Code review specialist focused on bugs, regressions, and test gaps\."/);
  assert.match(content, /Findings first, ordered by severity/);
  assert.match(content, /If there are no findings, state exactly: No findings\./);
});

test("doctor validates generated Codex plugin output", () => {
  const fixturePath = path.resolve("fixtures/basic-plugin");
  const outputPath = makeTempDir("cc2codex-doctor-");
  convertClaudePlugin(fixturePath, outputPath);

  const result = doctorCodexPlugin(outputPath);
  assert.equal(result.ok, true);
  assert.equal(result.diagnostics[0]?.level, "info");
});

test("convert handles a docs-inspired real-world plugin fixture", () => {
  const fixturePath = path.resolve("fixtures/real-world-plugin");
  const outputPath = makeTempDir("cc2codex-real-world-");
  const report = convertClaudePlugin(fixturePath, outputPath);

  assert.equal(report.sourceName, "security-workflow-plugin");
  assert.equal(report.summary.supportedCount, 2);
  assert.equal(report.summary.partialCount, 2);
  assert.equal(report.summary.unsupportedCount, 3);
  assert.ok(fs.existsSync(path.join(outputPath, "skills", "security-checklist", "SKILL.md")));
  assert.ok(fs.existsSync(path.join(outputPath, "skills", "command-triage-pr", "SKILL.md")));
  assert.ok(fs.existsSync(path.join(outputPath, ".codex", "agents", "security-workflow-plugin-security-reviewer.toml")));
  assert.ok(fs.existsSync(path.join(outputPath, "migration-artifacts", "hooks", "hooks.json")));
  assert.ok(fs.existsSync(path.join(outputPath, "migration-artifacts", "agents", "security-reviewer.md")));
});

test("scan flags marketplace catalogs as unsupported plugin sources", () => {
  const fixturePath = path.resolve("fixtures/marketplace-plugin");
  const report = scanCommand(fixturePath);

  assert.equal(report.sourceName, "sample-marketplace");
  assert.equal(report.summary.supportedCount, 0);
  assert.equal(report.summary.partialCount, 0);
  assert.equal(report.summary.unsupportedCount, 1);
  assert.equal(report.unsupported[0]?.capability, "marketplace");
});

test("convert preserves marketplace catalogs as migration artifacts", () => {
  const fixturePath = path.resolve("fixtures/marketplace-plugin");
  const outputPath = makeTempDir("cc2codex-marketplace-");
  const report = convertClaudePlugin(fixturePath, outputPath);

  assert.equal(report.summary.unsupportedCount, 1);
  assert.ok(fs.existsSync(path.join(outputPath, ".codex-plugin", "plugin.json")));
  assert.ok(fs.existsSync(path.join(outputPath, "migration-artifacts", ".claude-plugin", "marketplace.json")));
});

test("install copies converted skills and agents into a Codex home with prefixing", () => {
  const fixturePath = path.resolve("fixtures/complex-plugin");
  const outputPath = makeTempDir("cc2codex-install-src-");
  const codexHome = makeTempDir("cc2codex-install-home-");
  convertClaudePlugin(fixturePath, outputPath);

  const result = installConvertedPlugin(outputPath, {
    codexHome,
    prefix: "demo-",
  });

  assert.ok(result.installedSkills.includes("demo-code-review"));
  assert.ok(result.installedAgents.includes("demo-complex-security-plugin-security-reviewer.toml"));
  assert.ok(fs.existsSync(path.join(codexHome, "skills", "demo-code-review", "SKILL.md")));
  assert.ok(fs.existsSync(path.join(codexHome, "agents", "demo-complex-security-plugin-security-reviewer.toml")));
});

test("discover reads installed Claude plugins from installed_plugins.json", () => {
  const root = makeTempDir("cc2codex-discover-");
  fs.writeFileSync(
    path.join(root, "installed_plugins.json"),
    JSON.stringify(
      {
        version: 2,
        plugins: {
          "superpowers@superpowers-marketplace": [
            {
              scope: "user",
              installPath: path.join(root, "cache", "superpowers-marketplace", "superpowers", "4.0.2"),
              version: "4.0.2",
              installedAt: "2025-12-26T08:13:04.685Z",
            },
          ],
        },
      },
      null,
      2,
    ),
  );
  fs.mkdirSync(path.join(root, "cache", "superpowers-marketplace", "superpowers", "4.0.2", ".claude-plugin"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "cache", "superpowers-marketplace", "superpowers", "4.0.2", ".claude-plugin", "plugin.json"),
    "{}",
  );

  const result = discoverInstalledClaudePlugins({ claudePluginsRoot: root });
  assert.equal(result.discovered.length, 1);
  assert.equal(result.discovered[0]?.pluginId, "superpowers@superpowers-marketplace");
  assert.equal(result.discovered[0]?.kind, "plugin");
});

test("resolve marketplace source from known marketplaces and marketplace manifest", () => {
  const root = makeTempDir("cc2codex-resolve-");
  const marketplaceRoot = path.join(root, "marketplaces", "demo-marketplace");
  fs.mkdirSync(path.join(marketplaceRoot, ".claude-plugin"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "known_marketplaces.json"),
    JSON.stringify(
      {
        "demo-marketplace": {
          installLocation: marketplaceRoot,
        },
      },
      null,
      2,
    ),
  );
  fs.writeFileSync(
    path.join(marketplaceRoot, ".claude-plugin", "marketplace.json"),
    JSON.stringify(
      {
        plugins: [
          {
            name: "demo-plugin",
            source: {
              source: "url",
              url: "file://" + path.resolve("fixtures/basic-plugin"),
            },
          },
        ],
      },
      null,
      2,
    ),
  );

  const result = resolveMarketplacePluginSource("demo-plugin@demo-marketplace", { claudePluginsRoot: root });
  assert.equal(result?.sourceUrl, "file://" + path.resolve("fixtures/basic-plugin"));
});

test("migrate can fetch from marketplace file source, convert, and install", () => {
  const root = makeTempDir("cc2codex-migrate-");
  const marketplaceRoot = path.join(root, "marketplaces", "demo-marketplace");
  const outPath = path.join(root, "out");
  const codexHome = path.join(root, "codex-home");
  fs.mkdirSync(path.join(marketplaceRoot, ".claude-plugin"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "known_marketplaces.json"),
    JSON.stringify(
      {
        "demo-marketplace": {
          installLocation: marketplaceRoot,
        },
      },
      null,
      2,
    ),
  );
  fs.writeFileSync(path.join(root, "installed_plugins.json"), JSON.stringify({ version: 2, plugins: {} }, null, 2));
  fs.writeFileSync(
    path.join(marketplaceRoot, ".claude-plugin", "marketplace.json"),
    JSON.stringify(
      {
        plugins: [
          {
            name: "demo-plugin",
            source: {
              source: "url",
              url: "file://" + path.resolve("fixtures/basic-plugin"),
            },
          },
        ],
      },
      null,
      2,
    ),
  );

  const result = migrateClaudePluginById("demo-plugin@demo-marketplace", {
    claudePluginsRoot: root,
    outPath,
    install: true,
    codexHome,
    prefix: "demo-",
  });

  assert.equal(result.fetched, true);
  assert.ok(fs.existsSync(path.join(outPath, ".codex-plugin", "plugin.json")));
  assert.ok(fs.existsSync(path.join(codexHome, "skills", "demo-hello", "SKILL.md")));
});

test("adopt path can omit outPath and use a temporary output directory", () => {
  const root = makeTempDir("cc2codex-adopt-");
  const marketplaceRoot = path.join(root, "marketplaces", "demo-marketplace");
  fs.mkdirSync(path.join(marketplaceRoot, ".claude-plugin"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "known_marketplaces.json"),
    JSON.stringify(
      {
        "demo-marketplace": {
          installLocation: marketplaceRoot,
        },
      },
      null,
      2,
    ),
  );
  fs.writeFileSync(path.join(root, "installed_plugins.json"), JSON.stringify({ version: 2, plugins: {} }, null, 2));
  fs.writeFileSync(
    path.join(marketplaceRoot, ".claude-plugin", "marketplace.json"),
    JSON.stringify(
      {
        plugins: [
          {
            name: "demo-plugin",
            source: {
              source: "url",
              url: "file://" + path.resolve("fixtures/basic-plugin"),
            },
          },
        ],
      },
      null,
      2,
    ),
  );

  const result = migrateClaudePluginById("demo-plugin@demo-marketplace", {
    claudePluginsRoot: root,
  });

  assert.match(result.convertedTo, /cc2codex-adopt-demo-plugin-demo-marketplace-/);
  assert.ok(fs.existsSync(path.join(result.convertedTo, ".codex-plugin", "plugin.json")));
});

// A command that merely MENTIONS Claude, or contains a path, must still convert.
//
// The two tokens this pins ("/" and "claude") matched unconditionally: every
// command markdown contains a slash, and every command in a plugin installed
// under ~/.claude/plugins references that path. With both counted, the ">2"
// threshold collapsed to "does this file contain the word agent or hook", so a
// command was blocked or converted on incidental vocabulary rather than on
// whether it could actually be converted.
//
// Measured against a real 30-command plugin: 15 were blocked, and EVERY one
// reported its matches as "(/, claude, agent)" or "(/, claude, hook)" — the same
// two non-signals plus one real token. Dropping them converts 27 of 30 and still
// blocks the three that genuinely orchestrate hooks and subagents.
test("a command is not blocked by tokens that every command contains", () => {
  const pluginDir = makeTempDir("cc2codex-tokens-");
  fs.mkdirSync(path.join(pluginDir, ".claude-plugin"), { recursive: true });
  fs.mkdirSync(path.join(pluginDir, "commands"), { recursive: true });
  fs.writeFileSync(
    path.join(pluginDir, ".claude-plugin", "plugin.json"),
    JSON.stringify({ name: "token-fixture" }),
  );

  // A slash, the word "claude", and exactly one real token. Previously blocked
  // by the two non-signals; must convert.
  fs.writeFileSync(
    path.join(pluginDir, "commands", "ordinary.md"),
    "# Ordinary\n\nRun `~/.claude/plugins/x/scripts/do.sh`, then tell the agent what happened.\n",
  );
  // Three genuine tokens and nothing incidental. Must stay blocked.
  fs.writeFileSync(
    path.join(pluginDir, "commands", "claude-native.md"),
    "# Native\n\nRegister a hook, list the hooks, then hand off to a subagent via agents.\n",
  );

  const report = scanCommand(pluginDir);
  const commands = report.detectedCapabilities.find((c) => c.capability === "commands");
  if (!commands) throw new Error("expected a commands capability");
  const details = (commands.details ?? []).map(String);
  const detail = (name: string): string => details.find((d) => d.includes(name)) ?? "";

  assert.match(detail("ordinary.md"), /can be rewritten/);
  assert.match(detail("claude-native.md"), /Claude-specific/);
  // The negative half. Without it, a classifier that converted EVERYTHING would
  // satisfy the assertion above and still be wrong.
  assert.doesNotMatch(detail("claude-native.md"), /can be rewritten/);
});
