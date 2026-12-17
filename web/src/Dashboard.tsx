import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, errorText } from "./api";
import { DEMO_TASK } from "./examples";
import { fmtRelative, fmtTokens, fmtUsd, scoreTone, shortTask } from "./format";
import { useElapsed } from "./hooks";
import type { DashboardData } from "./types";
import { providerLabel } from "./types";
import {
  AgentBars,
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  ScoreChart,
  Skeleton,
  Stat,
  StatusBadge,
} from "./ui";

export function DashboardPage({ navigate }: { navigate: (path: string) => void }): ReactNode {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const activeElapsed = useElapsed(data?.active?.startedAt ?? null, data?.active?.status === "running");

  const load = useCallback(async (): Promise<void> => {
    try {
      const next = await api.dashboard();
      setData(next);
      setError(null);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 10_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const startDemo = async (): Promise<void> => {
    setDemoBusy(true);
    setError(null);
    try {
      const { run } = await api.startRun({ task: DEMO_TASK, mock: true, reflect: true });
      navigate(`run/${run.id}`);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setDemoBusy(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="page">
        <Skeleton lines={3} />
        <div className="kpi-grid">
          {Array.from({ length: 4 }, (_, index) => (
            <div className="stat" key={index}>
              <Skeleton lines={2} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const totals = data?.totals;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Mission control</h2>
          <p>
            Four agents share one blackboard. The critic stops the loop when the draft is good enough —
            or when the revision budget is spent.
          </p>
        </div>
        <div className="page-actions">
          <Button variant="ghost" size="sm" icon="refresh" onClick={() => void load()}>
            Refresh
          </Button>
          <Button variant="primary" size="sm" icon="bolt" onClick={() => navigate("run")}>
            New run
          </Button>
        </div>
      </div>

      {error && (
        <Alert tone="danger" title="Could not load dashboard">
          {error}
        </Alert>
      )}

      {totals && totals.runs === 0 && (
        <section className="onboard">
          <div className="onboard-copy">
            <Badge tone="info" dot>
              ready
            </Badge>
            <h2>Your army is standing by.</h2>
            <p>
              Give it a mission and watch the Supervisor plan, the Researcher gather notes, the Executor
              draft, and the Critic decide whether to send it back. Start free with the deterministic
              offline demo.
            </p>
            <div className="onboard-actions">
              <Button variant="primary" icon="bolt" onClick={() => navigate("run")}>
                Run your first task
              </Button>
              <Button variant="ghost" icon="play" loading={demoBusy} onClick={() => void startDemo()}>
                Run offline demo
              </Button>
            </div>
          </div>
          <div className="onboard-agents" aria-hidden="true">
            {["Supervisor", "Researcher", "Executor", "Critic"].map((name, index) => (
              <div className="onboard-agent" key={name} style={{ animationDelay: `${index * 90}ms` }}>
                <span className="agent-index">{index + 1}</span>
                <strong>{name}</strong>
                <span>{["plans", "notes", "drafts", "scores"][index]}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {data?.active && (
        <div className="active-banner">
          <div className="active-banner-main">
            <span className="active-pulse" />
            <div>
              <strong>Task in progress</strong>
              <p>{shortTask(data.active.task, 120)}</p>
            </div>
          </div>
          <div className="active-banner-meta">
            <span className="mono">{(activeElapsed / 1000).toFixed(0)}s</span>
            <span className="muted">·</span>
            <span>{providerLabel(data.active.provider)}</span>
            <Button size="sm" variant="primary" icon="arrow" onClick={() => navigate(`run/${data.active?.id ?? ""}`)}>
              Open live run
            </Button>
          </div>
        </div>
      )}

      {totals && (
        <div className="kpi-grid">
          <Stat label="Runs" value={totals.runs} hint={`${totals.calls} model calls total`} icon="history" />
          <Stat
            label="Approval rate"
            value={totals.approvalRate === null ? "—" : `${Math.round(totals.approvalRate * 100)}%`}
            hint={`${totals.scoredRuns} scored runs`}
            icon="shield"
            tone={totals.approvalRate !== null && totals.approvalRate >= 0.6 ? "ok" : "neutral"}
          />
          <Stat
            label="Avg critic score"
            value={totals.avgScore === null ? "—" : Math.round(totals.avgScore)}
            hint="pass threshold 80"
            icon="spark"
            tone={totals.avgScore !== null && totals.avgScore >= 80 ? "ok" : "warn"}
          />
          <Stat
            label="Estimated cost"
            value={fmtUsd(totals.costUsd)}
            hint="list prices · free tiers are $0 in practice"
            icon="coins"
          />
          <Stat
            label="Tokens"
            value={`${fmtTokens(totals.tokensIn)} / ${fmtTokens(totals.tokensOut)}`}
            hint="input / output across all agents"
            icon="cpu"
          />
        </div>
      )}

      {data && (
        <>
          <div className="grid-2">
            <Card
              title="Critic score trend"
              subtitle="Recent runs, oldest to newest. The dashed line is the early-stop threshold."
            >
              <ScoreChart points={data.series} />
            </Card>
            <Card title="Agent usage" subtitle="Where the tokens go across every logged run.">
              <AgentBars usage={data.usage} />
            </Card>
          </div>

          <div className="grid-2">
            <Card
              title="Recent runs"
              subtitle="Click a row to open the full log."
              actions={
                <Button size="sm" variant="ghost" icon="arrow" onClick={() => navigate("history")}>
                  All runs
                </Button>
              }
            >
              {data.recent.length === 0 ? (
                <EmptyState
                  title="No runs logged yet"
                  description="Completed runs are written to disk and listed here."
                  action={
                    <Button size="sm" variant="primary" icon="bolt" onClick={() => navigate("run")}>
                      Start a task
                    </Button>
                  }
                />
              ) : (
                <div className="table-scroll">
                  <table className="table recent-table">
                    <thead>
                      <tr>
                        <th>When</th>
                        <th>Task</th>
                        <th className="num">Score</th>
                        <th className="num">Calls</th>
                        <th className="num">Cost</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recent.map((run) => (
                        <tr
                          key={run.id}
                          className="row-click"
                          onClick={() => navigate(`history/${encodeURIComponent(run.file)}`)}
                        >
                          <td className="muted small nowrap">{fmtRelative(run.startedAt)}</td>
                          <td>
                            <div className="run-task">{shortTask(run.task, 68)}</div>
                            <div className="muted small">
                              {providerLabel(run.provider)}
                              {run.reflect ? " · reflection on" : ""}
                            </div>
                          </td>
                          <td className="num">
                            {run.score === null ? (
                              <span className="muted">—</span>
                            ) : (
                              <Badge tone={scoreTone(run.score)}>{Math.round(run.score)}</Badge>
                            )}
                          </td>
                          <td className="num mono">{run.stats.calls}</td>
                          <td className="num mono">{fmtUsd(run.stats.costUsd)}</td>
                          <td>
                            <StatusBadge status={run.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card
              title="Evolution memory"
              subtitle="Prompt hints saved by the post-run reflection step."
              actions={
                <Button size="sm" variant="ghost" icon="settings" onClick={() => navigate("settings")}>
                  Manage
                </Button>
              }
            >
              {data.hints.length === 0 ? (
                <EmptyState
                  icon="spark"
                  title="No lessons learned yet"
                  description="After a real (non-mock) run, the reflector saves up to three short hints and injects them into the next Supervisor and Executor prompts."
                />
              ) : (
                <div className="hint-stack">
                  {data.hints.map((hint) => (
                    <div className="hint-chip" key={hint}>
                      <Icon name="spark" size={15} />
                      <span>{hint}</span>
                    </div>
                  ))}
                  <p className="muted small">
                    {data.lessons.length} lesson{data.lessons.length === 1 ? "" : "s"} stored in{" "}
                    <code>{data.memoryFile}</code>
                  </p>
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
