export type CapabilityStatus = "supported" | "partial" | "unsupported";

export interface PluginAuthor {
  name?: string;
  email?: string;
  url?: string;
}

export interface ClaudePluginManifest {
  name?: string;
  description?: string;
  version?: string;
  author?: string | PluginAuthor;
  homepage?: string;
  repository?: string;
  license?: string;
  keywords?: string[];
  settings?: Record<string, unknown>;
}

export interface ClaudeMarketplacePluginRef {
  name?: string;
  description?: string;
  version?: string;
  strict?: boolean;
  source?: {
    source?: string;
    url?: string;
  };
}

export interface ClaudeMarketplaceManifest {
  name?: string;
  owner?: PluginAuthor;
  metadata?: {
    description?: string;
    version?: string;
  };
  plugins?: ClaudeMarketplacePluginRef[];
}

export interface PluginEntry {
  name: string;
  relativePath: string;
  absolutePath: string;
}

export interface PluginIR {
  sourcePath: string;
  sourceName: string;
  manifestPath: string | null;
  manifest: ClaudePluginManifest | null;
  marketplacePath: string | null;
  marketplace: ClaudeMarketplaceManifest | null;
  skills: PluginEntry[];
  commands: PluginEntry[];
  agents: PluginEntry[];
  hooks: PluginEntry[];
  mcpConfigPath: string | null;
  lspConfigPath: string | null;
  settingsPath: string | null;
  warnings: string[];
}

export interface CapabilityFinding {
  capability: string;
  status: CapabilityStatus;
  summary: string;
  details?: string[];
  entries?: string[];
}

export interface GeneratedFile {
  path: string;
  reason: string;
}

export interface ConversionPlan {
  supported: CapabilityFinding[];
  partial: CapabilityFinding[];
  unsupported: CapabilityFinding[];
  generatedSkills: Array<{
    source: PluginEntry;
    folderName: string;
  }>;
  manualActions: string[];
}

export interface MigrationReport {
  sourcePath: string;
  sourceName: string;
  detectedCapabilities: CapabilityFinding[];
  generatedFiles: GeneratedFile[];
  warnings: string[];
  unsupported: CapabilityFinding[];
  manualActions: string[];
  summary: {
    supportedCount: number;
    partialCount: number;
    unsupportedCount: number;
  };
}

export interface ConvertOptions {
  strict?: boolean;
}

export interface DoctorDiagnostic {
  level: "error" | "warning" | "info";
  message: string;
}

export interface DoctorResult {
  ok: boolean;
  diagnostics: DoctorDiagnostic[];
}

export interface InstallOptions {
  codexHome?: string;
  prefix?: string;
  force?: boolean;
}

export interface InstallResult {
  codexHome: string;
  installedSkills: string[];
  installedAgents: string[];
}

export interface DiscoverOptions {
  claudePluginsRoot?: string;
}

export interface DiscoveredClaudePlugin {
  pluginId: string;
  pluginName: string;
  marketplace: string;
  scope: string;
  version: string;
  installPath: string;
  installedAt?: string;
  lastUpdated?: string;
  gitCommitSha?: string;
  projectPath?: string;
  pluginManifestPath: string | null;
  marketplaceManifestPath: string | null;
  kind: "plugin" | "marketplace-catalog" | "unknown";
}

export interface DiscoverResult {
  claudePluginsRoot: string;
  discovered: DiscoveredClaudePlugin[];
}

export interface MarketplacePluginSource {
  pluginId: string;
  pluginName: string;
  marketplace: string;
  installLocation: string | null;
  sourceType: string | null;
  sourceUrl: string | null;
  sourceRepo: string | null;
}

export interface MigrateByIdOptions {
  claudePluginsRoot?: string;
  outPath?: string;
  install?: boolean;
  codexHome?: string;
  prefix?: string;
  force?: boolean;
}

export interface MigrateByIdResult {
  pluginId: string;
  sourcePath: string;
  fetched: boolean;
  convertedTo: string;
  installed?: InstallResult;
}
