import { useEffect, useState, type MouseEvent } from "react";

export type Route =
  | { page: "library"; q: string }
  | { page: "notes"; q: string }
  | { page: "topics"; view: TopicView; at: string | null }
  | { page: "settings" }
  | { page: "read"; paper: string; pageNumber: number | null; note: string | null; find: string | null };

export type TopicView = "map" | "links" | "outline" | "folders";

const TOPIC_VIEWS: TopicView[] = ["map", "links", "outline", "folders"];

export function topicsHref(view: TopicView, at: string | null = null): string {
  const params = new URLSearchParams();
  if (view !== "map") params.set("view", view);
  if ((view === "folders" || view === "links") && at) params.set("at", at);
  const text = params.toString();
  return `/topics${text ? `?${text}` : ""}`;
}

export function parse(location: Location): Route {
  const params = new URLSearchParams(location.search);
  if (location.pathname.startsWith("/read/")) {
    const page = Number(params.get("page"));
    return {
      page: "read",
      paper: location.pathname.slice("/read/".length),
      pageNumber: Number.isFinite(page) && page > 0 ? page : null,
      note: params.get("note"),
      find: params.get("find"),
    };
  }
  if (location.pathname === "/settings") return { page: "settings" };
  if (location.pathname === "/topics") {
    const view = params.get("view");
    return { page: "topics", view: TOPIC_VIEWS.find((each) => each === view) ?? "map", at: params.get("at") };
  }
  if (location.pathname === "/notes") return { page: "notes", q: params.get("q") ?? "" };
  return { page: "library", q: params.get("q") ?? "" };
}

export function go(href: string, replace = false): void {
  if (replace) history.replaceState(null, "", href);
  else history.pushState(null, "", href);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(window.location));
  useEffect(() => {
    const update = () => setRoute(parse(window.location));
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  return route;
}

export function readHref(paper: string, page?: number | null, note?: string | null, find?: string | null): string {
  const params = new URLSearchParams();
  if (page) params.set("page", String(page));
  if (note) params.set("note", note);
  if (find) params.set("find", find);
  const text = params.toString();
  return `/read/${paper}${text ? `?${text}` : ""}`;
}

/** A plain left click on an <a> goes in place; any modifier keeps the browser's own behaviour (new tab). */
export function linkClick(event: MouseEvent, href: string): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go(href);
}
