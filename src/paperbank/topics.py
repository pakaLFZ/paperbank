"""Folders by topic: papers grouped by the words and tags they share, two levels deep, each folder named by the tag or phrase that sets it apart from the rest of the library. Values in, values out; the same papers always give the same folders."""

from __future__ import annotations

import math
import random
import re
from collections import Counter

STOPWORDS = frozenset("""
a about above across after again against all almost also although always among an and another any are around as at
be because been before being below between both but by can could did do does doing done down due during each either
else enough especially even ever every few for from further had has have having here how however if in into is it its
itself just least less like made make many may might more most much must near need neither never new no nor not now of
off often on once one only onto or other others our out over own per perhaps rather same several shall she should show
shown shows since so some such than that the their them themselves then there these they this those though through
thus to together too toward towards under until up upon us use used uses using very via was we well were what when
where whether which while who whom whose why will with within without would yet you your
paper study studies work result results approach based present presented report reported reports find found
first second third two three four five high low large small different various effect effects new novel well
here show shows shown provide provides propose proposed demonstrate demonstrated investigate investigated
obtain obtained observed observe compared comparison significant significantly important analysis method methods
data value values case cases model models type types order level levels range ratio number total single
""".split())
TOP_FOLDERS = 12
SUB_SPLIT_MIN = 14
SUB_FOLDERS = 5
FOLDER_MIN = 3
COMMON_SHARE = 0.1
LABEL_COVER_MIN = 0.2
ROUNDS = 20
RESTARTS = 4
WORD = re.compile(r"[a-z][a-z0-9]*(?:-[a-z0-9]+)*")
SURFACE = re.compile(r"[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*")


def stem(word: str) -> str:
    if len(word) > 4 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us", "is")):
        return word[:-1]
    return word


def terms(text: str) -> list[str]:
    words = []
    for word in WORD.findall(text.lower()):
        if len(word) > 2 and word not in STOPWORDS and not word.isdigit():
            words.append(stem(word))
        else:
            words.append("")
    out = []
    for i, word in enumerate(words):
        if not word:
            continue
        out.append(word)
        if i + 1 < len(words) and words[i + 1] and words[i + 1] != word:
            out.append(word + " " + words[i + 1])
    return out


def surfaces(docs: list[dict]) -> dict[str, str]:
    """The spelling each stemmed word has most often in titles, so a folder reads MOF, CO2 or Voronoi as the papers write it."""
    seen: dict[str, Counter] = {}
    for doc in docs:
        for word in SURFACE.findall((doc.get("title") or "") + " " + (doc.get("text") or "")):
            plain = word[:1].isupper() and word[1:].islower()
            seen.setdefault(stem(word.lower()), Counter())[word.lower() if plain else word] += 1
    out = {}
    for key, counts in seen.items():
        out[key] = counts.most_common(1)[0][0]
    return out


def vectors(docs: list[dict]) -> tuple[list[dict[str, float]], Counter]:
    counts = []
    for doc in docs:
        bag: Counter = Counter()
        for term in terms(doc.get("title") or ""):
            bag[term] += 3
        for term in terms(doc.get("text") or ""):
            bag[term] += 1
        for tag in doc.get("tags") or []:
            bag["#" + tag] += 4
        counts.append(bag)
    df: Counter = Counter()
    for bag in counts:
        df.update(bag.keys())
    n = len(docs)
    out = []
    for bag in counts:
        vec = {}
        for term, tf in bag.items():
            if 2 <= df[term] <= 0.5 * n:
                vec[term] = (1 + math.log(tf)) * math.log(n / df[term])
        norm = math.sqrt(sum(w * w for w in vec.values())) or 1.0
        out.append({t: w / norm for t, w in vec.items()})
    return out, df


def dot(a: dict[str, float], b: dict[str, float]) -> float:
    if len(a) > len(b):
        a, b = b, a
    return sum(w * b.get(t, 0.0) for t, w in a.items())


def mean(vecs: list[dict[str, float]]) -> dict[str, float]:
    total: dict[str, float] = {}
    for vec in vecs:
        for t, w in vec.items():
            total[t] = total.get(t, 0.0) + w
    norm = math.sqrt(sum(w * w for w in total.values())) or 1.0
    return {t: w / norm for t, w in total.items()}


def kmeans(vecs: list[dict[str, float]], k: int) -> list[list[int]]:
    """The tightest of RESTARTS runs of spherical k-means, each seeded by k-means++ from its own fixed seed."""
    best, best_fit = [], -1.0
    for seed in range(RESTARTS):
        groups = one_kmeans(vecs, k, seed)
        fit = 0.0
        for group in groups:
            centre = mean([vecs[i] for i in group])
            fit += sum(dot(vecs[i], centre) for i in group)
        if fit > best_fit + 1e-9:
            best, best_fit = groups, fit
    return best


def one_kmeans(vecs: list[dict[str, float]], k: int, seed: int) -> list[list[int]]:
    """Spherical k-means; groups under FOLDER_MIN members are folded into their nearest neighbour group."""
    rng = random.Random(seed)
    centres = [vecs[rng.randrange(len(vecs))]]
    while len(centres) < k:
        far = []
        for vec in vecs:
            far.append(max(0.0, 1 - max(dot(vec, c) for c in centres)) ** 2)
        if sum(far) <= 0:
            break
        centres.append(vecs[rng.choices(range(len(vecs)), weights=far)[0]])
    assign = [-1] * len(vecs)
    for _ in range(ROUNDS):
        changed = False
        for i, vec in enumerate(vecs):
            best = max(range(len(centres)), key=lambda c: (dot(vec, centres[c]), -c))
            if best != assign[i]:
                assign[i], changed = best, True
        groups = [[i for i, a in enumerate(assign) if a == c] for c in range(len(centres))]
        centres = [mean([vecs[i] for i in g]) if g else centres[c] for c, g in enumerate(groups)]
        if not changed:
            break
    while True:
        groups = [g for g in ([i for i, a in enumerate(assign) if a == c] for c in range(len(centres))) if g]
        small = [g for g in groups if len(g) < FOLDER_MIN]
        if not small or len(groups) <= 1:
            return groups
        keep = [c for c in range(len(centres)) if sum(1 for a in assign if a == c) >= FOLDER_MIN]
        if not keep:
            return groups
        for i in small[0]:
            assign[i] = max(keep, key=lambda c: (dot(vecs[i], centres[c]), -c))


def naming_terms(doc: dict) -> set[str]:
    """What a folder may be named by: the paper's tags and the words and phrases of its title, never its body text."""
    out = set()
    for tag in doc.get("tags") or []:
        out.add("#" + tag)
    for term in terms(doc.get("title") or ""):
        out.add(term)
    return out


def label(group: list[int], named: list[set[str]], named_df: Counter, n: int, taken: set[str], names: dict[str, str],
          parent: str = "") -> str:
    """The tag or title phrase most particular to the group: shared by many of its papers, rare in the library, not a sibling's name and not words of its parent's."""
    parent_words = set(parent.casefold().split())
    inside: Counter = Counter()
    for i in group:
        inside.update(named[i])
    best, best_score = "", -1.0
    for term, hits in sorted(inside.items()):
        if named_df[term] > COMMON_SHARE * n or named_df[term] < 2:
            continue
        cover = hits / len(group)
        score = (cover if cover >= LABEL_COVER_MIN else cover / 10) * math.log(n / named_df[term]) * (1.3 if term.startswith("#") else 1.15 if " " in term else 1.0)
        text = readable(term, names)
        if parent_words and set(text.casefold().split()) <= parent_words:
            continue
        if score > best_score and text.casefold() not in taken:
            best, best_score = text, score
    if best:
        return best
    for term, _ in sorted(inside.items(), key=lambda item: (-item[1], item[0])):
        text = readable(term, names)
        if text.casefold() not in taken and not (parent_words and set(text.casefold().split()) <= parent_words):
            return text
    return "Other"


def readable(term: str, names: dict[str, str]) -> str:
    words = []
    for word in term.lstrip("#").replace("-", " ").split():
        words.append(names.get(word, word))
    text = " ".join(words)
    return text[:1].upper() + text[1:]


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def ordered(group: list[int], docs: list[dict]) -> list[str]:
    ids = []
    for i in sorted(group, key=lambda i: (-(docs[i].get("year") or 0), (docs[i].get("title") or "").casefold())):
        ids.append(docs[i]["id"])
    return ids


def folders(docs: list[dict]) -> list[dict]:
    """docs: [{id, title, text, tags, year}] -> [{key, label, papers: [id], folders: [...]}], largest first; a folder with sub-folders lists its papers only inside them."""
    if not docs:
        return []
    docs = sorted(docs, key=lambda d: d["id"])
    vecs, _ = vectors(docs)
    names = surfaces(docs)
    named = [naming_terms(doc) for doc in docs]
    named_df: Counter = Counter()
    for terms_of_doc in named:
        named_df.update(terms_of_doc)
    n = len(docs)
    k = max(1, min(TOP_FOLDERS, round(math.sqrt(n / 3))))
    out = []
    taken: set[str] = set()
    for group in sorted(kmeans(vecs, k), key=lambda g: (-len(g), min(g))):
        name = label(group, named, named_df, n, taken, names)
        taken.add(name.casefold())
        folder = {"key": slug(name), "label": name, "papers": [], "folders": []}
        if len(group) >= SUB_SPLIT_MIN:
            inner = [vecs[i] for i in group]
            sub_k = min(SUB_FOLDERS, max(2, round(math.sqrt(len(group) / 2))))
            parts = kmeans(inner, sub_k)
            if len(parts) > 1:
                sub_taken = {name.casefold()}
                for part in sorted(parts, key=lambda g: (-len(g), min(g))):
                    members = [group[j] for j in part]
                    sub_name = label(members, named, named_df, n, sub_taken, names, name)
                    sub_taken.add(sub_name.casefold())
                    folder["folders"].append({"key": folder["key"] + "/" + slug(sub_name), "label": sub_name,
                                              "papers": ordered(members, docs), "folders": []})
        if not folder["folders"]:
            folder["papers"] = ordered(group, docs)
        out.append(folder)
    return out
