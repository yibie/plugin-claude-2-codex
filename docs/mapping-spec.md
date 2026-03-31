# Mapping Spec

This document is the implementation contract for `plugin-claude-codex`.

## Public CLI

- `cc2codex scan <claude-plugin-path>`
- `cc2codex discover [--claude-plugins-root <path>]`
- `cc2codex adopt <plugin-id> [--out <codex-plugin-path>] [--install] [--prefix <value>] [--force] [--claude-plugins-root <path>] [--codex-home <path>]`
- `cc2codex migrate <plugin-id> [--out <codex-plugin-path>] [--install] [--prefix <value>] [--force] [--claude-plugins-root <path>] [--codex-home <path>]` (compatibility alias)
- `cc2codex convert <claude-plugin-path> --out <codex-plugin-path> [--strict]`
- `cc2codex install <converted-plugin-path> [--codex-home <path>] [--prefix <value>] [--force]`
- `cc2codex doctor <codex-plugin-path>`

## Source and target models

Claude plugin source model:

- Required entry point: `.claude-plugin/plugin.json`
- Optional root components: `commands/`, `agents/`, `skills/`, `hooks/`, `.mcp.json`, `.lsp.json`, `settings.json`

Codex plugin target model:

- Required entry point: `.codex-plugin/plugin.json`
- Optional root components: `skills/`, `.mcp.json`, `.app.json`, `assets/`

## Mapping matrix

| Claude component | Codex target | Status | Rule |
| --- | --- | --- | --- |
| `.claude-plugin/plugin.json` | `.codex-plugin/plugin.json` | Supported | Copy shared metadata and emit Codex-relative component paths |
| `skills/<name>/SKILL.md` | `skills/<name>/SKILL.md` | Supported | Copy directory as-is |
| `.mcp.json` | `.mcp.json` | Supported | Copy as-is |
| `commands/*.md` | `skills/command-*/SKILL.md` | Partial | Convert simple Markdown commands into cleaned Codex skill wrappers |
| `agents/*.md` | `.codex/agents/*.toml` | Partial | Convert Markdown agents into Codex subagent TOML and also preserve originals |
| `hooks/` | `migration-artifacts/hooks/` | Unsupported | Preserve original files only |
| `.lsp.json` | `migration-artifacts/.lsp.json` | Unsupported | Preserve original file only |
| `settings.json` | `migration-artifacts/settings.json` | Unsupported | Preserve original file only |
| `.claude-plugin/marketplace.json` | `migration-artifacts/.claude-plugin/marketplace.json` | Unsupported | Marketplace catalogs describe multiple plugins and are not a single plugin package |

## Conversion heuristics

Markdown command files are converted only when they do not appear tightly coupled to Claude-specific runtime behavior.

The current heuristic blocks command conversion when the content strongly references:

- `claude`
- `reload-plugins`
- `plugin-dir`
- `agent` or `agents`
- `hook` or `hooks`

This is intentionally conservative. False negatives are acceptable; silent semantic corruption is not.

## Generated manifest

Generated Codex manifest fields:

- `name`
- `version`
- `description`
- `author` when present
- `homepage` when present
- `repository` when present
- `license` when present
- `keywords` when present
- `skills: "./skills/"` when skills exist
- `mcpServers: "./.mcp.json"` when MCP config exists
- `interface.displayName`
- `interface.shortDescription`
- `interface.developerName`

## Report contract

Every `scan` and `convert` result must expose:

- `sourcePath`
- `sourceName`
- `detectedCapabilities`
- `generatedFiles`
- `warnings`
- `unsupported`
- `manualActions`
- `summary`

`migration-report.md` is human-readable.
`migration-report.json` is machine-readable and stable enough for tests.

## Real-world fixture baseline

The repository includes `fixtures/real-world-plugin` as the baseline for behavior that is closer to actual plugin authoring docs than the minimal toy sample.

It intentionally combines:

- one directly copyable skill
- one convertible Markdown command
- one Claude-specific command that must remain unconverted
- one custom agent
- one hook definition
- one MCP config
- one LSP config
- one `settings.json` file that activates the custom agent

Expected outcome:

- supported: `skills`, `mcp`
- partial: `commands`, `agents`
- unsupported: `hooks`, `lsp`, `settings`
