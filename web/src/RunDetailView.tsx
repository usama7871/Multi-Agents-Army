import type { ReactNode } from "react";
import { fmtDateTime, fmtDuration, fmtTokens, fmtUsd, scoreTone } from "./format";
import type { RunDetail } from "./types";
import { providerLabel } from "./types";
import {
  Alert,
  Badge,
  Card,
  CopyButton,
  Icon,
  Prose,
  ScoreRing,
  Stat,
  StatusBadge,
  TraceTable,
} from "./ui";

function errorHint(message: string): string | null {
  if (/missing api key/i.test(message)) {
    return "Add a key in Settings, or switch on Offline mock to run without one.";
  }
  if (/429|quota|credit|rate.?limit|insufficient/i.test(message)) {
    return "Free-tier limit hit. Retry later, lower max revisions, turn off reflection, or switch provider.";
  }
  if (/invalid structured output/i.test(message)) {
    return "The model returned malformed JSON twice. A smaller/faster model often helps.";
  }
  if (/abort|cancel/i.test(message)) {
    return null;
  }
  return null;
}

export function RunDetailView({
  run,
  showLogLinks = true,
}: {
  run: RunDetail;
  showLogLinks?: boolean;
}): ReactNode {
  const { state, stats } = run;
  const critique = state.critique;
  const score = critique?.score ?? null;
  const hint = run.error ? errorHint(run.error) : null;
  const models = [...new Set(Object.values(run.models))];

  return (
    <div className="run-detail">
      {run.error && (
        <Alert
          tone={run.status === "canceled" ? "warn" : "danger"}
          title={run.status === "canceled" ? "Run canceled" : "Run failed"}
        >
          <p>{run.error}</p>
          {hint && <p className="muted small">{hint}</p>}
        </Alert>
      )}

      {run.mock && (
        <Alert tone="info" title="Offline mock run">
          Deterministic models, no network calls, $0. Mock reflections are shown but never written to
          memory.
        </Alert>
      )}

      {critique && !critique.approved && (
        <Alert tone="warn" title={`Critic did not approve · ${Math.round(critique.score)}/100`}>
          The revision budget was spent. Review the issues below or raise the revision budget in
          Settings.
        </Alert>
      )}

      <div className="result-top">
        <div className="result-score">
          <ScoreRing
            score={score}
            size={116}
            caption={critique ? (critique.approved ? "approved" : "needs work") : undefined}
          />
          <div className="result-score-meta">
            <StatusBadge status={run.status} />
            <h3>{run.task}</h3>
            <p className="muted small">
              {providerLabel(run.provider)}
              {run.mock ? "" : ` · ${models.join(", ")}`} · {fmtDateTime(run.startedAt)}
            </p>
            <p className="muted small">
              {run.reflect ? "Reflection on" : "Reflection off"} · revision{state.revision === 1 ? "" : "s"}{" "}
              used: {state.revision}
            </p>
          </div>
        </div>
        <div className="result-kpis">
          <Stat label="Model calls" value={stats.calls} icon="cpu" />
          <Stat
            label="Tokens in / out"
            value={`${fmtTokens(stats.tokensIn)} / ${fmtTokens(stats.tokensOut)}`}
            icon="history"
          />
          <Stat label="Est. cost" value={fmtUsd(stats.costUsd)} icon="coins" />
          <Stat label="Wall time" value={fmtDuration(run.elapsedMs)} icon="clock" />
        </div>
      </div>

      <div className="grid-2">
        <Card title="Plan" subtitle="Written by the Supervisor before any drafting.">
          {state.plan ? (
            <div className="plan">
              <p className="plan-goal">{state.plan.goal}</p>
              <ol className="steps">
                {state.plan.steps.map((step, index) => (
                  <li key={`${index}-${step}`}>
                    <span className="step-index">{index + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
              <div className="criteria">
                {state.plan.successCriteria.map((criterion) => (
                  <span className="criteria-chip" key={criterion}>
                    <Icon name="check" size={12} />
                    {criterion}
                  </span>
                ))}
              </div>
              <div className="plan-foot">
                <Badge tone={state.plan.needsResearch ? "info" : "muted"}>
                  research {state.plan.needsResearch ? "requested" : "skipped"}
                </Badge>
                <span className="muted small">
                  revision budget {Math.min(state.plan.maxRevisions, 2)}
                </span>
              </div>
            </div>
          ) : (
            <p className="muted small">The Supervisor has not produced a plan yet.</p>
          )}
        </Card>

        <Card title="Critique" subtitle="Score, concrete issues and the one-line fix.">
          {critique ? (
            <div className="critique">
              <div className="critique-head">
                <ScoreRing score={critique.score} size={74} />
                <div>
                  <Badge tone={critique.approved ? "ok" : scoreTone(critique.score)} dot>
                    {critique.approved ? "approved · early stop" : "not approved"}
                  </Badge>
                  <p className="muted small">
                    Threshold 80 · {critique.issues.length} open issue
                    {critique.issues.length === 1 ? "" : "s"}
                  </p>
                </div>
              </div>
              {critique.issues.length > 0 && (
                <ul className="issue-list">
                  {critique.issues.map((issue) => (
                    <li key={issue}>
                      <Icon name="alert" size={14} />
                      <span>{issue}</span>
                    </li>
                  ))}
                </ul>
              )}
              {critique.fix && (
                <div className="fix-box">
                  <span className="fix-label">Suggested fix</span>
                  <p>{critique.fix}</p>
                </div>
              )}
            </div>
          ) : (
            <p className="muted small">The Critic has not reviewed a draft yet.</p>
          )}
        </Card>
      </div>

      <Card
        title="Final deliverable"
        subtitle="The last draft produced by the Executor."
        actions={<CopyButton text={state.draft} label="Copy draft" />}
        className="deliverable-card"
      >
        <Prose text={state.draft} />
      </Card>

      {state.research && (
        <Card title="Research notes" subtitle="Gathered only when the Supervisor asked for it.">
          <Prose text={state.research} />
        </Card>
      )}

      <Card
        title="Call trace"
        subtitle="Chronological model calls, including revision loops and the post-run reflection."
      >
        <TraceTable trace={run.trace} />
      </Card>

      {run.reflection ? (
        <Card
          title="Reflection"
          subtitle="Outside the 4-agent graph. Hints are injected into the next run."
        >
          <div className="reflection-strategy">
            <Icon name="spark" size={16} />
            <div>
              <span className="reflection-label">Strategy change</span>
              <p>{run.reflection.strategyChange || "—"}</p>
            </div>
          </div>
          <div className="reflection-grid">
            <div>
              <h4 className="reflection-heading ok">What worked</h4>
              <ul className="plain-list">
                {run.reflection.whatWorked.map((item) => (
                  <li key={item}>{item}</li>
                ))}
                {run.reflection.whatWorked.length === 0 && <li className="muted">—</li>}
              </ul>
            </div>
            <div>
              <h4 className="reflection-heading danger">What failed</h4>
              <ul className="plain-list">
                {run.reflection.whatFailed.map((item) => (
                  <li key={item}>{item}</li>
                ))}
                {run.reflection.whatFailed.length === 0 && <li className="muted">—</li>}
              </ul>
            </div>
            <div>
              <h4 className="reflection-heading info">Prompt hints</h4>
              <ul className="plain-list">
                {run.reflection.promptHints.map((item) => (
                  <li key={item}>{item}</li>
                ))}
                {run.reflection.promptHints.length === 0 && <li className="muted">—</li>}
              </ul>
            </div>
          </div>
        </Card>
      ) : (
        <Card title="Reflection" subtitle="Post-run evolution step.">
          <p className="muted small">
            {run.reflect
              ? "No reflection was produced (the reflector call failed; the run above is still valid)."
              : "Reflection was turned off for this run."}
          </p>
        </Card>
      )}

      {showLogLinks && run.log && (
        <div className="log-links">
          <span className="muted small">On-disk log:</span>
          <a className="btn btn-ghost btn-sm" href={`/api/runs/history/${encodeURIComponent(run.log.md)}`} target="_blank" rel="noreferrer">
            <Icon name="arrow" size={15} /> Markdown
          </a>
          <a className="btn btn-ghost btn-sm" href={`/api/runs/history/${encodeURIComponent(run.log.json)}`} target="_blank" rel="noreferrer">
            <Icon name="arrow" size={15} /> JSON
          </a>
          <code className="log-code">{run.log.json}</code>
        </div>
      )}
    </div>
  );
}
