import type { ReactNode } from "react";
import { Icon } from "./ui";

export function Brand({ compact = false }: { compact?: boolean }): ReactNode {
  return (
    <div className={compact ? "brand brand-compact" : "brand"}>
      <span className="brand-glyph">
        <Icon name="bolt" size={compact ? 16 : 20} />
      </span>
      <span className="brand-text">
        <strong>ARMY</strong>
        <span>CONTROL</span>
      </span>
    </div>
  );
}
