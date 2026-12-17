import { useEffect, useState } from "react";

export interface Route {
  page: string;
  param: string;
}

function readRoute(): Route {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [page, ...rest] = raw.split("/");
  return { page: page || "dashboard", param: rest.join("/") };
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(readRoute);

  useEffect(() => {
    const onChange = (): void => setRoute(readRoute());
    window.addEventListener("hashchange", onChange);
    if (!window.location.hash) window.location.hash = "#/dashboard";
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  return route;
}

export function navigate(path: string): void {
  window.location.hash = `#/${path.replace(/^#?\/*/, "")}`;
}
