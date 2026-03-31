# plugin-claude-codex

`plugin-claude-codex` helps you bring Claude Code plugins into Codex without hand-copying files.

GitHub repository description:

`Adopt Claude Code plugins into Codex as skills, subagents, and installable Codex plugin outputs.`

GitHub repository:

`https://github.com/yibie/plugin-claude-2-codex`

The CLI command exposed by this repo is:

`cc2codex`

It can:

- list installed Claude plugins from `~/.claude/plugins/installed_plugins.json`
- convert a Claude plugin into a Codex-friendly output directory
- reuse Claude's local cache when a plugin is already installed
- download a plugin from marketplace source when needed
- install converted `skills/` and `.codex/agents/` into `~/.codex`
- emit a migration report for anything that cannot be mapped cleanly

## Compatibility

This tool performs a best-effort migration. It does not guarantee a lossless 1:1 conversion from Claude Code plugins to Codex.

Current behavior:

- `skills/` and `.mcp.json` usually migrate cleanly
- `commands/` may be rewritten as Codex skill wrappers
- `agents/` may be rewritten as Codex subagents
- `hooks/`, `.lsp.json`, `settings.json`, and marketplace catalogs do not have full Codex equivalents and are preserved as migration artifacts

Always review `migration-report.md` before installing converted output.

## Install

Build from source:

```bash
npm install
npm run build
```

Then use the CLI from the repo root:

```bash
node dist/src/index.js --help
```

Or invoke the local binary entry:

```bash
npx cc2codex --help
```

## Main Workflow

List installed Claude plugins:

```bash
cc2codex discover
```

Adopt one plugin into Codex:

```bash
cc2codex adopt superpowers@superpowers-marketplace --install --prefix superpowers- --force
```

Keep the converted output in a user-chosen directory:

```bash
cc2codex adopt superpowers@superpowers-marketplace --out ./out/superpowers --install --prefix superpowers- --force
```

## Other Commands

Convert a plugin from a local path:

```bash
cc2codex convert ./path/to/claude-plugin --out ./out/codex-plugin
```

Install an already converted output:

```bash
cc2codex install ./out/codex-plugin --prefix superpowers- --force
```

Inspect a plugin without converting it:

```bash
cc2codex scan ./path/to/claude-plugin
```

Validate converted output:

```bash
cc2codex doctor ./out/codex-plugin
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
- this repo currently ships as source on GitHub; it is not published to npm

## References

- OpenAI Codex plugin docs: https://developers.openai.com/codex/plugins/build
- OpenAI Codex subagents docs: https://developers.openai.com/codex/subagents
- OpenAI Codex skills docs: https://developers.openai.com/codex/skills
- Claude Code plugin docs: https://code.claude.com/docs/en/plugins

## Development

```bash
npm test
```
