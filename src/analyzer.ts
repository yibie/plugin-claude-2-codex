import { PluginIR, CapabilityFinding, ConversionPlan, PluginEntry } from "./types";
import { readTextIfExists } from "./utils";

const COMMAND_TOKENS = [
  // "/" and "claude" removed: neither discriminates. Every command markdown
  // contains a slash, and every Smithers command references
  // ~/.claude/plugins/... — so both matched unconditionally and the ">2"
  // threshold collapsed to "does this file contain the word agent or hook".
  "hook",
  "hooks",
  "agent",
  "agents",
  "plugin-dir",
  "reload-plugins",
];

function isMarkdownFile(entry: PluginEntry): boolean {
  return entry.name.toLowerCase().endsWith(".md");
}

function classifyCommand(entry: PluginEntry): { convertible: boolean; reason: string } {
  const content = readTextIfExists(entry.absolutePath);

  if (content === null) {
    return { convertible: false, reason: "Command file could not be read." };
  }

  if (!entry.name.toLowerCase().endsWith(".md")) {
    return { convertible: false, reason: "Only Markdown commands are convertible in v1." };
  }

  const lower = content.toLowerCase();
  const matched = COMMAND_TOKENS.filter((token) => lower.includes(token));
  if (matched.length > 2) {
    return {
      convertible: false,
      reason: `Command depends on Claude-specific behavior (${matched.slice(0, 3).join(", ")}).`,
    };
  }

  return { convertible: true, reason: "Command can be rewritten as a generated Codex skill stub." };
}

function makeFinding(
  capability: string,
  status: CapabilityFinding["status"],
  summary: string,
  entries: string[] = [],
  details: string[] = [],
): CapabilityFinding {
  return { capability, status, summary, entries, details };
}

export function analyzePlugin(ir: PluginIR): ConversionPlan {
  const findings: CapabilityFinding[] = [];
  const generatedSkills: ConversionPlan["generatedSkills"] = [];
  const manualActions: string[] = [];

  if (ir.marketplacePath && !ir.manifestPath) {
    manualActions.push("Marketplace catalogs are not directly convertible to a single Codex plugin; convert each referenced Claude plugin separately.");
    findings.push(
      makeFinding(
        "marketplace",
        "unsupported",
        "Claude marketplace catalogs describe multiple installable plugins and do not map to a single Codex plugin package.",
        [".claude-plugin/marketplace.json"],
        (ir.marketplace?.plugins ?? []).map((plugin) => {
          const name = plugin.name ?? "unknown-plugin";
          const version = plugin.version ?? "unknown-version";
          const url = plugin.source?.url ?? "unknown-source";
          return `${name}@${version}: ${url}`;
        }),
      ),
    );
  }

  if (ir.skills.length > 0) {
    findings.push(
      makeFinding(
        "skills",
        "supported",
        "Claude skills can be copied directly into Codex plugin skills.",
        ir.skills.map((entry) => entry.relativePath),
      ),
    );
  }

  if (ir.mcpConfigPath) {
    findings.push(
      makeFinding("mcp", "supported", "Plugin root .mcp.json can be reused by Codex.", [".mcp.json"]),
    );
  }

  if (ir.commands.length > 0) {
    const convertible: string[] = [];
    const blocked: string[] = [];

    for (const entry of ir.commands) {
      const result = classifyCommand(entry);
      if (result.convertible) {
        generatedSkills.push({ source: entry, folderName: "" });
        convertible.push(`${entry.relativePath}: ${result.reason}`);
      } else {
        blocked.push(`${entry.relativePath}: ${result.reason}`);
      }
    }

    if (convertible.length > 0) {
      manualActions.push("Review generated command-derived skills before publishing.");
      findings.push(
        makeFinding(
          "commands",
          "partial",
          "Markdown commands can be migrated as generated skills, but slash-command semantics are not preserved.",
          ir.commands.map((entry) => entry.relativePath),
          [...convertible, ...blocked],
        ),
      );
    } else {
      manualActions.push("Rewrite Claude commands manually as Codex skills.");
      findings.push(
        makeFinding(
          "commands",
          "unsupported",
          "Detected commands but none were safely convertible to Codex skills.",
          ir.commands.map((entry) => entry.relativePath),
          blocked,
        ),
      );
    }
  }

  if (ir.agents.length > 0) {
    const convertible = ir.agents.filter(isMarkdownFile);
    const blocked = ir.agents.filter((entry) => !isMarkdownFile(entry));

    if (convertible.length > 0) {
      manualActions.push("Review generated Codex subagents before publishing; plugin packaging support may still require manual installation.");
      findings.push(
        makeFinding(
          "agents",
          "partial",
          "Claude Markdown agents can be rewritten as Codex subagents, but installation may still be manual.",
          ir.agents.map((entry) => entry.relativePath),
          blocked.map((entry) => `${entry.relativePath}: Only Markdown agents are convertible in v1.`),
        ),
      );
    } else {
      manualActions.push("Recreate Claude agents with Codex-native subagent files.");
      findings.push(
        makeFinding(
          "agents",
          "unsupported",
          "Detected agents but none were safely convertible to Codex subagents.",
          ir.agents.map((entry) => entry.relativePath),
          blocked.map((entry) => `${entry.relativePath}: Only Markdown agents are convertible in v1.`),
        ),
      );
    }
  }

  if (ir.hooks.length > 0) {
    manualActions.push("Port Claude hooks manually to Codex hooks or external automation.");
    findings.push(
      makeFinding(
        "hooks",
        "unsupported",
        "Claude plugin hooks do not have a direct Codex plugin package equivalent.",
        ir.hooks.map((entry) => entry.relativePath),
      ),
    );
  }

  if (ir.lspConfigPath) {
    manualActions.push("Install or document LSP requirements separately; Codex plugin packaging does not expose a .lsp.json entry.");
    findings.push(
      makeFinding(
        "lsp",
        "unsupported",
        "Claude .lsp.json is preserved as an artifact only.",
        [".lsp.json"],
      ),
    );
  }

  if (ir.settingsPath) {
    manualActions.push("Review settings.json manually; Codex plugins do not expose plugin-root settings.json in the public manifest docs.");
    findings.push(
      makeFinding(
        "settings",
        "unsupported",
        "Claude plugin settings.json is preserved as an artifact only.",
        ["settings.json"],
      ),
    );
  }

  if (findings.length === 0) {
    findings.push(
      makeFinding(
        "metadata",
        "supported",
        "No optional components detected; only plugin metadata will be converted.",
      ),
    );
  }

  return {
    supported: findings.filter((finding) => finding.status === "supported"),
    partial: findings.filter((finding) => finding.status === "partial"),
    unsupported: findings.filter((finding) => finding.status === "unsupported"),
    generatedSkills,
    manualActions,
  };
}
