import type { IconSvgElement } from "@hugeicons/react";

export type NavItem = {
  id: string;
  label: string;
  icon: IconSvgElement;
  href?: string;
  active?: boolean;
  onClick?: () => void;
};
