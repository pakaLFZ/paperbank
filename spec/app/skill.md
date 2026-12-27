# The skill inside the command

## Demand

- "ideally all app have skills built inside them so that no skills file is enough" *(user, 2026-12-28)*. Reading: an agent that has only the app needs no skill file; the installed paperbank teaches it, in its own version, offline.

## Behaviour

- `paperbank skill` prints the start of the guide as plain text, at most 8 KB: finding, reading, citing, the user's notes, how a place is named, the rules, and the list of topics. `paperbank skill TOPIC` prints one topic, `paperbank skill all` everything. An unknown topic is refused with the names.
- `paperbank --help` says `Agents: run "paperbank skill" first` on its second line; `paperbank` alone says it on stderr; `paperbank mcp` says it in the server's instructions.
- A refusal of a command a topic explains adds `Guide: paperbank skill <topic>` on stderr. The JSON envelope on stdout is unchanged.
- One text: `skills/paperbank/SKILL.md`, for people who install a skill, and its copy `src/paperbank/skill.md`, which travels with the package. A heading `## <topic>: <title>` begins a topic.

- **The app puts the command in place**. Once its own paperbank is installed, the desktop app writes a small launcher that runs it with the app's library: `~/.local/bin/paperbank` on a Mac, `paperbank.cmd` (and `paperbank`, for Git Bash) in `%LOCALAPPDATA%\Microsoft\WindowsApps` on Windows. It is renewed at each start. PATH is never changed.
- A launcher says at its top that paperbank made it. A file or link that does not is left alone. When another `paperbank` is anywhere on the user's PATH (from pip or uv), nothing is written beside it: the launcher stays in the app's own folder.
- "Copy a line for your agent" in the paperbank menu of a Mac copies what to tell an agent, with the command's name when a login shell finds the launcher by it, else with its full path.

## Never

- A command, file or link of the user's overwritten or hidden by the app's launcher.

- A step to install a skill before an agent can start.

## Where it lives

- `skills/paperbank/SKILL.md`, `src/paperbank/skill.md`, `src/paperbank/skill.py`, `src/paperbank/cli/main.py`, `src/paperbank/cli/mcp.py`.
- `src-tauri/src/agent_door.rs` (the same file in canvae, folio and narro), `src-tauri/src/agent_menu.rs`, `src-tauri/src/local.rs`.

## Checks

- `tests/test_skill.py`: the copy is the same file; the start's size and its topics; every command is in `all`; the printed text, `--help`, the refusal's line and the MCP instructions.
- `cd src-tauri && cargo test agent_door`: the launcher runs the program with its settings and the agent's words; it is renewed when the app moved; somebody else's file, link or command stays.
