# textlint-guard

textlint-guard is a Claude Code plugin that checks the prose Claude writes. After an edit or a shell command, it runs the rules of [Prose for Thymer](https://github.com/davdittrich/thymer-textlint) on the files that changed, and gives Claude the findings. Claude can then fix them in the same turn.

A finding looks like this:

```text
docs/a.md:3:1 prose: Use "To" instead of "In order to". [en.in-order-to]
docs/a.md:3:28 prose: Use "has" instead of "contains". [en.contains]
```

## Install

You need Node 22.13 or later and Git.

```sh
claude plugin marketplace add davdittrich/textlint-guard
claude plugin install textlint-guard@textlint-guard
```

The plugin is about 5 MB and installs no packages. In a running session, enter `/reload-plugins`.

To update:

```sh
claude plugin marketplace update textlint-guard
claude plugin update textlint-guard@textlint-guard
```

To remove it, run `claude plugin uninstall textlint-guard@textlint-guard`.

## What it checks

The hook reads `.md`, `.markdown`, `.qmd`, `.Rmd` and `.txt` files. It reads `.txt` as Markdown too. It runs after `Write`, `Edit`, `MultiEdit` and `Bash`, and after the `ctx_patch` and `ctx_shell` tools of lean-ctx. A shell command that fails is checked too.

In a Git repository, you see findings only for the lines that changed since the last commit, so old text stays quiet. Some rules judge the text as a whole. They report on its first line, even if that line is old. A new file, or a file outside Git, is checked as a whole.

It skips temporary folders, `.git`, `node_modules` and links that leave their repository. It also skips `CMakeLists.txt` and dependency lists such as `requirements.txt`. It does not read code, HTML tags, or formulas such as `$x$` and `$$x$$`.

## Rules

Prose for Thymer holds one curated set of rules for English and German. It draws on textlint rules, write-good, slopless, LanguageTool and other lists, and merges rules that report the same thing. [Its notices](prose/NOTICE.md) name the sources.

The check needs no server and sends no text anywhere. It finds the language of each file by itself. When a text has too few common words for that, only the rules for all languages run.

Claude must fix a finding that has exactly one replacement. The others are advice: Claude gets the number of findings per rule and the first ten lines.

| Groups | Look for | Rules on by default |
|---|---|---|
| `wordy`, `weak`, `cliche` | wordy phrases, weak words, clichés | a selection |
| `usage`, `terms` | word choice, spelling of names | a selection |
| `machine` | habits of machine-written text | all |
| `repeat`, `pairs`, `sections` | repeated words, brackets that never close, headings with nothing under them | all |
| `lt-style`, `lt-grammar` | style and grammar rules of LanguageTool | most |
| `signs`, `considerate` | punctuation, considerate language | one each |
| `passive`, `length` | passive voice, long sentences and comma counts | none |
| `mild-words`, `company` | words that are rarely offensive, style guides of companies | none |

`/textlint-guard:prose rules` shows how many rules of each group are on. `/textlint-guard:prose group passive all` turns a group on.

## Commands

Ask Claude in your own words, or use the command:

| Example | Effect |
|---|---|
| `/textlint-guard:prose check README.md` | shows all findings, also on unchanged lines |
| `/textlint-guard:prose fix README.md` | writes each replacement that leaves no choice |
| `/textlint-guard:prose fix README.md --at 12:5` | writes the replacement at one place |
| `/textlint-guard:prose revert` | takes the last fix back |
| `/textlint-guard:prose rule en.contains off` | turns one rule off |
| `/textlint-guard:prose group passive all` | turns all rules of a group on |
| `/textlint-guard:prose ignore README.md:12:5` | hides a finding, and the same word in the same paragraph, until the paragraph changes |
| `/textlint-guard:prose allow leverage` | hides the findings on this word |
| `/textlint-guard:prose pattern add "in terms of" --fix for` | adds a phrase of your own |
| `/textlint-guard:prose off` | turns all checks of the plugin off; `on` turns them on again |

[The skill](skills/prose/SKILL.md) lists the other commands: limits, languages, and import and export of the settings.

The last 20 fixes can be taken back. `revert` leaves a place alone if you changed it after the fix. If a file is gone, `revert` names it, takes back the fix before it, and keeps the other one until the file returns.

## Configure

Your own settings go in `~/.config/textlint-guard/textlintrc.json` (or under `$XDG_CONFIG_HOME`). A repository can override them with `.textlintrc` or `.textlintrc.json`. The nearest such file wins. Outside Git, only the file's own folder counts.

```json
{
  "rules": {
    "prose": {
      "language": "en",
      "state": { "en.contains": false, "passive": true },
      "limits": { "sentenceWords": 30 },
      "own": [{ "text": "in terms of", "fix": "for" }],
      "allowed": ["leverage"]
    }
  },
  "hook": {
    "report": "all",
    "advisory": ["terms", "en.contains"]
  }
}
```

- `state` turns a rule, or all rules of a group, on with `true` and off with `false`.
- `limits`, `own` and `allowed` set limits, add phrases and allow words.
- `"prose": false` turns the checks off.
- `hook.report` is `changed` (the default) or `all`.
- `hook.advisory` names the groups and rules that only advise. `prose` stands for every group.

The rules of version 0.2.0, such as `rousseau` or `terminology`, are now part of these groups. If a config still names one, the hook says which group holds it. It also says when a config names something else that does not exist.

The commands save their settings in `~/.config/textlint-guard/prose-settings.json`. The file has the format that Prose for Thymer exports, so you can `import` your settings from there. The options of a config apply on top of them.

Write the files as JSON. Comments are allowed, YAML and JavaScript are not.

To skip files, list them in `.textlintignore` in the repository root, with the syntax of `.gitignore`. To skip a passage, add `"filters": { "comments": true }` to a config and wrap the passage:

```markdown
<!-- textlint-disable -->
Text that the hook leaves alone.
<!-- textlint-enable -->
```

When a config or an ignore file stops a check, the hook says so.

## Safety

You may open repositories that you do not trust, so the hook treats their content as data:

- It never loads JavaScript from a repository.
- From a repository config it reads only the options above. A config cannot add packages or make a rule read a file.
- A phrase from a repository can be a regular expression. One that needs more than 5 seconds is turned off for the run. The whole check stops after 30 seconds.
- Names from a repository cannot start a line of their own in the output.
- While the hook runs Git, it switches off the repository's filters, file monitor, hooks and lazy fetch.

## Speed

Measured on one Linux computer:

| Case | Time |
|---|---|
| Edit of a file that is not prose | 15 ms |
| Shell command that writes no prose | 20 ms |
| New small Markdown file | 140 ms |
| One-line edit of a 26 kB Markdown file | 300 ms |
| New 26 kB Markdown file | 310 ms |

The rules for machine-written text take more than half of this time. With `/textlint-guard:prose group machine off`, the last three cases take 70 to 110 ms.

A check of the 26 kB file uses about 160 MB of memory while it runs. Nothing stays in memory afterwards. Compiled code goes to `~/.cache/textlint-guard` (under 1 MB), which you can delete at any time.

## Limits

- A shell command is checked only for files in the current repository.
- If another program changes a prose file while a command runs, that file is checked too.
- If a command moves a whole folder into the repository, its files are not checked until they change.
- A formula inside a line must end on that line.
- One run checks at most 200 kB and names the files it left out.
- It skips a paragraph of more than 5,000 characters, and says so.
- When you only delete words, the hook stays quiet, because no line is new.
- You can add phrases of your own, but no rule packages.
- It runs on Linux and macOS. Windows is untested.

## Develop

```sh
npm test
```

The tests need no install. `prose/` and `libs/` are generated. To update them, run `npm ci --ignore-scripts` in `vendor/` and in a checkout of thymer-textlint, then:

```sh
node vendor/build.mjs <checkout> <commit>
```

The root has no `package-lock.json` on purpose. With one, Claude Code would install the build tools for each user.

## License

The code of this plugin is under the [MIT licence](LICENSE). The folder `prose/` is under [GPL-3.0-only](prose/LICENSE). [Its notices](prose/NOTICE.md) name the sources. `libs/` holds packages under MIT and BSD-2-Clause, listed in [its notices](libs/NOTICE.md).
