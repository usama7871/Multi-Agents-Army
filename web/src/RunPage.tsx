import { useEffect, useState, type ReactNode } from "react";
import { ApiError, api, errorText } from "./api";
import { EXAMPLE_TASKS } from "./examples";
import { fmtDuration, fmtTokens, fmtUsd, shortTask } from "./format";
import { useElapsed } from "./hooks";
import { RunDetailView } from "./RunDetailView";
import type { SettingsResponse, Role, RunDetail } from "./types";
import { providerLabel, ROLE_INFO } from "./types";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Icon,
  LiveDot,
  NodeBadge,
  Prose,
  Skeleton,
  Stat,
  StatusBadge,
  Toggle,
  TraceTable,
} from "./ui";

const DEFAULT_TASK = EXAMPLE_TASKS[0] ?? "";

export function RunPage({
  runId,
  navigate,
}: {
  runId: string | null;
  navigate: (path: string) => void;
}): ReactNode {
  const [task, setTask] = useState(DEFAULT_TASK);
  const [mock, setMock] = useState(false);
  const [reflect, setReflect] = useState(true);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [settings, setSettings] = useState<SettingsResponse | null>(null);

  const [run, setRun] = useState<RunDetail | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [active, setActive] = useState<RunDetail | null>(null);

  useEffect(() => {
    api.settings().then(setSettings).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (runId) {
      setRun(null);
      setPollError(null);
      return undefined;
    }
    let cancelled = false;
    api
      .activeRun()
      .then((result) => {
        if (!cancelled) setActive(result.run);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [runId]);

  useEffect(() => {
    if (!runId) return undefined;
    let cancelled = false;
    let timer = 0;

    const tick = async (): Promise<void> => {
      try {
        const result = await api.getRun(runId);
        if (cancelled) return;
        setRun(result.run);
        setPollError(null);
        if (result.run.status === "running") {
          timer = window.setTimeout(() => void tick(), 900);
        }
      } catch (failure) {
        if (cancelled) return;
        setPollError(errorText(failure));
        timer = window.setTimeout(() => void tick(), 2000);
      }
    };

    void tick();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [runId]);

  const start = async (): Promise<void> => {
    if (starting) return;
    setStarting(true);
    setStartError(null);
    try {
      const result = await api.startRun({ task: task.trim(), mock, reflect });
      navigate(`run/${result.run.id}`);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) {
        const payload = failure.payload as { runId?: string } | undefined;
        if (payload?.runId) {
          navigate(`run/${payload.runId}`);
          return;
        }
      }
      setStartError(errorText(failure));
    } finally {
      setStarting(false);
    }
  };

  const cancel = async (): Promise<void> => {
    if (!run) return;
    setCancelBusy(true);
    try {
      await api.cancelRun(run.id);
    } catch (failure) {
      setPollError(errorText(failure));
    } finally {
      setCancelBusy(false);
    }
  };

  /* ---------------------------------------------------------------- */
  /* Live / result view                                               */
  /* ---------------------------------------------------------------- */

  if (runId) {
    const running = run?.status === "running";
    return (
      <div className="page">
        <div className="page-head">
          <div>
            <h2>{running ? "Live run" : "Run report"}</h2>
            <p>
              {run
                ? shortTask(run.task, 130)
                : "Loading the run state from the local API…"}
            </p>
          </div>
          <div className="page-actions">
            <Button variant="ghost" size="sm" icon="arrow" onClick={() => navigate("run")}>
              New task
            </Button>
            {running && (
              <Button variant="danger" size="sm" icon="stop" loading={cancelBusy} onClick={() => void cancel()}>
                Cancel
              </Button>
            )}
          </div>
        </div>

        {pollError && !run && (
          <Alert tone="danger" title="Could not load the run">
            {pollError}
          </Alert>
        )}

        {!run ? (
          <Card>
            <Skeleton lines={4} />
            <Skeleton lines={3} />
          </Card>
        ) : running ? (
          <LiveRun run={run} />
        ) : (
          <RunDetailView run={run} />
        )}
      </div>
    );
  }

  /* ---------------------------------------------------------------- */
  /* Form                                                             */
  /* ---------------------------------------------------------------- */

  const configuredProvider = settings?.settings.provider ?? null;
  const keyReady = settings?.settings.key.configured ?? false;
  const threshold = settings?.settings.criticThreshold ?? 80;
  const defaultModel = settings ? settings.settings.models.supervisor : "";
  const canStart = task.trim().length >= 3 && !starting;

  return (
    <div className="page">
      <section className="run-hero">
        <div className="run-hero-copy">
          <Badge tone="info" dot>
            4-agent graph
          </Badge>
          <h2>Give the army a mission</h2>
          <p>
            The Supervisor plans and decides if research is worth a call. The Executor drafts, the
            Critic scores, and one revision is allowed by default. A reflection step then saves prompt
            hints for next time.
          </p>
        </div>
        <div className="run-hero-agents">
          {(["supervisor", "researcher", "executor", "critic"] as Role[]).map((role, index) => (
            <div className={`hero-agent role-${role}`} key={role}>
              <span className="hero-agent-index">{index + 1}</span>
              <strong>{ROLE_INFO[role].label}</strong>
              <span>{ROLE_INFO[role].description}</span>
            </div>
          ))}
        </div>
      </section>

      {active && (
        <Alert
          tone="info"
          title="A task is already running"
          action={
            <Button size="sm" variant="primary" icon="arrow" onClick={() => navigate(`run/${active.id}`)}>
              Open run
            </Button>
          }
        >
          {shortTask(active.task, 120)}
        </Alert>
      )}

      {startError && (
        <Alert tone="danger" title="Could not start the task">
          {startError}
        </Alert>
      )}

      <Card className="run-form-card">
        <Field
          label="Task"
          htmlFor="run-task"
          hint={`${task.trim().length} characters · up to 4,000`}
        >
          <textarea
            id="run-task"
            className="input task-input"
            rows={6}
            value={task}
            maxLength={4000}
            onChange={(event) => setTask(event.target.value)}
            placeholder="What should the team work on?"
          />
        </Field>

        <div className="task-presets">
          <span className="preset-label">Try one:</span>
          {EXAMPLE_TASKS.slice(1).map((example) => (
            <button
              type="button"
              className="preset"
              key={example}
              onClick={() => setTask(example)}
            >
              {shortTask(example, 72)}
            </button>
          ))}
        </div>

        <div className="run-config">
          <div className="run-config-item">
            <span className="run-config-label">Provider</span>
            <span className="run-config-value">
              {mock ? (
                <Badge tone="muted">offline mock</Badge>
              ) : configuredProvider ? (
                <Badge tone={keyReady ? "ok" : "warn"} dot>
                  {providerLabel(configuredProvider)} · {defaultModel}
                </Badge>
              ) : (
                <span className="muted small">loading…</span>
              )}
            </span>
          </div>
          <div className="run-config-item">
            <span className="run-config-label">Key</span>
            <span className="run-config-value">
              {mock ? (
                <span className="muted small">not needed</span>
              ) : keyReady ? (
                <span className="ok-text small">
                  <Icon name="check" size={14} /> configured
                </span>
              ) : (
                <span className="warn-text small">
                  <Icon name="alert" size={14} /> missing
                </span>
              )}
            </span>
          </div>
          <div className="run-config-item">
            <span className="run-config-label">Early stop</span>
            <span className="run-config-value small">score ≥ {threshold}</span>
          </div>
          <Button size="sm" variant="ghost" icon="settings" onClick={() => navigate("settings")}>
            Configure
          </Button>
        </div>

        {!mock && !keyReady && settings && (
          <Alert
            tone="warn"
            title={`No ${providerLabel(configuredProvider ?? "")} key configured`}
            action={
              <Button size="sm" variant="default" icon="key" onClick={() => navigate("settings")}>
                Open settings
              </Button>
            }
          >
            A real run needs an API key. Add one in Settings, or switch on Offline mock to try the graph
            without network calls.
          </Alert>
        )}

        <div className="run-options">
          <Toggle
            checked={mock}
            onChange={setMock}
            label="Offline mock"
            description="Deterministic models, no key, no network, $0."
          />
          <Toggle
            checked={reflect}
            onChange={setReflect}
            label="Post-run reflection"
            description="One extra call; saves up to 3 prompt hints for future runs."
          />
        </div>

        <div className="run-submit">
          <span className="muted small">
            Typical run: 3–7 calls · hard cap 9 · est. {fmtUsd(0)} on free tiers
          </span>
          <Button
            variant="primary"
            icon="play"
            loading={starting}
            disabled={!canStart}
            onClick={() => void start()}
          >
            {starting ? "Starting…" : mock ? "Run offline demo" : "Start run"}
          </Button>
        </div>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Live progress                                                       */
/* ------------------------------------------------------------------ */

function LiveRun({ run }: { run: RunDetail }): ReactNode {
  const elapsed = useElapsed(run.startedAt, true);
  const currentNode = run.currentNode;
  const currentLabel = currentNode
    ? (ROLE_INFO[currentNode as Role]?.label ?? currentNode)
    : "Supervisor";

  return (
    <div className="live">
      <div className="live-banner">
        <span className="live-dot" />
        <div>
          <strong>{run.mock ? "Mock run in progress" : "Agents are working"}</strong>
          <p>
            {run.trace.length} call{run.trace.length === 1 ? "" : "s"} done ·{" "}
            {fmtTokens(run.stats.tokensIn)} in / {fmtTokens(run.stats.tokensOut)} out ·{" "}
            {fmtUsd(run.stats.costUsd)}
          </p>
        </div>
        <div className="live-banner-right">
          <StatusBadge status="running" live />
          <span className="mono live-elapsed">{(elapsed / 1000).toFixed(0)}s</span>
        </div>
      </div>

      <div className="kpi-grid compact">
        <Stat label="Calls" value={run.trace.length} icon="cpu" />
        <Stat label="Tokens in" value={fmtTokens(run.stats.tokensIn)} icon="history" />
        <Stat label="Tokens out" value={fmtTokens(run.stats.tokensOut)} icon="history" />
        <Stat label="Est. cost" value={fmtUsd(run.stats.costUsd)} icon="coins" />
      </div>

      <div className="grid-2">
        <Card title="Live timeline" subtitle="Each completed model call, in order.">
          <ol className="timeline">
            {run.trace.map((entry, index) => (
              <li className="timeline-item" key={`${entry.node}-${index}`}>
                <span className="tl-dot is-done">
                  <Icon name="check" size={12} />
                </span>
                <div className="tl-body">
                  <div className="tl-title">
                    <NodeBadge node={entry.node} />
                    <span className="muted small">{shortTask(entry.note, 70)}</span>
                  </div>
                  <div className="tl-meta mono small">
                    {fmtTokens(entry.tokensIn)} / {fmtTokens(entry.tokensOut)} tok ·{" "}
                    {fmtDuration(entry.ms)} · {fmtUsd(entry.costUsd)}
                  </div>
                </div>
              </li>
            ))}
            <li className="timeline-item is-pending">
              <span className="tl-dot is-pending">
                <LiveDot />
              </span>
              <div className="tl-body">
                <div className="tl-title">
                  <strong>{currentLabel}</strong>
                  <span className="muted small">working…</span>
                </div>
              </div>
            </li>
          </ol>
        </Card>

        <Card title="Blackboard so far" subtitle="Shared state updates as nodes finish.">
          <div className="live-state">
            <div className="live-state-row">
              <span className="muted small">Plan</span>
              <span>{run.state.plan ? run.state.plan.goal : "waiting for supervisor"}</span>
            </div>
            <div className="live-state-row">
              <span className="muted small">Research</span>
              <span>
                {run.state.research
                  ? `${run.state.research.length} chars of notes`
                  : "not requested yet"}
              </span>
            </div>
            <div className="live-state-row">
              <span className="muted small">Draft</span>
              <span>{run.state.draft ? `${run.state.draft.length} chars` : "not started"}</span>
            </div>
            <div className="live-state-row">
              <span className="muted small">Critique</span>
              <span>
                {run.state.critique
                  ? `${run.state.critique.score}/100 · ${run.state.critique.approved ? "approved" : "revising"}`
                  : "pending"}
              </span>
            </div>
            <div className="live-state-row">
              <span className="muted small">Revision</span>
              <span>{run.state.revision} used</span>
            </div>
          </div>
        </Card>
      </div>

      {run.state.plan && (
        <Card title="Plan" subtitle="Written by the Supervisor.">
          <div className="plan">
            <p className="plan-goal">{run.state.plan.goal}</p>
            <ol className="steps">
              {run.state.plan.steps.map((step, index) => (
                <li key={`${index}-${step}`}>
                  <span className="step-index">{index + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </Card>
      )}

      {run.state.draft && (
        <Card title="Draft so far" subtitle="The Executor's latest text.">
          <div className="live-draft">
            <Prose text={run.state.draft} />
          </div>
        </Card>
      )}

      {run.trace.length > 0 && (
        <Card title="Call trace" subtitle="Numbers update as calls complete.">
          <TraceTable trace={run.trace} />
        </Card>
      )}
    </div>
  );
}
