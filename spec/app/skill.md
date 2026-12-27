# The skill inside the command

## Demand

- "ideally all app have skills built inside them so that no skills file is enough" *(user, 2026-12-28)*. Reading: an agent that has only the app needs no skill file; the installed paperbank teaches it, in its own version, offline.

## Behaviour

- `paperbank skill` prints the start of the guide as plain text, at most 8 KB: finding, reading, citing, the user's notes, how a place is named, the rules, and the list of topics. `paperbank skill TOPIC` prints one topic, `paperbank skill all` everything. An unknown topic is refused with the names.
- `paperbank --help` says `Agents: run "paperbank skill" first` on its second line; `paperbank` alone says it on stderr; `paperbank mcp` says it in the server's instructions.
- A refusal of a command a topic explains adds `Guide: paperbank skill <topic>` on stderr. The JSON envelope on stdout is unchanged.
- One text: `skills/paperbank/SKILL.md`, for people who install a skill, and its copy `src/paperbank/skill.md`, which travels with the package. A heading `## <topic>: <title>` begins a topic.

## Never

- A step to install a skill before an agent can start.

## Where it lives

- `skills/paperbank/SKILL.md`, `src/paperbank/skill.md`, `src/paperbank/skill.py`, `src/paperbank/cli/main.py`, `src/paperbank/cli/mcp.py`.

## Checks

- `tests/test_skill.py`: the copy is the same file; the start's size and its topics; every command is in `all`; the printed text, `--help`, the refusal's line and the MCP instructions.
