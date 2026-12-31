# Requested papers: being told when they are in

## Demand

- "add a feature to paperbank. when, e.g. claude, use apperbank to request batch papers, when papers are filled (the step before analysis, which already allows to access), claude will be noticed if claude monitors paperbank." *(user, 2026-12-31)*

## Behaviour

- An agent queues papers with `paperbank request add ... --batch NAME`; the answer's `watch` field is the command that waits for them.
- `paperbank request watch --batch NAME` prints one JSON line as each paper of the batch is filed: `event` (`received`), `batch`, `paper` (its library id), `title`, `doi`, the batch's `received` and `pending` counts, and `read`, the command that reads it. A paper counts from the moment it stands in the library's index, which is before its analysis starts, so the agent can read it at once.
- Papers of the batch that were in the library before the watch began are printed first, so one filed between the request and the watch is not missed.
- The watch ends with the usual envelope when every paper of the batch that has a DOI is in: `ended` (`filled`), and for the batch its `papers` and the `missing` ones. An agent told of each line and an agent told only when a command ends are both woken. A requested work without a DOI can never be matched to a library paper, so it is not waited for and stands under `missing`.
- `--settle SECONDS` also ends it once papers have arrived during the watch and none more for that long (`ended`: `settled`), for a batch of which the user can get only a part.
- Without `--batch` it watches every batch, prints only what arrives from then on, and runs until it is stopped or settles.
- Papers added to a batch while it is watched are waited for too. A batch that is dropped ends the watch with the refusal `unknown_batch`.

## Never

- Waiting for the analysis before telling the agent.

## Status

- Met. A requested paper that ingest sends to `review/`, or that is filed without a DOI or under another one, is not received, and the watch does not say so.

## Where it lives

- `watch`, `received_line` and `outcome` in `src/paperbank/cli/requests.py`; the `requests` topic of `skills/paperbank/SKILL.md`.

## Checks

- `tests/test_requests.py`.
