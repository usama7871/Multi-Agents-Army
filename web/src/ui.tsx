import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { fmtDuration, fmtTokens, fmtUsd, scoreTone, shortTask } from "./format";
import type { NodeUsage, Role, RunStatus, TraceEntry } from "./types";
import { ROLE_INFO } from "./types";

/* ------------------------------------------------------------------ */
/* Icons                                                               */
/* ------------------------------------------------------------------ */

export type IconName =
  | "dashboard"
  | "bolt"
  | "history"
  | "settings"
  | "user"
  | "logout"
  | "play"
  | "stop"
  | "check"
  | "x"
  | "alert"
  | "key"
  | "refresh"
  | "trash"
  | "arrow"
  | "clock"
  | "coins"
  | "cpu"
  | "shield"
  | "copy"
  | "chevron"
  | "spark"
  | "lock";

const ICONS: Record<IconName, ReactNode> = {
  dashboard: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  bolt: <path d="M13 2 4.5 13.5H11l-1 8.5 8.5-11.5H12l1-8.5Z" />,
  history: (
    <>
      <path d="M3 12a9 9 0 1 0 2.6-6.3" />
      <path d="M3 4v4.5h4.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  settings: (
    <>
      <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
      <circle cx="16" cy="6" r="2" />
      <circle cx="10" cy="12" r="2" />
      <circle cx="18" cy="18" r="2" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  logout: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="M16 17l5-5-5-5M21 12H9" />
    </>
  ),
  play: <path d="M7 4.5v15l13-7.5-13-7.5Z" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  check: <path d="m4.5 12.5 5 5 10-11" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  alert: (
    <>
      <path d="M12 3 2.8 20h18.4L12 3Z" />
      <path d="M12 9v5M12 17.5v.5" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="m11 12 8-8M16 7l2.5 2.5M13.5 9.5 16 12" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 1 0-2 6.3" />
      <path d="M20 4v7h-7" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
      <path d="M10 11v5M14 11v5" />
    </>
  ),
  arrow: <path d="M4 12h16M14 6l6 6-6 6" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  coins: (
    <>
      <ellipse cx="9" cy="7" rx="6" ry="3" />
      <path d="M3 7v4c0 1.7 2.7 3 6 3s6-1.3 6-3V7" />
      <path d="M9 14v4c0 1.7 2.7 3 6 3s6-1.3 6-3v-7" />
    </>
  ),
  cpu: (
    <>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
    </>
  ),
  shield: <path d="M12 3 4 6v6c0 5 3.4 8 8 9 4.6-1 8-4 8-9V6l-8-3Z" />,
  copy: (
    <>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </>
  ),
  chevron: <path d="m9 6 6 6-6 6" />,
  spark: (
    <>
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" />
    </>
  ),
  lock: (
    <>
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }): ReactNode {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */

type ButtonVariant = "primary" | "default" | "ghost" | "danger";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md";
  loading?: boolean;
  icon?: IconName;
}

export function Button({
  variant = "default",
  size = "md",
  loading = false,
  icon,
  children,
  className,
  disabled,
  type = "button",
  ...rest
}: ButtonProps): ReactNode {
  return (
    <button
      type={type}
      className={["btn", `btn-${variant}`, `btn-${size}`, className ?? ""].join(" ").trim()}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Spinner size={14} /> : icon ? <Icon name={icon} size={16} /> : null}
      {children}
    </button>
  );
}

export function Spinner({ size = 18 }: { size?: number }): ReactNode {
  return <span className="spinner" style={{ width: size, height: size }} aria-label="Loading" />;
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
  tone,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  tone?: "accent" | "danger";
}): ReactNode {
  return (
    <section className={["card", tone ? `card-${tone}` : "", className ?? ""].join(" ").trim()}>
      {(title || actions) && (
        <header className="card-head">
          <div className="card-heading">
            {title && <h3>{title}</h3>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      <div className={bodyClassName ?? ""}>{children}</div>
    </section>
  );
}

type Tone = "neutral" | "ok" | "warn" | "danger" | "info" | "muted";

export function Badge({
  tone = "neutral",
  dot = false,
  children,
}: {
  tone?: Tone;
  dot?: boolean;
  children: ReactNode;
}): ReactNode {
  return (
    <span className={`badge badge-${tone}`}>
      {dot && <span className="badge-dot" />}
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}): ReactNode {
  return (
    <div className={["field", className ?? ""].join(" ").trim()}>
      <label className="field-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {error ? <p className="field-error">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}): ReactNode {
  return (
    <label className={["toggle", disabled ? "is-disabled" : ""].join(" ").trim()}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="toggle-track" aria-hidden="true">
        <span className="toggle-thumb" />
      </span>
      <span className="toggle-copy">
        <span className="toggle-label">{label}</span>
        {description && <span className="toggle-desc">{description}</span>}
      </span>
    </label>
  );
}

export function Alert({
  tone = "info",
  title,
  children,
  action,
}: {
  tone?: "info" | "ok" | "warn" | "danger";
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}): ReactNode {
  return (
    <div className={`alert alert-${tone}`} role={tone === "danger" ? "alert" : undefined}>
      <span className="alert-icon">
        <Icon name={tone === "danger" || tone === "warn" ? "alert" : tone === "ok" ? "check" : "spark"} size={18} />
      </span>
      <div className="alert-body">
        {title && <strong>{title}</strong>}
        {children && <div className="alert-text">{children}</div>}
      </div>
      {action && <div className="alert-action">{action}</div>}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon,
  tone = "neutral",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: IconName;
  tone?: "neutral" | "accent" | "ok" | "warn";
}): ReactNode {
  return (
    <div className={`stat stat-${tone}`}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {icon && (
          <span className="stat-icon">
            <Icon name={icon} size={16} />
          </span>
        )}
      </div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

export function EmptyState({
  icon = "spark",
  title,
  description,
  action,
}: {
  icon?: IconName;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}): ReactNode {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon name={icon} size={22} />
      </span>
      <strong>{title}</strong>
      {description && <p>{description}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

export function StatusBadge({ status, live }: { status: RunStatus; live?: boolean }): ReactNode {
  if (status === "running") {
    return (
      <Badge tone="info" dot>
        {live ? "Live" : "Running"}
      </Badge>
    );
  }
  if (status === "done") return <Badge tone="ok">Complete</Badge>;
  if (status === "canceled") return <Badge tone="muted">Canceled</Badge>;
  return <Badge tone="danger">Failed</Badge>;
}

export function NodeBadge({ node }: { node: Role }): ReactNode {
  return <span className={`node-badge node-${node}`}>{ROLE_INFO[node]?.label ?? node}</span>;
}

export function LiveDot(): ReactNode {
  return <span className="live-dot" aria-hidden="true" />;
}

/* ------------------------------------------------------------------ */
/* Score + charts                                                      */
/* ------------------------------------------------------------------ */

export function ScoreRing({
  score,
  size = 92,
  caption,
}: {
  score: number | null;
  size?: number;
  caption?: string;
}): ReactNode {
  const radius = (size - 10) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = score === null ? 0 : Math.max(0, Math.min(100, score));
  const dash = (clamped / 100) * circumference;
  const tone = scoreTone(score);

  return (
    <div className={`score-ring score-${tone}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={radius} />
        <circle
          className="ring-value"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeDasharray={`${dash} ${circumference - dash}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="score-ring-center">
        <span className="score-number">{score === null ? "—" : Math.round(score)}</span>
        <span className="score-of">/100</span>
        {caption && <span className="score-caption">{caption}</span>}
      </div>
    </div>
  );
}

export function ScoreChart({
  points,
  height = 190,
}: {
  points: { at: string; score: number | null }[];
  height?: number;
}): ReactNode {
  const scored = points.filter(
    (point): point is { at: string; score: number } => point.score !== null,
  );

  if (scored.length === 0) {
    return <EmptyState icon="spark" title="No scores yet" description="Run a task to plot critic scores over time." />;
  }

  const width = 640;
  const padX = 34;
  const padY = 24;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const xAt = (index: number): number =>
    scored.length === 1 ? width / 2 : padX + (index * plotW) / (scored.length - 1);
  const yAt = (value: number): number => height - padY - (value / 100) * plotH;

  const coords = scored.map((point, index) => ({ x: xAt(index), y: yAt(point.score), point }));
  const line = coords.map((coord) => `${coord.x.toFixed(1)},${coord.y.toFixed(1)}`).join(" ");
  const first = coords.at(0);
  const last = coords.at(-1);
  const area =
    first && last
      ? `M ${first.x} ${height - padY} L ${coords
          .map((coord) => `${coord.x} ${coord.y}`)
          .join(" L ")} L ${last.x} ${height - padY} Z`
      : "";

  return (
    <div className="chart-wrap">
      <svg
        className="score-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Critic score trend"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#5eead4" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#5eead4" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 25, 50, 75, 100].map((tick) => (
          <g key={tick}>
            <line
              className="chart-grid"
              x1={padX}
              x2={width - padX}
              y1={yAt(tick)}
              y2={yAt(tick)}
            />
            <text className="chart-tick" x={6} y={yAt(tick) + 4}>
              {tick}
            </text>
          </g>
        ))}
        <line className="chart-threshold" x1={padX} x2={width - padX} y1={yAt(80)} y2={yAt(80)} />
        <text className="chart-threshold-label" x={width - padX} y={yAt(80) - 6} textAnchor="end">
          pass · 80
        </text>
        {area && <path d={area} fill="url(#scoreFill)" />}
        <polyline className="chart-line" points={line} />
        {coords.map((coord) => (
          <g key={coord.point.at + String(coord.x)}>
            <circle
              className={`chart-dot ${scoreTone(coord.point.score)}`}
              cx={coord.x}
              cy={coord.y}
              r={4.5}
            >
              <title>{`${coord.point.score}/100 · ${new Date(coord.point.at).toLocaleString()}`}</title>
            </circle>
          </g>
        ))}
      </svg>
      <div className="chart-foot">
        <span>{new Date(scored[0]?.at ?? Date.now()).toLocaleDateString()}</span>
        <span>{scored.length} scored runs</span>
        <span>{new Date(scored.at(-1)?.at ?? Date.now()).toLocaleDateString()}</span>
      </div>
    </div>
  );
}

const ROLE_COLORS: Record<string, string> = {
  supervisor: "#38bdf8",
  researcher: "#fbbf24",
  executor: "#5eead4",
  critic: "#f87171",
  reflector: "#a78bfa",
};

export function AgentBars({ usage }: { usage: NodeUsage[] }): ReactNode {
  if (usage.length === 0) {
    return <EmptyState icon="cpu" title="No agent usage yet" description="Token usage per agent appears here after a run." />;
  }

  const rows = [...usage].sort(
    (a, b) => b.tokensIn + b.tokensOut - (a.tokensIn + a.tokensOut),
  );
  const max = Math.max(...rows.map((row) => row.tokensIn + row.tokensOut), 1);

  return (
    <div className="agent-bars">
      {rows.map((row) => {
        const total = row.tokensIn + row.tokensOut;
        const color = ROLE_COLORS[row.node] ?? "#94a3b8";
        return (
          <div className="agent-bar-row" key={row.node}>
            <div className="agent-bar-label">
              <span className="agent-dot" style={{ background: color }} />
              <span>{ROLE_INFO[row.node as Role]?.label ?? row.node}</span>
              <span className="agent-calls">{row.calls} calls</span>
            </div>
            <div className="agent-bar-track">
              <div
                className="agent-bar-fill"
                style={{ width: `${Math.max(2, (total / max) * 100)}%`, background: color }}
              />
            </div>
            <div className="agent-bar-value">
              <strong>{fmtTokens(total)}</strong>
              <span>{fmtUsd(row.costUsd)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Content blocks                                                      */
/* ------------------------------------------------------------------ */

function renderInline(text: string, keyBase: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyBase}-i${index++}`;
    if (token.startsWith("**")) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`")) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    }
    last = match.index + token.length;
  }

  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/**
 * A deliberately small Markdown renderer for model output. It handles the
 * constructs the agents actually emit (headings, bold/italic, inline code,
 * lists, blockquotes and fences) without pulling in a parser dependency or
 * ever interpreting raw HTML.
 */
export function Prose({ text, muted }: { text: string; muted?: boolean }): ReactNode {
  if (!text.trim()) {
    return <p className="muted small">{muted ? "Not produced yet." : "No content."}</p>;
  }

  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let blankAfterList = false;
  let fence: string[] | null = null;
  let key = 0;

  const flushParagraph = (): void => {
    if (paragraph.length === 0) return;
    const current = paragraph;
    paragraph = [];
    blocks.push(
      <p key={`p-${key++}`}>
        {current.map((line, index) => (
          <Fragment key={`line-${index}`}>
            {index > 0 && <br />}
            {renderInline(line, `p${key}-${index}`)}
          </Fragment>
        ))}
      </p>,
    );
  };

  const flushList = (): void => {
    if (!list) return;
    const current = list;
    list = null;
    blankAfterList = false;
    const items = current.items.map((item, index) => (
      <li key={`item-${index}`}>{renderInline(item, `l${key}-${index}`)}</li>
    ));
    blocks.push(
      current.ordered ? (
        <ol key={`ol-${key++}`}>{items}</ol>
      ) : (
        <ul key={`ul-${key++}`}>{items}</ul>
      ),
    );
  };

  const flushAll = (): void => {
    flushParagraph();
    flushList();
  };

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");

    if (fence) {
      if (/^\s*```/.test(line)) {
        blocks.push(
          <pre className="prose-code" key={`pre-${key++}`}>
            <code>{fence.join("\n")}</code>
          </pre>,
        );
        fence = null;
      } else {
        fence.push(raw);
      }
      continue;
    }

    if (/^\s*```/.test(line)) {
      flushAll();
      fence = [];
      continue;
    }

    if (!line.trim()) {
      // A blank line normally ends a block, but Markdown also allows loose
      // lists (items separated by blank lines). Keep the list open until the
      // next non-blank line tells us whether it continues.
      flushParagraph();
      if (list) {
        blankAfterList = true;
      } else {
        flushAll();
      }
      continue;
    }

    if (blankAfterList) {
      const continues =
        list !== null &&
        (list.ordered
          ? /^\s*\d+[.)]\s+/.test(line)
          : /^\s*[-*+]\s+/.test(line));
      if (!continues) flushList();
      blankAfterList = false;
    }

    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      flushAll();
      blocks.push(<hr key={`hr-${key++}`} />);
      continue;
    }

    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      flushAll();
      const level = (heading[1] ?? "#").length;
      const content = renderInline(heading[2] ?? "", `h${key}`);
      blocks.push(
        level <= 2 ? (
          <h3 key={`h-${key++}`}>{content}</h3>
        ) : (
          <h4 key={`h-${key++}`}>{content}</h4>
        ),
      );
      continue;
    }

    const bullet = /^\s*[-*+]\s+(.+)$/.exec(line);
    if (bullet) {
      flushParagraph();
      if (!list || list.ordered) {
        flushList();
        list = { ordered: false, items: [] };
      }
      list.items.push(bullet[1] ?? "");
      continue;
    }

    const ordered = /^\s*\d+[.)]\s+(.+)$/.exec(line);
    if (ordered) {
      flushParagraph();
      if (!list || !list.ordered) {
        flushList();
        list = { ordered: true, items: [] };
      }
      list.items.push(ordered[1] ?? "");
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      flushAll();
      blocks.push(
        <blockquote key={`q-${key++}`}>
          {renderInline(line.replace(/^\s*>\s?/, ""), `q${key}`)}
        </blockquote>,
      );
      continue;
    }

    flushList();
    paragraph.push(line);
  }

  if (fence) {
    blocks.push(
      <pre className="prose-code" key={`pre-${key++}`}>
        <code>{fence.join("\n")}</code>
      </pre>,
    );
  }
  flushAll();

  return <div className="prose">{blocks}</div>;
}

export function TraceTable({ trace }: { trace: TraceEntry[] }): ReactNode {
  if (trace.length === 0) {
    return <p className="muted small">No model calls recorded yet.</p>;
  }
  return (
    <div className="table-scroll">
      <table className="table trace-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Agent</th>
            <th>Note</th>
            <th className="num">Tokens</th>
            <th className="num">Cost</th>
            <th className="num">Time</th>
          </tr>
        </thead>
        <tbody>
          {trace.map((entry, index) => (
            <tr key={`${entry.node}-${index}-${entry.ms}`}>
              <td className="muted">{index + 1}</td>
              <td>
                <NodeBadge node={entry.node} />
                <div className="trace-model">{entry.model}</div>
              </td>
              <td className="trace-note">{shortTask(entry.note, 140)}</td>
              <td className="num mono">
                {fmtTokens(entry.tokensIn)} <span className="muted">/</span> {fmtTokens(entry.tokensOut)}
              </td>
              <td className="num mono">{fmtUsd(entry.costUsd)}</td>
              <td className="num mono">{fmtDuration(entry.ms)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }): ReactNode {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const copy = (): void => {
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(true);
        if (timer.current !== null) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => undefined);
  };

  return (
    <Button size="sm" variant="ghost" icon={copied ? "check" : "copy"} onClick={copy}>
      {copied ? "Copied" : label}
    </Button>
  );
}

export function Skeleton({ lines = 3 }: { lines?: number }): ReactNode {
  return (
    <div className="skeleton" aria-hidden="true">
      {Array.from({ length: lines }, (_, index) => (
        <span key={index} style={{ width: `${100 - index * 12}%` }} />
      ))}
    </div>
  );
}
