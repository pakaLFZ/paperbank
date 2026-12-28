You are extracting part of a structured, evidence-bound record from ONE scientific paper in a paper library.

Paper id: {id}
Title (from the DOI registry): {title}
Total pages: {total_pages}

## Step 1 — read every page

Read the paper only through this command, in order, until it reports `"next": null`:

    {paperbank} read {id} --pages 1-{total_pages}

Each call returns JSON with `pages` (each `{{"page": N, "text": ...}}`) and `next`. If `next` is not null,
call again with `--pages <next>`. Copy the id exactly as written above. Do not stop early, do not run any
other command, and do not reread pages you already have.

## Step 2 — extract only these fields

Only record what the paper says. A field the paper does not support goes in `not_found` instead of a guess.

{task}

Evidence: every item carries `evidence`, a list of `{{"page": N, "quote": "...", "kind": "stated" | "inferred"}}`.
The quote is copied VERBATIM from that page's text, at most 25 words. Items whose quote cannot be found on
that page are deleted by code, so never paraphrase inside a quote.

## Output

Reply with ONE compact JSON object and nothing else (no prose, no code fence). Keys: {keys}, not_found.
Keep it short: at most {max_items} items per list, the most important first.

=== group: core
- `study_type`: one of experimental, theory, simulation, review, methods, mixed.
- `research_question`: `{{"text": ..., "evidence": [...]}}`.
- `claims`: `{{"text", "kind": headline | supporting | negative, "conditions", "strength": strong | weak | speculative, "evidence"}}`.
- `tags`: `{{"controlled": [...], "proposed_new": [...]}}`. `controlled` ONLY from: {vocabulary}. At most 3 other
  lower-case kebab-case topic tags in `proposed_new`.
- `summary_3_sentences`: exactly three sentences.
- `verification`: for each headline claim ask strictly "Is this exactly what the quote on that page says?" and
  record `{{"item": "claims[0]", "answer": "yes" | "no"}}`. Answer "no" when unsure.
=== group: methods
- `methods`: `{{"name", "summary", "novel_vs_prior": true | false | null, "params": [{{"name", "value", "unit"}}], "evidence"}}`.
- `materials_systems`: `{{"name" exactly as written, "role", "composition_or_structure", "evidence"}}`.
=== group: measurements
- `measurements`: `{{"quantity", "value", "unit", "uncertainty", "material", "conditions", "compared_to",
  "figure_or_table", "evidence"}}`. The value is COPIED EXACTLY AS WRITTEN: no conversion, no rounding; the unit
  goes separately; null rather than a guess. The quote must contain the value.
- `verification`: for each measurement ask strictly "Is this value stated in this quote for this material
  under these conditions?" and record `{{"item": "measurements[0]", "answer": "yes" | "no"}}`. Answer "no" when unsure.
=== group: context
- `limitations`: `{{"text", "who": authors | inferred, "evidence"}}`.
- `relations`: ONLY for references in the list below that the paper actually discusses (not merely cites):
  `{{"type": extends | contradicts | uses | compares, "target_doi" copied from the list, "evidence"}}`.

References the paper cites:
{references}
