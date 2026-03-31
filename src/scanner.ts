import * as path from "node:path";
import { ClaudeMarketplaceManifest, ClaudePluginManifest, PluginEntry, PluginIR } from "./types";
import {
  fileExists,
  isDirectory,
  listDirectoryEntries,
  readJsonFile,
  toPosixPath,
} from "./utils";

function collectSkillEntries(rootPath: string): PluginEntry[] {
  const skillsDir = path.join(rootPath, "skills");
  if (!isDirectory(skillsDir)) {
    return [];
  }

  const entries: PluginEntry[] = [];
  for (const entryName of listDirectoryEntries(skillsDir)) {
    const skillDir = path.join(skillsDir, entryName);
    const skillFile = path.join(skillDir, "SKILL.md");
    if (!isDirectory(skillDir) || !fileExists(skillFile)) {
      continue;
    }

    entries.push({
      name: entryName,
      absolutePath: skillDir,
      relativePath: toPosixPath(path.relative(rootPath, skillDir)),
    });
  }

  return entries;
}

function collectFileEntries(rootPath: string, dirName: string): PluginEntry[] {
  const targetDir = path.join(rootPath, dirName);
  if (!isDirectory(targetDir)) {
    return [];
  }

  return listDirectoryEntries(targetDir).map((entryName) => {
    const absolutePath = path.join(targetDir, entryName);
    return {
      name: entryName,
      absolutePath,
      relativePath: toPosixPath(path.relative(rootPath, absolutePath)),
    };
  });
}

function hasPluginMarker(rootPath: string): boolean {
  return (
    fileExists(path.join(rootPath, ".claude-plugin", "plugin.json")) ||
    fileExists(path.join(rootPath, ".claude-plugin", "marketplace.json"))
  );
}

function resolveActualPluginRoot(sourcePath: string): { rootPath: string; warning: string | null } {
  const initialRoot = path.resolve(sourcePath);
  if (hasPluginMarker(initialRoot)) {
    return { rootPath: initialRoot, warning: null };
  }

  const childDirs = listDirectoryEntries(initialRoot)
    .map((entry) => path.join(initialRoot, entry))
    .filter((entryPath) => isDirectory(entryPath));

  if (childDirs.length === 1 && hasPluginMarker(childDirs[0])) {
    const childName = path.basename(childDirs[0]);
    return {
      rootPath: childDirs[0],
      warning: `Detected versioned wrapper directory; using nested plugin root ${childName}/.`,
    };
  }

  return { rootPath: initialRoot, warning: null };
}

export function scanClaudePlugin(sourcePath: string): PluginIR {
  const { rootPath, warning } = resolveActualPluginRoot(sourcePath);
  const manifestPath = path.join(rootPath, ".claude-plugin", "plugin.json");
  const marketplacePath = path.join(rootPath, ".claude-plugin", "marketplace.json");
  const warnings: string[] = [];
  if (warning) {
    warnings.push(warning);
  }

  let manifest: ClaudePluginManifest | null = null;
  let marketplace: ClaudeMarketplaceManifest | null = null;
  if (fileExists(manifestPath)) {
    manifest = readJsonFile<ClaudePluginManifest>(manifestPath);
  }

  if (fileExists(marketplacePath)) {
    marketplace = readJsonFile<ClaudeMarketplaceManifest>(marketplacePath);
  }

  if (!manifest && !marketplace) {
    warnings.push("Missing .claude-plugin/plugin.json; using directory name as fallback metadata.");
  }

  const sourceName = manifest?.name?.trim()
    ? manifest.name.trim()
    : marketplace?.name?.trim()
      ? marketplace.name.trim()
      : path.basename(rootPath);

  const hooksDir = path.join(rootPath, "hooks");
  if (isDirectory(hooksDir) && !fileExists(path.join(hooksDir, "hooks.json"))) {
    warnings.push("hooks/ exists but hooks/hooks.json was not found.");
  }

  return {
    sourcePath: rootPath,
    sourceName,
    manifestPath: fileExists(manifestPath) ? manifestPath : null,
    manifest,
    marketplacePath: fileExists(marketplacePath) ? marketplacePath : null,
    marketplace,
    skills: collectSkillEntries(rootPath),
    commands: collectFileEntries(rootPath, "commands"),
    agents: collectFileEntries(rootPath, "agents"),
    hooks: collectFileEntries(rootPath, "hooks"),
    mcpConfigPath: fileExists(path.join(rootPath, ".mcp.json")) ? path.join(rootPath, ".mcp.json") : null,
    lspConfigPath: fileExists(path.join(rootPath, ".lsp.json")) ? path.join(rootPath, ".lsp.json") : null,
    settingsPath: fileExists(path.join(rootPath, "settings.json")) ? path.join(rootPath, "settings.json") : null,
    warnings,
  };
}
