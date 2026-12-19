import * as c from "./citedText.ts";
import { test } from "node:test";
import assert from "node:assert/strict";

/* The reading of a reference entry, on values (the cases the server-side tests held before it moved to the reader). */
test("reference entries", () => {
const REFERENCES = [
  {key: "r1", author: "C Gamma", year: "2019", "article-title": "Gamma linker rotation barriers", DOI: "10.1234/GAMMA"},
  {key: "r2", unstructured: "Delta, D. & Eps, E. Breathing of soft porous crystals under pressure. J. Porous Mater. 12, 34 (2018)."},
  {key: "r3", DOI: "10.1234/only-a-doi"},
];
assert.deepEqual(c.entry("[12] A. Smith. Deep learn-\ning of things. J. X, 2020."), ["12", "A. Smith. Deep learning of things. J. X, 2020."]);
assert.deepEqual(c.entry("3. Jones, B. Title\nwrapped. Nature 1, 2 (2001)."), ["3", "Jones, B. Title wrapped. Nature 1, 2 (2001)."]);
assert.equal(c.entry("[VSP+17] Vaswani et al. Attention, 2017.")[0], "VSP+17");
assert.equal(c.entry("Smith, A. (2020). A paper. J. X, 1.")[0], null);
assert.equal(c.entry("B. Poczos. Distribution-free distribution regression. AISTATS, 2013. pages")[1], "B. Poczos. Distribution-free distribution regression. AISTATS, 2013.");
assert.equal(c.entry("A. B. Title. In NIPS, pages 1-9, 2016.")[1], "A. B. Title. In NIPS, pages 1-9, 2016.");
assert.equal(c.number("12"), 12); assert.equal(c.number("VSP+17"), null);
assert.equal(c.printedDoi("Nature 596, 583 (2021). https://doi.org/10.1038/s41586-\n021-03819-2"), "10.1038/s41586-021-03819-2");
assert.equal(c.printedDoi("Cell 1 (2020). doi:10.1016/j.\ncell.2020.01.001."), "10.1016/j.cell.2020.01.001");
assert.equal(c.printedDoi("CoRR, abs/1409.0473, 2014."), "10.48550/arxiv.1409.0473");
assert.equal(c.printedDoi("arXiv preprint arXiv:1607.06450, 2016."), "10.48550/arxiv.1607.06450");
assert.equal(c.printedDoi("Smith, A. A paper. J. X 1, 2 (2020)."), null);
assert.equal(c.registryText(REFERENCES[0]), "C Gamma. Gamma linker rotation barriers (2019).");
assert.ok(c.registryText(REFERENCES[1]).startsWith("Delta, D. & Eps, E."));
assert.equal(c.registryText({author: "KA Dill", "article-title": "When will it be solved?", "journal-title": "Curr. Opin.", volume: "17", "first-page": "342", year: "2007"}), "KA Dill. When will it be solved? Curr. Opin. 17, 342 (2007).");
assert.equal(c.registryText({}), "");
assert.equal(c.registryReference("C. Gamma, Gamma linker rotation barriers, J. Chem. 2019, 4, 5.", 1, REFERENCES, 5, 4), REFERENCES[0]);
assert.equal(c.registryReference("D. Delta and E. Eps, Breathing of soft porous crystals under pressure, J. Porous Mater., 2018, 12, 34.", 1, REFERENCES, 5, 4), REFERENCES[1]);
assert.equal(c.registryReference("Q. Other, Unrelated words here, 1999.", 3, REFERENCES, 5, 4), null);
const papers = [{id: "a", title: "Attention Is All You Need", year: 2017, doi: null}, {id: "b", title: "Deep Learning", year: 2015, doi: null}];
assert.equal(c.titled("Vaswani, A. et al. Attention is all you need. NeurIPS (2017).", "", papers, 4)?.id, "a");
assert.equal(c.titled("Vaswani, A. et al. Attention is all you need. NeurIPS (2018).", "", papers, 4), null);
assert.equal(c.titled("Vaswani, A. et al. Attention is what you need. NeurIPS (2017).", "", papers, 4), null);
assert.equal(c.titled("LeCun, Y. Deep learning. Nature (2015).", "", papers, 4), null);
assert.equal(c.titled("4. Vaswani 2017", "Attention is all you need", papers, 4)?.id, "a");
assert.ok(c.isReference("Smith, A., Jones, B. A paper. J. X 1, 2 (2020).", false, 2026));
assert.ok(!c.isReference("Figure 1: The model, its parts. 2020.", true, 2026));
assert.ok(!c.isReference("6.1 Machine Translation On the WMT 2014 task, the model, as shown.", false, 2026));
assert.ok(!c.isReference("Methodology: Claudio Mirabello.", false, 2026));
assert.ok(!c.isReference("Smith, A., Jones, B. A paper. J. X 1, 2 (2031).", false, 2026));
assert.ok(c.isReference("A short entry", true, 2026));
assert.equal(c.normalise("ﬁne  “quoted” – dash"), 'fine "quoted" - dash');
});
