import { useEffect, useState } from "react";

// Hash routes work identically in Tauri (tauri://) and when served by the SUBZERO server.
export type Route =
  | { page: "dashboard" }
  | { page: "subscriptions" }
  | { page: "subscription"; id: string }
  | { page: "calendar" }
  | { page: "savings" }
  | { page: "statistics" }
  | { page: "settings"; tab?: string };

export function parseRoute(hash: string): Route {
  const [page, arg] = hash.replace(/^#\/?/, "").split("/");
  switch (page) {
    case "subscriptions":
      return arg ? { page: "subscription", id: decodeURIComponent(arg) } : { page: "subscriptions" };
    case "calendar":
    case "savings":
    case "statistics":
      return { page };
    case "settings":
      return { page: "settings", tab: arg };
    default:
      return { page: "dashboard" };
  }
}

export function href(route: Route): string {
  if (route.page === "subscription") return `#/subscriptions/${encodeURIComponent(route.id)}`;
  if (route.page === "settings" && route.tab) return `#/settings/${route.tab}`;
  return `#/${route.page === "dashboard" ? "" : route.page}`;
}

export function navigate(route: Route) {
  window.location.hash = href(route);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseRoute(window.location.hash));
      document.getElementById("main")?.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}
