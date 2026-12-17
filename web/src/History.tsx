import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, errorText } from "./api";
import { fmtDuration, fmtRelative, fmtUsd, scoreTone, shortTask } from "./format";
import { RunDetailView } from "./RunDetailView";
import type { RunDetail, RunSummary } from "./types";
import { providerLabel } from "./types";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  Skeleton,
  StatusBadge,
} from "./ui";

export function HistoryPage({
  file,
  navigate,
}: {
  file: string | null;
  navigate: (path: string) => void;
}): ReactNode {
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [clearBusy, setClearBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    try {
      const result = await api.history(80);
      setRuns(result.runs);
      setListError(null);
    } catch (failure) {
      setListError(errorText(failure));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!file) {
      setDetail(null);
      setDetailError(null);
      return undefined;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    api
      .historyDetail(file)
      .then((result) => {
        if (!cancelled) setDetail(result.run);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setDetailError(errorText(failure));
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [file]);

  const clearHistory = async (): Promise<void> => {
    if (!window.confirm("Delete every stored run log for this account? Evolution memory is kept.")) {
      return;
    }
    setClearBusy(true);
    setNotice(null);
    try {
      await api.clearHistory();
      setNotice("Run history cleared.");
      await load();
    } catch (failure) {
      setListError(errorText(failure));
    } finally {
      setClearBusy(false);
    }
  };

  if (file) {
    return (
      <div className="page">
        <div className="page-head">
          <div>
            <h2>Run report</h2>
            <p className="mono small">{file}</p>
          </div>
          <div className="page-actions">
            <Button size="sm" variant="ghost" icon="arrow" onClick={() => navigate("history")}>
              Back to history
            </Button>
          </div>
        </div>

        {detailLoading && (
          <Card>
            <Skeleton lines={4} />
            <Skeleton lines={3} />
          </Card>
        )}

        {detailError && (
          <Alert tone="danger" title="Could not load this log">
            {detailError}
          </Alert>
        )}

        {detail && <RunDetailView run={detail} />}
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Run history</h2>
          <p>
            Every finished run is written to <code>logs/users/&lt;id&gt;/</code> as Markdown and JSON.
            The newest 100 are kept per account.
          </p>
        </div>
        <div className="page-actions">
          <Button size="sm" variant="ghost" icon="refresh" onClick={() => void load()}>
            Refresh
          </Button>
          <Button
            size="sm"
            variant="danger"
            icon="trash"
            loading={clearBusy}
            disabled={!runs || runs.length === 0}
            onClick={() => void clearHistory()}
          >
            Clear history
          </Button>
        </div>
      </div>

      {notice && <Alert tone="ok" title="Done">{notice}</Alert>}
      {listError && (
        <Alert tone="danger" title="Could not load history">
          {listError}
        </Alert>
      )}

      <Card
        title="All runs"
        subtitle={runs ? `${runs.length} stored run${runs.length === 1 ? "" : "s"}` : "Loading…"}
      >
        {runs === null ? (
          <Skeleton lines={5} />
        ) : runs.length === 0 ? (
          <EmptyState
            icon="history"
            title="No runs logged yet"
            description="Start a task and its full report — plan, critique, draft, trace and reflection — will appear here."
            action={
              <Button size="sm" variant="primary" icon="bolt" onClick={() => navigate("run")}>
                Start a task
              </Button>
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="table history-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Task</th>
                  <th className="num">Score</th>
                  <th>Status</th>
                  <th>Provider</th>
                  <th className="num">Calls</th>
                  <th className="num">Cost</th>
                  <th className="num">Time</th>
                  <th aria-label="Open" />
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr
                    key={run.file}
                    className="row-click"
                    onClick={() => navigate(`history/${encodeURIComponent(run.file)}`)}
                  >
                    <td className="muted small nowrap">{fmtRelative(run.startedAt)}</td>
                    <td>
                      <div className="run-task">{shortTask(run.task, 76)}</div>
                      <div className="muted small">
                        {run.reflect ? "reflection on" : "reflection off"}
                      </div>
                    </td>
                    <td className="num">
                      {run.score === null ? (
                        <span className="muted">—</span>
                      ) : (
                        <Badge tone={scoreTone(run.score)}>{Math.round(run.score)}</Badge>
                      )}
                    </td>
                    <td>
                      <StatusBadge status={run.status} />
                    </td>
                    <td className="small">{providerLabel(run.provider)}</td>
                    <td className="num mono">{run.stats.calls}</td>
                    <td className="num mono">{fmtUsd(run.stats.costUsd)}</td>
                    <td className="num mono">{fmtDuration(run.elapsedMs)}</td>
                    <td className="muted">
                      <Icon name="chevron" size={15} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
