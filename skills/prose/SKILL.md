---
name: prose
description: Check, fix or tune the prose checks of textlint-guard. Use when the user asks to check or fix a text file, to take such a fix back, or to change what the checks report - turn a rule or group on or off, ignore a finding, allow a word, add an own phrase, set a limit or a language, import or export the settings.
argument-hint: "[check|fix|revert|rules|settings|...] ..."
---

Run one command and tell the user its result:

```sh
node "${CLAUDE_PLUGIN_ROOT}/cli.mjs" <command>
```

The request: $ARGUMENTS

Change settings only when the user asks for it. A finding that you do not like is no reason: fix the text, or tell the user why the finding is wrong. Put each word of the user in single quotes for the shell.

| Command | Effect |
| --- | --- |
| `check <file>...` | All findings, also on unchanged lines |
| `fix <file>... [--rule <rule or group>]` | Writes each replacement that leaves no choice |
| `fix <file> --at <line>:<column> [--with <text>]` | Writes one replacement; `--with` takes one of several |
| `revert` | Takes the last `fix` of a file back, and names files it cannot read. The last 20 are kept |
| `on`, `off` | All checks of this plugin |
| `rules [<text>]` | The groups with their state, or a search in all rules |
| `group <group> off\|recommended\|all` | One group. "off" wins over the state of its rules |
| `rule <rule> on\|off\|recommended` | One rule. A finding ends with its rule in brackets |
| `limit <name> <value>\|recommended` | A limit from `settings` |
| `ignore <file>:<line>:<column>` | Hides this finding, and the same word in the same paragraph, until the paragraph changes |
| `unignore` | Shows all ignored findings again. There is no undo, so ask first |
| `allow <word>`, `disallow <word>` | Hides findings on exactly this text, or shows them again |
| `pattern add <phrase> [--fix <text>] [--message <text>] [--language en\|de] [--regex]` | An own phrase. `*` stands for letters inside a word. `--regex` reads a JavaScript expression, and `$1` works in `--fix` |
| `pattern edit <id> [<phrase>] [options]`, `pattern remove\|on\|off <id>` | Changes an own phrase |
| `language <file> en\|de\|auto` | The language of a file |
| `undecided ask\|en\|de` | The language of a text with too few common words. "ask" runs only the rules for all languages |
| `languagetool auto\|on\|off` | The rules that a LanguageTool also reports. "off" if one checks these files |
| `settings` | All changed settings and the limits |
| `export <file>`, `import <file>` | The settings, also from and to Prose for Thymer. `import` replaces every setting, so ask first |
