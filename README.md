# textlint-guard

textlint-guard is a Claude Code plugin that checks the prose Claude writes. After an edit or a shell command, it runs [textlint](https://textlint.org/) on the files that changed and gives Claude the findings. Claude can then fix them in the same turn.

A finding looks like this:

```text
docs/a.md:1:8 terminology: Incorrect term: “javascript”, use “JavaScript” instead
```

## Install

You need Node 22.13 or later (22.15 for full speed) and Git.

```sh
claude plugin marketplace add davdittrich/textlint-guard
claude plugin install textlint-guard@textlint-guard
```

Claude Code installs about 80 MB of packages. In a running session, enter `/reload-plugins`.

To update:

```sh
claude plugin marketplace update textlint-guard
claude plugin update textlint-guard@textlint-guard
```

To remove it, run `claude plugin uninstall textlint-guard@textlint-guard`.

## What it checks

The hook reads `.md`, `.markdown`, `.qmd`, `.Rmd` and `.txt` files. It runs after `Write`, `Edit`, `MultiEdit` and `Bash`, and after the `ctx_patch` and `ctx_shell` tools of lean-ctx. A shell command that fails is checked too.

In a Git repository, you see findings only for the lines that changed since the last commit, so old text stays quiet. A new file, or a file outside Git, is checked as a whole.

It skips temporary folders, `.git`, `node_modules`, dependency lists such as `requirements.txt`, and links that leave their repository.

## Rules

| Rule | Looks for | On a finding |
|---|---|---|
| `max-comma` | sentences with too many commas | Claude must fix it |
| `no-empty-section` | headings with nothing under them | Claude must fix it |
| `terminology` | misspelled technical terms | Claude must fix it |
| `stop-words` | filler words and clichés | Claude must fix it |
| `no-unmatched-pair` | brackets and other paired marks that never close | Claude must fix it |
| [`slopless`](https://github.com/berelevant-ai/slopless) | habits typical of machine-written text | Claude must fix it |
| `rousseau` | readability, passive voice, weak words | advice only |
| `write-good` | passive voice and weak words | advice only |

For advice, Claude gets the number of findings per rule and the first ten lines.

## Configure

Your own settings go in `~/.config/textlint-guard/textlintrc.json` (or under `$XDG_CONFIG_HOME`). A repository can override them with `.textlintrc` or `.textlintrc.json`. The nearest such file wins. Outside Git, only the file's own folder counts.

```json
{
  "rules": {
    "rousseau": false,
    "max-comma": { "max": 6 }
  },
  "hook": {
    "report": "all",
    "advisory": ["write-good", "max-comma"]
  }
}
```

- `rules` switches a rule off with `false` or changes its options.
- `hook.report` is `changed` (the default) or `all`.
- `hook.advisory` names the rules that only advise. It replaces the default list.

Write the files as JSON. Comments are allowed, YAML and JavaScript are not.

To skip files, list them in `.textlintignore` in the repository root. To skip a passage, add `"filters": { "comments": true }` to a config and wrap the passage:

```markdown
<!-- textlint-disable -->
Text that the hook leaves alone.
<!-- textlint-enable -->
```

When a config or an ignore file stops a check, the hook says so.

## Safety

You may open repositories that you do not trust, so the hook treats their content as data:

- It never loads JavaScript from a repository.
- A repository config can name only the rules above. It cannot add packages or make a rule read a file.
- While the hook runs Git, it switches off the repository's filters, file monitor, hooks and lazy fetch.

## Speed

Measured on one Linux computer:

| Case | Time |
|---|---|
| Edit of a file that is not prose | 25 ms |
| Shell command that writes no prose | 25 to 100 ms |
| One-line edit of a 26 kB Markdown file | 0.8 s |
| New 26 kB Markdown file | 1.3 s |

A check that reads prose uses about 200 MB of memory or less while it runs. Nothing stays in memory afterwards. Compiled code goes to `~/.cache/textlint-guard` (about 7 MB), which you can delete at any time.

## Limits

- A shell command is checked only for files in the current repository.
- If another program changes a prose file while a command runs, that file is checked too.
- One run checks at most 200 kB and names the files it left out.
- You cannot add your own rule packages yet.
- It runs on Linux and macOS. Windows is untested.

## Develop

```sh
npm ci --ignore-scripts
npm test
```

## License

[MIT](LICENSE)
