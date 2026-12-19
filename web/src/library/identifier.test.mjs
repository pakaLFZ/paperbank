import * as i from "./identifier.ts";
import { test } from "node:test";
import assert from "node:assert/strict";

test("a typed DOI or arXiv id is read in every usual form", () => {
  const doi = { kind: "doi", doi: "10.1103/physrevb.64.184307" };
  for (const typed of ["10.1103/PhysRevB.64.184307", " doi:10.1103/PhysRevB.64.184307 ", "https://doi.org/10.1103/PhysRevB.64.184307"])
    assert.deepEqual(i.identifierIn(typed), doi);
  const arxiv = { kind: "arxiv", id: "1703.06114" };
  for (const typed of ["1703.06114", "1703.06114v3", "arXiv:1703.06114", "https://arxiv.org/abs/1703.06114v2",
    "https://arxiv.org/pdf/1703.06114.pdf", "10.48550/arXiv.1703.06114", "https://doi.org/10.48550/arxiv.1703.06114"])
    assert.deepEqual(i.identifierIn(typed), arxiv);
  assert.deepEqual(i.identifierIn("arXiv:hep-th/9901001v1"), { kind: "arxiv", id: "hep-th/9901001" });
  for (const words of ["deep sets", "2017", "hep-th/9901001", "point net 3d", "10.1103"]) assert.equal(i.identifierIn(words), null);
});

test("an identifier matches a stored DOI and a page that prints it", () => {
  const arxiv = i.identifierIn("1703.06114");
  assert.ok(i.isIdentified("10.48550/arxiv.1703.06114", arxiv));
  assert.ok(!i.isIdentified("10.1109/cvpr.2017.16", arxiv));
  assert.ok(i.isIdentified("10.1103/physrevb.64.184307", i.identifierIn("10.1103/PhysRevB.64.184307")));
  assert.ok(i.printsIdentifier(" … arXiv:[1703.06114v3]  [cs.LG]", arxiv));
  assert.ok(i.printsIdentifier("DOI: [10.1103/PhysRevB.64.184307]", i.identifierIn("10.1103/PhysRevB.64.184307")));
  assert.ok(!i.printsIdentifier("arXiv:[1612.00593v2]", arxiv));
});
