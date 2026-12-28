"""Groups of papers that link among themselves: the Louvain method (Blondel, Guillaume, Lambiotte and Lefebvre 2008, https://arxiv.org/abs/0803.0476) on undirected links. Values in, values out; the same links always give the same groups."""

from __future__ import annotations

from collections import defaultdict

LEAST_GAIN = 1e-9
ROUNDS = 30


def moved(near: list[dict[int, float]], degree: list[float], total: float) -> list[int]:
    """One Louvain pass: each node in turn joins the neighbouring group that raises the modularity most, until none moves."""
    group = list(range(len(near)))
    weight = degree[:]
    for _ in range(ROUNDS):
        still = True
        for node, links in enumerate(near):
            to = defaultdict(float)
            for other, w in links.items():
                if other != node:
                    to[group[other]] += w
            here = group[node]
            weight[here] -= degree[node]
            best, best_gain = here, to[here] - weight[here] * degree[node] / total
            for each in sorted(to):
                gain = to[each] - weight[each] * degree[node] / total
                if gain > best_gain + LEAST_GAIN:
                    best, best_gain = each, gain
            weight[best] += degree[node]
            if best != here:
                group[node], still = best, False
        if still:
            break
    return group


def groups(links: list[tuple[str, str]]) -> list[list[str]]:
    """The papers of `links` in groups, the largest first, each group sorted."""
    names = sorted({name for pair in links for name in pair})
    number = {name: i for i, name in enumerate(names)}
    near: list[dict[int, float]] = [defaultdict(float) for _ in names]
    for a, b in links:
        near[number[a]][number[b]] += 1.0
        near[number[b]][number[a]] += 1.0
    members = [[name] for name in names]
    degree = [sum(each.values()) for each in near]
    total = sum(degree)
    while total:
        group = moved(near, degree, total)
        kept = sorted(set(group))
        if len(kept) == len(near):
            break
        at = {each: i for i, each in enumerate(kept)}
        joined: list[dict[int, float]] = [defaultdict(float) for _ in kept]
        held: list[list[str]] = [[] for _ in kept]
        weight = [0.0] * len(kept)
        for node, links_of in enumerate(near):
            home = at[group[node]]
            held[home] += members[node]
            weight[home] += degree[node]
            for other, w in links_of.items():
                joined[home][at[group[other]]] += w
        near, members, degree = joined, held, weight
    return sorted((sorted(each) for each in members), key=lambda each: (-len(each), each[0]))
