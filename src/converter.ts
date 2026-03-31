import * as path from "node:path";
import * as fs from "node:fs";
import * as os from "node:os";
import { spawnSync } from "node:child_process";
import { analyzePlugin } from "./analyzer";
import { buildMigrationReport, renderReportMarkdown } from "./reporter";
import { scanClaudePlugin } from "./scanner";
import {
  ClaudePluginManifest,
  ConvertOptions,
  DiscoverOptions,
  DiscoverResult,
  DoctorDiagnostic,
  DoctorResult,
  GeneratedFile,
  InstallOptions,
  InstallResult,
  MarketplacePluginSource,
  MigrateByIdOptions,
  MigrateByIdResult,
} from "./types";
import {
  copyFileOrDirectory,
  ensureDir,
  fileExists,
  readJsonFile,
  readTextIfExists,
  removeFileOrDirectory,
  sanitizeName,
  titleFromKebab,
  uniqueName,
  writeJsonFile,
  writeTextFile,
} from "./utils";

function normalizeAuthor(author: ClaudePluginManifest["author"]): ClaudePluginManifest["author"] {
  if (!author) {
    return undefined;
  }

  if (typeof author === "string") {
    return { name: author };
  }

  return author;
}

function makeGeneratedSkillContent(commandName: string, relativePath: string, sourceContent: string): string {
  const parsed = parseClaudeCommand(sourceContent);
  const description = parsed.description ?? `Trigger ${commandName} workflow.`;

  const lines = [
    "---",
    `name: ${commandName}`,
    `description: ${description}`,
    "---",
    "",
    "## When to use",
    "",
  ];

  if (parsed.description) {
    lines.push(parsed.description);
  } else {
    lines.push(`Use this skill when you want to run the ${commandName} workflow.`);
  }

  lines.push("");
  lines.push("## Outcome");

  if (parsed.targetSkill) {
    lines.push(`- ${parsed.targetSkill} is activated`);
    lines.push("- The workflow follows that skill");
    lines.push("- Progress stops when the delegated workflow completes or becomes blocked");
  } else {
    lines.push("- The command intent is restated as a Codex skill workflow");
    lines.push("- The workflow is ready for direct use in Codex");
    lines.push("- Progress stops when the task completes or becomes blocked");
  }

  lines.push("");
  lines.push("## Instructions");

  if (parsed.targetSkill) {
    lines.push(`1. Invoke \`${parsed.targetSkill}\`.`);
    lines.push("2. Follow that skill as the source of truth.");
    lines.push("3. Stop and report when the workflow completes or becomes blocked.");
  } else {
    lines.push("1. Follow the workflow below.");
    lines.push("2. Treat these instructions as the source of truth.");
    lines.push("3. Stop and report when the workflow completes or becomes blocked.");
    lines.push("");
    lines.push(parsed.body);
  }

  lines.push("");
  return lines.join("\n");
}

interface ParsedClaudeAgent {
  name: string;
  description: string;
  model: string | null;
  body: string;
}

interface ParsedClaudeCommand {
  description: string | null;
  body: string;
  targetSkill: string | null;
}

function getManifestLikeMetadata(sourceName: string, ir: ReturnType<typeof scanClaudePlugin>): ClaudePluginManifest {
  if (ir.manifest) {
    return ir.manifest;
  }

  if (ir.marketplace) {
    return {
      name: ir.marketplace.name ?? sourceName,
      description: ir.marketplace.metadata?.description ?? `Marketplace catalog migrated from Claude plugin source ${sourceName}.`,
      version: ir.marketplace.metadata?.version ?? "0.1.0",
      author: ir.marketplace.owner,
    };
  }

  return {
    name: sourceName,
  };
}

function parseClaudeAgent(sourcePath: string, sourceContent: string): ParsedClaudeAgent {
  const match = sourceContent.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const body = (match ? match[2] : sourceContent).trim();
  const defaultName = sanitizeName(path.basename(sourcePath, path.extname(sourcePath)));
  const defaults: ParsedClaudeAgent = {
    name: defaultName,
    description: `Migrated from Claude agent ${path.basename(sourcePath)}.`,
    model: null,
    body,
  };

  if (!match) {
    return defaults;
  }

  const frontmatter = match[1];
  const lines = frontmatter.split("\n");
  let currentMultilineKey = "";
  const multilineBuffer: string[] = [];

  const flushMultiline = () => {
    if (!currentMultilineKey) {
      return;
    }

    const value = multilineBuffer.join("\n").trim();
    if (currentMultilineKey === "description" && value) {
      defaults.description = value;
    }
    currentMultilineKey = "";
    multilineBuffer.length = 0;
  };

  for (const line of lines) {
    if (currentMultilineKey) {
      if (line.startsWith("  ") || line.startsWith("\t") || line.length === 0) {
        multilineBuffer.push(line.replace(/^  /, ""));
        continue;
      }

      flushMultiline();
    }

    const keyValueMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!keyValueMatch) {
      continue;
    }

    const [, key, rawValue] = keyValueMatch;
    if (rawValue === "|") {
      currentMultilineKey = key;
      continue;
    }

    const value = rawValue.trim();
    if (key === "name" && value) {
      defaults.name = sanitizeName(value);
    } else if (key === "description" && value) {
      defaults.description = value.replace(/^["']|["']$/g, "");
    } else if (key === "model" && value && value !== "inherit") {
      defaults.model = value;
    }
  }

  flushMultiline();

  return defaults;
}

function parseClaudeCommand(sourceContent: string): ParsedClaudeCommand {
  const match = sourceContent.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const body = (match ? match[2] : sourceContent).trim();
  const parsed: ParsedClaudeCommand = {
    description: null,
    body,
    targetSkill: null,
  };

  if (match) {
    for (const line of match[1].split("\n")) {
      const keyValueMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (!keyValueMatch) {
        continue;
      }

      const [, key, rawValue] = keyValueMatch;
      if (key === "description" && rawValue.trim()) {
        parsed.description = rawValue.trim().replace(/^["']|["']$/g, "");
      }
    }
  }

  const skillMatch = body.match(/Invoke the ([A-Za-z0-9:_-]+) skill/i);
  if (skillMatch) {
    parsed.targetSkill = skillMatch[1].replace(":", "-");
  }

  return parsed;
}

function escapeTomlMultiline(value: string): string {
  return value.replace(/"""/g, '\\"\\"\\"');
}

function makeSubagentToml(agentName: string, agent: ParsedClaudeAgent): string {
  const lines = [
    `name = "${agentName}"`,
    'description = "Code review specialist focused on bugs, regressions, and test gaps."',
  ];

  if (agent.model) {
    lines.push(`model = "${agent.model.replace(/"/g, '\\"')}"`);
  }

  lines.push(
    `developer_instructions = """You are a Codex code review subagent.

Review focus:
- Bugs and functional correctness issues
- Behavioral regressions
- Missing tests for changed behavior
- Security or performance risks when material

Output rules:
- Findings first, ordered by severity: Critical, High, Medium, Low.
- For each finding include: file path and line, impact, and fix recommendation.
- Keep findings concise and actionable.
- Add a brief summary only after findings.
- If there are no findings, state exactly: No findings.
- When no findings exist, still note residual risks or testing gaps briefly.
"""`,
  );
  lines.push("");
  return lines.join("\n");
}

function createManifest(sourceName: string, manifest: ClaudePluginManifest | null, hasSkills: boolean, hasMcp: boolean) {
  const name = sanitizeName(manifest?.name ?? sourceName);
  const author = normalizeAuthor(manifest?.author);
  const codexManifest: Record<string, unknown> = {
    name,
    version: manifest?.version ?? "0.1.0",
    description: manifest?.description ?? `Migrated from Claude plugin ${sourceName}.`,
  };

  if (author) {
    codexManifest.author = author;
  }
  if (manifest?.homepage) {
    codexManifest.homepage = manifest.homepage;
  }
  if (manifest?.repository) {
    codexManifest.repository = manifest.repository;
  }
  if (manifest?.license) {
    codexManifest.license = manifest.license;
  }
  if (manifest?.keywords && manifest.keywords.length > 0) {
    codexManifest.keywords = manifest.keywords;
  }
  if (hasSkills) {
    codexManifest.skills = "./skills/";
  }
  if (hasMcp) {
    codexManifest.mcpServers = "./.mcp.json";
  }

  codexManifest.interface = {
    displayName: titleFromKebab(name),
    shortDescription: manifest?.description ?? "Migrated Codex plugin",
    developerName: author && typeof author !== "string" ? author.name ?? titleFromKebab(name) : titleFromKebab(name),
  };

  return codexManifest;
}

function copyUnsupportedArtifact(sourceRoot: string, outputRoot: string, relativePath: string, generatedFiles: GeneratedFile[]): void {
  const sourcePath = path.join(sourceRoot, relativePath);
  const targetPath = path.join(outputRoot, "migration-artifacts", relativePath);
  copyFileOrDirectory(sourcePath, targetPath);
  generatedFiles.push({
    path: path.relative(outputRoot, targetPath),
    reason: "Preserved unsupported Claude plugin component for manual migration.",
  });
}

export function convertClaudePlugin(sourcePath: string, outputPath: string, options: ConvertOptions = {}) {
  const ir = scanClaudePlugin(sourcePath);
  const plan = analyzePlugin(ir);
  const outputRoot = path.resolve(outputPath);
  const generatedFiles: GeneratedFile[] = [];

  if (options.strict && (plan.partial.length > 0 || plan.unsupported.length > 0)) {
    throw new Error("Strict mode refused conversion because partial or unsupported capabilities were detected.");
  }

  ensureDir(outputRoot);
  ensureDir(path.join(outputRoot, ".codex-plugin"));

  const copiedSkillNames = new Set<string>();
  for (const skill of ir.skills) {
    const folderName = uniqueName(skill.name, copiedSkillNames);
    const targetPath = path.join(outputRoot, "skills", folderName);
    copyFileOrDirectory(skill.absolutePath, targetPath);
    generatedFiles.push({
      path: path.relative(outputRoot, targetPath),
      reason: "Copied Claude skill into Codex plugin skills.",
    });
  }

  for (const generated of plan.generatedSkills) {
    const sourceContent = readTextIfExists(generated.source.absolutePath);
    if (sourceContent === null) {
      continue;
    }

    const folderName = uniqueName(`command-${sanitizeName(generated.source.name.replace(/\.md$/i, ""))}`, copiedSkillNames);
    const skillDir = path.join(outputRoot, "skills", folderName);
    ensureDir(skillDir);
    const skillFile = path.join(skillDir, "SKILL.md");
    writeTextFile(skillFile, makeGeneratedSkillContent(folderName, generated.source.relativePath, sourceContent));
    generatedFiles.push({
      path: path.relative(outputRoot, skillFile),
      reason: "Generated a Codex skill stub from a Claude Markdown command.",
    });
  }

  for (const agent of ir.agents) {
    if (!agent.name.toLowerCase().endsWith(".md")) {
      continue;
    }

    const sourceContent = readTextIfExists(agent.absolutePath);
    if (sourceContent === null) {
      continue;
    }

    const parsed = parseClaudeAgent(agent.absolutePath, sourceContent);
    const generatedAgentName = `${sanitizeName(ir.sourceName)}-${parsed.name}`;
    const subagentDir = path.join(outputRoot, ".codex", "agents");
    ensureDir(subagentDir);
    const subagentFile = path.join(subagentDir, `${generatedAgentName}.toml`);
    writeTextFile(subagentFile, makeSubagentToml(generatedAgentName, parsed));
    generatedFiles.push({
      path: path.relative(outputRoot, subagentFile),
      reason: "Generated a Codex subagent TOML file from a Claude Markdown agent.",
    });
  }

  if (ir.mcpConfigPath) {
    const targetPath = path.join(outputRoot, ".mcp.json");
    copyFileOrDirectory(ir.mcpConfigPath, targetPath);
    generatedFiles.push({
      path: path.relative(outputRoot, targetPath),
      reason: "Copied Claude plugin MCP configuration.",
    });
  }

  const unsupportedArtifacts = [
    ...ir.agents.map((entry) => entry.relativePath),
    ...(ir.hooks.length > 0 ? ["hooks"] : []),
    ...(ir.lspConfigPath ? [".lsp.json"] : []),
    ...(ir.settingsPath ? ["settings.json"] : []),
  ];

  for (const relativePath of unsupportedArtifacts) {
    copyUnsupportedArtifact(ir.sourcePath, outputRoot, relativePath, generatedFiles);
  }

  const codexManifest = createManifest(
    ir.sourceName,
    getManifestLikeMetadata(ir.sourceName, ir),
    ir.skills.length > 0 || plan.generatedSkills.length > 0,
    Boolean(ir.mcpConfigPath),
  );
  const manifestPath = path.join(outputRoot, ".codex-plugin", "plugin.json");
  writeJsonFile(manifestPath, codexManifest);
  generatedFiles.push({
    path: path.relative(outputRoot, manifestPath),
    reason: "Generated Codex plugin manifest.",
  });

  if (ir.marketplacePath) {
    copyUnsupportedArtifact(ir.sourcePath, outputRoot, ".claude-plugin/marketplace.json", generatedFiles);
  }

  const reportJsonPath = path.join(outputRoot, "migration-report.json");
  const reportMdPath = path.join(outputRoot, "migration-report.md");
  generatedFiles.push({
    path: path.relative(outputRoot, reportJsonPath),
    reason: "Machine-readable migration diagnostics.",
  });
  generatedFiles.push({
    path: path.relative(outputRoot, reportMdPath),
    reason: "Human-readable migration diagnostics.",
  });

  const report = buildMigrationReport(ir, plan, generatedFiles);
  writeJsonFile(reportJsonPath, report);
  writeTextFile(reportMdPath, renderReportMarkdown(report));

  return report;
}

export function scanCommand(sourcePath: string) {
  const ir = scanClaudePlugin(sourcePath);
  const plan = analyzePlugin(ir);
  return buildMigrationReport(ir, plan, []);
}

export function doctorCodexPlugin(pluginPath: string): DoctorResult {
  const diagnostics: DoctorDiagnostic[] = [];
  const rootPath = path.resolve(pluginPath);
  const manifestPath = path.join(rootPath, ".codex-plugin", "plugin.json");

  if (!fileExists(manifestPath)) {
    diagnostics.push({ level: "error", message: "Missing .codex-plugin/plugin.json" });
    return { ok: false, diagnostics };
  }

  const manifest = readJsonFile<Record<string, unknown>>(manifestPath);
  const requiredStringFields = ["name", "version", "description"];
  for (const field of requiredStringFields) {
    if (typeof manifest[field] !== "string" || !(manifest[field] as string).trim()) {
      diagnostics.push({ level: "error", message: `Manifest field ${field} must be a non-empty string.` });
    }
  }

  const pathFields = ["skills", "mcpServers", "apps"];
  for (const field of pathFields) {
    const value = manifest[field];
    if (value === undefined) {
      continue;
    }

    if (typeof value !== "string") {
      diagnostics.push({ level: "error", message: `Manifest field ${field} must be a string path.` });
      continue;
    }

    if (!value.startsWith("./")) {
      diagnostics.push({ level: "error", message: `Manifest path ${field} must start with ./` });
      continue;
    }

    const resolvedPath = path.join(rootPath, value);
    if (!fileExists(resolvedPath)) {
      diagnostics.push({ level: "error", message: `Manifest path ${field} points to a missing file or directory: ${value}` });
    }
  }

  if (!Array.isArray(manifest.keywords) && manifest.keywords !== undefined) {
    diagnostics.push({ level: "warning", message: "Manifest field keywords should be an array when provided." });
  }

  if (diagnostics.length === 0) {
    diagnostics.push({ level: "info", message: "Codex plugin structure looks valid." });
  }

  return {
    ok: diagnostics.every((diagnostic) => diagnostic.level !== "error"),
    diagnostics,
  };
}

export function installConvertedPlugin(pluginPath: string, options: InstallOptions = {}): InstallResult {
  const pluginRoot = path.resolve(pluginPath);
  const codexHome = path.resolve(options.codexHome ?? path.join(process.env.HOME ?? "~", ".codex"));
  const prefix = options.prefix ?? "";
  const installedSkills: string[] = [];
  const installedAgents: string[] = [];

  const sourceSkillsDir = path.join(pluginRoot, "skills");
  const sourceAgentsDir = path.join(pluginRoot, ".codex", "agents");
  const targetSkillsDir = path.join(codexHome, "skills");
  const targetAgentsDir = path.join(codexHome, "agents");

  ensureDir(targetSkillsDir);
  ensureDir(targetAgentsDir);

  if (fileExists(sourceSkillsDir)) {
    for (const entry of pathReaddir(sourceSkillsDir)) {
      const sourcePath = path.join(sourceSkillsDir, entry);
      const targetName = `${prefix}${entry}`;
      const targetPath = path.join(targetSkillsDir, targetName);
      if (fileExists(targetPath) && !options.force) {
        throw new Error(`Install target already exists: ${targetPath}. Re-run with --force to replace it.`);
      }

      removeFileOrDirectory(targetPath);
      copyFileOrDirectory(sourcePath, targetPath);
      installedSkills.push(targetName);
    }
  }

  if (fileExists(sourceAgentsDir)) {
    for (const entry of pathReaddir(sourceAgentsDir)) {
      const sourcePath = path.join(sourceAgentsDir, entry);
      const targetName = `${prefix}${entry}`;
      const targetPath = path.join(targetAgentsDir, targetName);
      if (fileExists(targetPath) && !options.force) {
        throw new Error(`Install target already exists: ${targetPath}. Re-run with --force to replace it.`);
      }

      removeFileOrDirectory(targetPath);
      copyFileOrDirectory(sourcePath, targetPath);
      installedAgents.push(targetName);
    }
  }

  return {
    codexHome,
    installedSkills,
    installedAgents,
  };
}

function pathReaddir(dirPath: string): string[] {
  return fs.readdirSync(dirPath).sort() as string[];
}

export function discoverInstalledClaudePlugins(options: DiscoverOptions = {}): DiscoverResult {
  const claudePluginsRoot = path.resolve(options.claudePluginsRoot ?? path.join(process.env.HOME ?? "~", ".claude", "plugins"));
  const installedPluginsPath = path.join(claudePluginsRoot, "installed_plugins.json");
  const discovered: DiscoverResult["discovered"] = [];

  if (!fileExists(installedPluginsPath)) {
    return { claudePluginsRoot, discovered };
  }

  const installed = readJsonFile<{
    plugins?: Record<string, Array<Record<string, string>>>;
  }>(installedPluginsPath);

  for (const [pluginId, installs] of Object.entries(installed.plugins ?? {})) {
    for (const install of installs) {
      const [pluginName, marketplace] = pluginId.split("@");
      const installPath = install.installPath ?? "";
      const pluginManifestPath = fileExists(path.join(installPath, ".claude-plugin", "plugin.json"))
        ? path.join(installPath, ".claude-plugin", "plugin.json")
        : null;
      const marketplaceManifestPath = fileExists(path.join(installPath, ".claude-plugin", "marketplace.json"))
        ? path.join(installPath, ".claude-plugin", "marketplace.json")
        : null;

      discovered.push({
        pluginId,
        pluginName,
        marketplace: marketplace ?? "unknown",
        scope: install.scope ?? "unknown",
        version: install.version ?? "unknown",
        installPath,
        installedAt: install.installedAt,
        lastUpdated: install.lastUpdated,
        gitCommitSha: install.gitCommitSha,
        projectPath: install.projectPath,
        pluginManifestPath,
        marketplaceManifestPath,
        kind: pluginManifestPath ? "plugin" : marketplaceManifestPath ? "marketplace-catalog" : "unknown",
      });
    }
  }

  discovered.sort((left, right) => left.pluginId.localeCompare(right.pluginId) || left.version.localeCompare(right.version));

  return {
    claudePluginsRoot,
    discovered,
  };
}

function readKnownMarketplaces(claudePluginsRoot: string): Record<string, { installLocation?: string }> {
  const knownMarketplacesPath = path.join(claudePluginsRoot, "known_marketplaces.json");
  if (!fileExists(knownMarketplacesPath)) {
    return {};
  }

  return readJsonFile<Record<string, { installLocation?: string }>>(knownMarketplacesPath);
}

export function resolveMarketplacePluginSource(pluginId: string, options: DiscoverOptions = {}): MarketplacePluginSource | null {
  const claudePluginsRoot = path.resolve(options.claudePluginsRoot ?? path.join(process.env.HOME ?? "~", ".claude", "plugins"));
  const [pluginName, marketplace] = pluginId.split("@");
  if (!pluginName || !marketplace) {
    return null;
  }

  const knownMarketplaces = readKnownMarketplaces(claudePluginsRoot);
  const installLocation = knownMarketplaces[marketplace]?.installLocation ?? null;
  if (!installLocation) {
    return null;
  }

  const marketplaceManifestPath = path.join(installLocation, ".claude-plugin", "marketplace.json");
  if (!fileExists(marketplaceManifestPath)) {
    return null;
  }

  const manifest = readJsonFile<{
    plugins?: Array<{
      name?: string;
      source?: {
        source?: string;
        url?: string;
        repo?: string;
      };
    }>;
  }>(marketplaceManifestPath);

  const plugin = (manifest.plugins ?? []).find((entry) => entry.name === pluginName);
  if (!plugin) {
    return null;
  }

  return {
    pluginId,
    pluginName,
    marketplace,
    installLocation,
    sourceType: plugin.source?.source ?? null,
    sourceUrl: plugin.source?.url ?? null,
    sourceRepo: plugin.source?.repo ?? null,
  };
}

function fetchClaudePluginSource(pluginId: string, options: DiscoverOptions = {}): { sourcePath: string; fetched: boolean } {
  const discovered = discoverInstalledClaudePlugins(options).discovered.find((entry) => entry.pluginId === pluginId);
  if (discovered?.installPath && fileExists(discovered.installPath)) {
    return { sourcePath: discovered.installPath, fetched: false };
  }

  const marketplaceSource = resolveMarketplacePluginSource(pluginId, options);
  if (!marketplaceSource) {
    throw new Error(`Could not resolve plugin source for ${pluginId}.`);
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "cc2codex-fetch-"));
  const targetDir = path.join(tempDir, marketplaceSource.pluginName);

  if (marketplaceSource.sourceType === "url" && marketplaceSource.sourceUrl) {
    if (marketplaceSource.sourceUrl.startsWith("file://")) {
      copyFileOrDirectory(marketplaceSource.sourceUrl.replace(/^file:\/\//, ""), targetDir);
      return { sourcePath: targetDir, fetched: true };
    }

    const clone = spawnSync("git", ["clone", "--depth", "1", marketplaceSource.sourceUrl, targetDir], {
      encoding: "utf8",
    });
    if (clone.status !== 0) {
      throw new Error(`Failed to clone ${marketplaceSource.sourceUrl}: ${clone.stderr || clone.stdout}`);
    }

    return { sourcePath: targetDir, fetched: true };
  }

  throw new Error(`Unsupported marketplace source for ${pluginId}.`);
}

export function migrateClaudePluginById(pluginId: string, options: MigrateByIdOptions): MigrateByIdResult {
  const fetched = fetchClaudePluginSource(pluginId, { claudePluginsRoot: options.claudePluginsRoot });
  const outPath = options.outPath
    ? path.resolve(options.outPath)
    : fs.mkdtempSync(path.join(os.tmpdir(), `cc2codex-adopt-${sanitizeName(pluginId)}-`));
  convertClaudePlugin(fetched.sourcePath, outPath, { strict: false });

  let installed: InstallResult | undefined;
  if (options.install) {
    installed = installConvertedPlugin(outPath, {
      codexHome: options.codexHome,
      prefix: options.prefix,
      force: options.force,
    });
  }

  return {
    pluginId,
    sourcePath: fetched.sourcePath,
    fetched: fetched.fetched,
    convertedTo: outPath,
    installed,
  };
}
