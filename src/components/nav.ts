import type { MouseEvent } from "react";
import type { IconSvgElement } from "@hugeicons/react";

export type NavItem = {
  id: string;
  label: string;
  icon: IconSvgElement;
  href?: string;
  active?: boolean;
  onClick?: (event: MouseEvent<HTMLAnchorElement | HTMLButtonElement>) => void;
};
