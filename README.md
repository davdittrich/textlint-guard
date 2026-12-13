# textlint-guard

A Claude Code plugin that lints the prose Claude writes with [textlint](https://textlint.org/). It runs after edit tools and after shell commands, and returns the findings to Claude.

## Install

```sh
claude plugin marketplace add davdittrich/textlint-guard
claude plugin install textlint-guard@textlint-guard
```

It needs Node 22.13 or later and Git. Claude Code installs the packages (about 100 MB).

## What it does

- It lints `.md`, `.markdown`, `.qmd`, `.Rmd` and `.txt` files.
- It reports the lines that changed since the last commit. It checks files outside Git whole.
- `rousseau` and `write-good` give advice. Claude must fix the findings from the other rules.
- It skips temporary folders, `node_modules`, dependency lists and links that leave their repository.

These rules are on by default:

- max-comma
- no-empty-section
- terminology
- stop-words
- no-unmatched-pair
- rousseau
- write-good
- [slopless](https://github.com/berelevant-ai/slopless)

## Configure

Put your own settings in `~/.config/textlint-guard/textlintrc.json`. A repository can override them in `.textlintrc` or `.textlintrc.json`.

```json
{
  "rules": { "rousseau": false, "max-comma": { "max": 6 } },
  "hook": { "report": "all", "advisory": ["write-good", "max-comma"] }
}
```

- `report`: `changed` (default) or `all`.
- `advisory`: the rules that only advise.
- `.textlintignore` in the repository root is honoured.

The files must be JSON. Comments are allowed, YAML and JavaScript are not.

A repository config can change or switch off the rules above. It cannot add other packages or make a rule read a file.

## Safety

The hook runs on repositories you may not trust. It never loads JavaScript from a repository. While it runs Git, it switches off the repository's Git filters, file monitor and lazy fetch.

## Limits

- Shell commands: only files in the current repository are linted.
- A file that another process changes while a command runs is linted too.
- One run lints at most 200 kB.
- A small edit to a 26 kB Markdown file takes about 0.8 s. A new file of that size takes about 1.3 s.
- It keeps compiled code in `~/.cache/textlint-guard`, about 9 MB. You can delete that folder at any time.
- You cannot add your own rule packages yet.
- Tested on Linux and macOS, not on Windows.

## Develop

```sh
npm ci --ignore-scripts
npm test
```

## License

MIT
