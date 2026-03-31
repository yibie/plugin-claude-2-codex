# plugin-claude-codex

`plugin-claude-codex` helps you bring Claude Code plugins into Codex without hand-copying files.

GitHub repository description:

`Adopt Claude Code plugins into Codex as skills, subagents, and installable Codex plugin outputs.`

GitHub repository:

`https://github.com/yibie/plugin-claude-2-codex`

It can:

- list installed Claude plugins from `~/.claude/plugins/installed_plugins.json`
- convert a Claude plugin into a Codex-friendly output directory
- reuse Claude's local cache when a plugin is already installed
- download a plugin from marketplace source when needed
- install converted `skills/` and `.codex/agents/` into `~/.codex`
- emit a migration report for anything that cannot be mapped cleanly

## Install

```bash
npm install
npm run build
```

## Main Workflow

List installed Claude plugins:

```bash
node dist/src/index.js discover
```

Adopt one plugin into Codex:

```bash
node dist/src/index.js adopt superpowers@superpowers-marketplace --install --prefix superpowers- --force
```

Keep the converted output in a user-chosen directory:

```bash
node dist/src/index.js adopt superpowers@superpowers-marketplace --out ./out/superpowers --install --prefix superpowers- --force
```

## Other Commands

Convert a plugin from a local path:

```bash
node dist/src/index.js convert ./path/to/claude-plugin --out ./out/codex-plugin
```

Install an already converted output:

```bash
node dist/src/index.js install ./out/codex-plugin --prefix superpowers- --force
```

Inspect a plugin without converting it:

```bash
node dist/src/index.js scan ./path/to/claude-plugin
```

Validate converted output:

```bash
node dist/src/index.js doctor ./out/codex-plugin
```

## Mapping Rules

- `skills/` -> copied directly
- `.mcp.json` -> copied directly
- `commands/*.md` -> converted into cleaned Codex skill wrappers
- `agents/*.md` -> converted into `.codex/agents/*.toml` and preserved as original artifacts
- `hooks/`, `.lsp.json`, `settings.json` -> preserved as unsupported artifacts
- `.claude-plugin/marketplace.json` -> preserved as unsupported catalog metadata

## Output Shape

```text
converted-plugin/
├── .codex-plugin/
│   └── plugin.json
├── .codex/
│   └── agents/
├── skills/
├── .mcp.json
├── migration-artifacts/
├── migration-report.json
└── migration-report.md
```

## Notes

- `adopt` is the main command
- `migrate` is kept as a compatibility alias for `adopt`
- if `--out` is omitted, `adopt` uses a temporary output directory
- `install` copies only converted `skills/` and `.codex/agents/` into the target Codex home

## References

- OpenAI Codex plugin docs: https://developers.openai.com/codex/plugins/build
- OpenAI Codex subagents docs: https://developers.openai.com/codex/subagents
- OpenAI Codex skills docs: https://developers.openai.com/codex/skills
- Claude Code plugin docs: https://code.claude.com/docs/en/plugins

## Development

```bash
npm test
```
