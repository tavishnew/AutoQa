import type { ComponentType, ReactNode } from "react";
import { Link as ReactRouterLink } from "react-router-dom";

export const Link = ReactRouterLink;
export { NavLink } from "react-router-dom";

export type RouteDefinition = {
  component: ComponentType;
  head?: () => unknown;
  [key: string]: unknown;
};

export function createFileRoute(_path: string) {
  return (definition: RouteDefinition) => definition;
}

export function Outlet({ children }: { children?: ReactNode }) {
  return <>{children}</>;
}
