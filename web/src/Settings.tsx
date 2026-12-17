import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, errorText, type TestResult } from "./api";
import { fmtDateTime } from "./format";
import type { MemoryData, Provider, Role, Settings, SettingsResponse } from "./types";
import { PROVIDER_INFO, ROLES, ROLE_INFO, providerLabel } from "./types";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Icon,
  ScoreRing,
  Skeleton,
  Toggle,
} from "./ui";

interface FormState {
  provider: Provider;
  models: Record<Role, string>;
  criticThreshold: number;
  maxRevisions: number;
  maxOutputTokens: number;
  reflect: boolean;
}

function toForm(settings: Settings): FormState {
  return {
    provider: settings.provider,
    models: { ...settings.models },
    criticThreshold: settings.criticThreshold,
    maxRevisions: settings.maxRevisions,
    maxOutputTokens: settings.maxOutputTokens,
    reflect: settings.reflect,
  };
}

export function SettingsPage(): ReactNode {
  const [response, setResponse] = useState<SettingsResponse | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  // Unsaved key drafts, one per provider, so a key typed for OpenRouter is not
  // lost by clicking the Gemini card before pressing Save.
  const [keyDrafts, setKeyDrafts] = useState<Partial<Record<Provider, string>>>({});
  const [clearedKeys, setClearedKeys] = useState<Partial<Record<Provider, boolean>>>({});
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const [memory, setMemory] = useState<MemoryData | null>(null);
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    try {
      const result = await api.settings();
      setResponse(result);
      setForm(toForm(result.settings));
      setError(null);
    } catch (failure) {
      setError(errorText(failure));
    }
  }, []);

  const loadMemory = useCallback(async (): Promise<void> => {
    try {
      setMemory(await api.memory());
    } catch {
      // Memory is optional for this page.
    }
  }, []);

  useEffect(() => {
    void load();
    void loadMemory();
  }, [load, loadMemory]);

  const chooseProvider = (provider: Provider): void => {
    if (!form || !response) return;
    const meta = response.providers.find((candidate) => candidate.id === provider);
    setForm({
      ...form,
      provider,
      models: meta ? { ...meta.defaults } : form.models,
    });
    setTestResult(null);
    setTestError(null);
    setNotice(null);
  };

  const setDraftKey = (provider: Provider, value: string): void => {
    setKeyDrafts((current) => ({ ...current, [provider]: value }));
    if (clearedKeys[provider]) {
      setClearedKeys((current) => ({ ...current, [provider]: false }));
    }
  };

  const markClearKey = (provider: Provider, clear: boolean): void => {
    setClearedKeys((current) => ({ ...current, [provider]: clear }));
    if (clear) {
      setKeyDrafts((current) => ({ ...current, [provider]: "" }));
    }
  };

  const updateModel = (role: Role, value: string): void => {
    if (!form) return;
    setForm({ ...form, models: { ...form.models, [role]: value } });
  };

  const resetModels = (): void => {
    if (!form || !response) return;
    const meta = response.providers.find((candidate) => candidate.id === form.provider);
    if (!meta) return;
    setForm({ ...form, models: { ...meta.defaults } });
    setNotice("Model fields reset to the provider defaults.");
  };

  const save = async (): Promise<void> => {
    if (!form || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const apiKeys: Partial<Record<Provider, string>> = {};
      for (const [provider, value] of Object.entries(keyDrafts)) {
        const trimmed = value?.trim();
        if (trimmed) apiKeys[provider as Provider] = trimmed;
      }
      const clearApiKeys = (Object.keys(clearedKeys) as Provider[]).filter(
        (provider) => clearedKeys[provider],
      );
      const result = await api.saveSettings({
        ...form,
        ...(Object.keys(apiKeys).length > 0 ? { apiKeys } : {}),
        ...(clearApiKeys.length > 0 ? { clearApiKeys } : {}),
      });
      setResponse((current) => (current ? { ...current, settings: result.settings } : current));
      setKeyDrafts({});
      setClearedKeys({});
      setTestResult(null);
      setNotice("Saved. New runs will use these settings.");
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  const testConnection = async (): Promise<void> => {
    if (!form || testing) return;
    setTesting(true);
    setTestResult(null);
    setTestError(null);
    try {
      const draft = keyDrafts[form.provider]?.trim();
      const result = await api.testKey({
        provider: form.provider,
        model: form.models.supervisor,
        ...(draft ? { apiKey: draft } : {}),
      });
      setTestResult(result);
    } catch (failure) {
      setTestError(errorText(failure));
    } finally {
      setTesting(false);
    }
  };

  const resetMemory = async (): Promise<void> => {
    if (!window.confirm("Delete all saved prompt hints? This cannot be undone.")) return;
    setMemoryBusy(true);
    try {
      await api.resetMemory();
      await loadMemory();
      setNotice("Evolution memory cleared. The next run starts without hints.");
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setMemoryBusy(false);
    }
  };

  const clearHistory = async (): Promise<void> => {
    if (!window.confirm("Delete every stored run log for this account? Evolution memory is kept.")) {
      return;
    }
    setHistoryBusy(true);
    try {
      await api.clearHistory();
      setNotice("Run history cleared.");
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setHistoryBusy(false);
    }
  };

  if (!form || !response) {
    return (
      <div className="page">
        {error ? (
          <Alert tone="danger" title="Could not load settings">
            {error}
          </Alert>
        ) : (
          <Card>
            <Skeleton lines={5} />
            <Skeleton lines={4} />
          </Card>
        )}
      </div>
    );
  }

  const meta = response.providers.find((candidate) => candidate.id === form.provider);
  const keyStatus = response.settings.keys[form.provider];
  const info = PROVIDER_INFO[form.provider];
  const lessons = [...(memory?.lessons ?? [])].reverse().slice(0, 3);
  const draftKey = keyDrafts[form.provider] ?? "";
  const clearKey = clearedKeys[form.provider] === true;
  const needsKey = meta?.needsKey ?? info?.keyEnv !== null;
  const unsavedKeyCount = Object.entries(keyDrafts).filter(([provider, value]) =>
    Boolean(value?.trim()) && !clearedKeys[provider as Provider],
  ).length;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Settings</h2>
          <p>Everything the graph needs — provider, model, key and cost guardrails — is controlled here.</p>
        </div>
        <div className="page-actions">
          <Button variant="primary" icon="check" loading={busy} onClick={() => void save()}>
            Save changes
          </Button>
        </div>
      </div>

      {error && (
        <Alert tone="danger" title="Something went wrong">
          {error}
        </Alert>
      )}
      {notice && (
        <Alert tone="ok" title="Saved">
          {notice}
        </Alert>
      )}

      <Card title="Provider" subtitle="All providers use the OpenAI-compatible client, so no extra SDKs are needed.">
        <div className="provider-grid">
          {response.providers.map((provider) => {
            const selected = provider.id === form.provider;
            const status = response.settings.keys[provider.id];
            const providerInfo = PROVIDER_INFO[provider.id];
            const providerNeedsKey = status.needsKey ?? providerInfo.keyEnv !== null;
            const hasDraft = Boolean(keyDrafts[provider.id]?.trim());
            return (
              <button
                type="button"
                key={provider.id}
                className={selected ? "provider-card is-active" : "provider-card"}
                onClick={() => chooseProvider(provider.id)}
                aria-pressed={selected}
              >
                <div className="provider-card-top">
                  <strong>{providerInfo.label}</strong>
                  {!providerNeedsKey ? (
                    <Badge tone="muted">no key needed</Badge>
                  ) : hasDraft ? (
                    <Badge tone="warn" dot>
                      unsaved key
                    </Badge>
                  ) : status.configured ? (
                    <Badge tone={status.source === "environment" ? "info" : "ok"} dot>
                      {status.source === "environment" ? "env" : "key"}
                    </Badge>
                  ) : (
                    <Badge tone="muted">no key</Badge>
                  )}
                </div>
                <span className="provider-tagline">{providerInfo.tagline}</span>
                <code className="provider-url">{provider.baseUrl}</code>
              </button>
            );
          })}
        </div>

        {meta && (
          <div className="provider-foot">
            <span className="muted small">
              Base URL <code>{meta.baseUrl}</code>
            </span>
            <span className="muted small">
              Env var <code>{meta.keyEnv ?? "not required"}</code>
            </span>
            <Badge tone={response.baseProvider === form.provider ? "info" : "muted"}>
              .env default: {providerLabel(response.baseProvider)}
            </Badge>
          </div>
        )}
      </Card>

      {!needsKey ? (
        <Card
          title="API key"
          subtitle="Local Ollama runs on this machine, so there is no key to configure."
          actions={<Badge tone="muted">not required</Badge>}
        >
          <Alert tone="info" title="No API key needed">
            Make sure Ollama is running locally (<code>ollama serve</code>, default{" "}
            <code>http://localhost:11434</code>), then test the connection. Using hosted Ollama
            models instead? Pick <strong>Ollama Cloud</strong> above and add your key there.
          </Alert>
          <div className="key-actions" style={{ marginTop: 12 }}>
            <Button variant="default" icon="key" loading={testing} onClick={() => void testConnection()}>
              Test connection
            </Button>
          </div>
          {testResult && (
            <Alert tone="ok" title={`${providerLabel(testResult.provider)} responded`}>
              <span className="mono">
                {testResult.model} · {testResult.latencyMs}ms · {testResult.tokensIn}/{testResult.tokensOut} tokens
              </span>
              {testResult.reply && <div className="muted small">reply: “{testResult.reply.trim()}”</div>}
            </Alert>
          )}
          {testError && (
            <Alert tone="danger" title="Connection failed">
              {testError}
            </Alert>
          )}
        </Card>
      ) : (
        <Card
          title="API key"
          subtitle="Stored keys are encrypted at rest with AES-256-GCM. Environment keys are never copied to disk."
          actions={
            clearKey ? (
              <Badge tone="warn" dot>
                removal pending
              </Badge>
            ) : draftKey.trim() ? (
              <Badge tone="warn" dot>
                unsaved key
              </Badge>
            ) : keyStatus?.configured ? (
              <Badge tone={keyStatus.source === "environment" ? "info" : "ok"} dot>
                {keyStatus.source === "environment" ? "from environment" : "stored locally"}
              </Badge>
            ) : (
              <Badge tone="warn" dot>
                not configured
              </Badge>
            )
          }
        >
          <div className="key-row">
            <Field
              label={`${providerLabel(form.provider)} API key`}
              htmlFor="settings-key"
              hint={
                keyStatus?.source === "environment"
                  ? "A key is already available from .env. A key entered here overrides it for this account."
                  : keyStatus?.source === "local"
                    ? "A key is stored for this account. Paste a new one to replace it."
                    : "Paste a key, then press Save changes. Keys are only used by the local server to call the provider."
              }
            >
              <input
                id="settings-key"
                className="input mono"
                type="password"
                value={draftKey}
                onChange={(event) => setDraftKey(form.provider, event.target.value)}
                placeholder={
                  clearKey
                    ? "stored key will be removed"
                    : keyStatus?.source === "local"
                      ? "paste a new key to replace the stored one"
                      : "paste your API key"
                }
                autoComplete="off"
                spellCheck={false}
              />
            </Field>

            <div className="key-actions">
              <Button variant="default" icon="key" loading={testing} onClick={() => void testConnection()}>
                Test connection
              </Button>
              {keyStatus?.source === "local" && !clearKey && (
                <Button variant="ghost" icon="trash" onClick={() => markClearKey(form.provider, true)}>
                  Remove stored key
                </Button>
              )}
              {clearKey && (
                <Button variant="ghost" icon="x" onClick={() => markClearKey(form.provider, false)}>
                  Undo remove
                </Button>
              )}
              {info?.keyUrl && (
                <a className="link small" href={info.keyUrl} target="_blank" rel="noreferrer">
                  Get a {providerLabel(form.provider)} key ↗
                </a>
              )}
            </div>
          </div>

          {unsavedKeyCount > 1 && (
            <p className="muted small key-multi-note">
              {unsavedKeyCount} providers have unsaved keys — saving stores them all together.
            </p>
          )}

          {clearKey && (
            <Alert tone="warn" title="Stored key will be removed">
              Save changes to delete this account's stored key for {providerLabel(form.provider)}. An
              environment key, if present, stays active.
            </Alert>
          )}

          {testResult && (
            <Alert tone="ok" title={`${providerLabel(testResult.provider)} responded`}>
              <span className="mono">
                {testResult.model} · {testResult.latencyMs}ms · {testResult.tokensIn}/{testResult.tokensOut} tokens
              </span>
              {testResult.reply && <div className="muted small">reply: “{testResult.reply.trim()}”</div>}
            </Alert>
          )}
          {testError && (
            <Alert tone="danger" title="Connection failed">
              {testError}
            </Alert>
          )}
        </Card>
      )}

      <Card
        title="Models"
        subtitle="One model per role. The defaults are the cheapest sensible choice for the provider."
        actions={
          <Button size="sm" variant="ghost" icon="refresh" onClick={resetModels}>
            Reset to defaults
          </Button>
        }
      >
        <div className="models-grid">
          {ROLES.map((role) => (
            <Field
              key={role}
              label={ROLE_INFO[role].label}
              htmlFor={`model-${role}`}
              hint={ROLE_INFO[role].description}
            >
              <input
                id={`model-${role}`}
                className="input mono"
                value={form.models[role]}
                placeholder={meta?.defaults[role] ?? ""}
                onChange={(event) => updateModel(role, event.target.value)}
                spellCheck={false}
              />
            </Field>
          ))}
        </div>
      </Card>

      <Card title="Cost guardrails" subtitle="Tighter settings mean fewer calls and cheaper runs.">
        <div className="guardrail-grid">
          <div className="guardrail">
            <div className="guardrail-head">
              <span className="field-label">Critic threshold</span>
              <span className="mono guardrail-value">{form.criticThreshold}/100</span>
            </div>
            <input
              className="range"
              type="range"
              min={50}
              max={100}
              step={1}
              value={form.criticThreshold}
              onChange={(event) =>
                setForm({ ...form, criticThreshold: Number.parseInt(event.target.value, 10) })
              }
            />
            <p className="field-hint">
              A draft at or above this score stops the loop immediately. Lower = faster, higher =
              stricter.
            </p>
          </div>

          <div className="guardrail">
            <span className="field-label">Revision budget</span>
            <div className="segmented">
              {[0, 1, 2].map((value) => (
                <button
                  type="button"
                  key={value}
                  className={form.maxRevisions === value ? "segment is-active" : "segment"}
                  onClick={() => setForm({ ...form, maxRevisions: value })}
                >
                  {value}
                </button>
              ))}
            </div>
            <p className="field-hint">
              Extra Executor + Critic rounds after the first draft. The hard cap is 9 calls in total.
            </p>
          </div>

          <div className="guardrail">
            <Field
              label="Max output tokens"
              htmlFor="max-tokens"
              hint="Per call. Shorter drafts are cheaper and usually score the same."
            >
              <input
                id="max-tokens"
                className="input mono"
                type="number"
                min={128}
                max={4096}
                step={64}
                value={form.maxOutputTokens}
                onChange={(event) => {
                  const value = Number.parseInt(event.target.value, 10);
                  if (!Number.isNaN(value)) {
                    setForm({ ...form, maxOutputTokens: Math.min(4096, Math.max(128, value)) });
                  }
                }}
              />
            </Field>
          </div>

          <div className="guardrail">
            <span className="field-label">Post-run reflection</span>
            <Toggle
              checked={form.reflect}
              onChange={(value) => setForm({ ...form, reflect: value })}
              label="One extra call after the graph"
              description="Saves prompt hints into evolution memory. Turn off to save a call."
            />
          </div>
        </div>
      </Card>

      <Card
        title="Evolution memory"
        subtitle="Prompt hints produced by the reflection step. The newest 3 are injected into the next Supervisor and Executor prompts."
        actions={
          <Badge tone={memory && memory.lessons.length > 0 ? "ok" : "muted"}>
            {memory ? `${memory.lessons.length} lesson${memory.lessons.length === 1 ? "" : "s"}` : "…"}
          </Badge>
        }
      >
        {memory && memory.hints.length > 0 ? (
          <div className="memory-list">
            {memory.hints.map((hint) => (
              <div className="hint-chip" key={hint}>
                <Icon name="spark" size={15} />
                <span>{hint}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted small">
            No hints yet. Real (non-mock) runs with reflection enabled add up to three short hints.
          </p>
        )}

        {lessons.length > 0 && (
          <div className="lesson-list">
            {lessons.map((lesson) => (
              <div className="lesson" key={`${lesson.at}-${lesson.task}`}>
                <ScoreRing score={lesson.score} size={54} />
                <div className="lesson-copy">
                  <div className="lesson-top">
                    <strong>{lesson.task}</strong>
                    <span className="muted small">{fmtDateTime(lesson.at)}</span>
                  </div>
                  <p>{lesson.strategy || "No strategy note."}</p>
                  <div className="criteria">
                    {lesson.hints.map((hint) => (
                      <span className="criteria-chip" key={hint}>
                        {hint}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="memory-foot">
          <code className="log-code">{memory?.file ?? ".memory/users/<id>.json"}</code>
          <Button
            size="sm"
            variant="ghost"
            icon="trash"
            loading={memoryBusy}
            disabled={!memory || memory.lessons.length === 0}
            onClick={() => void resetMemory()}
          >
            Reset memory
          </Button>
        </div>
      </Card>

      <Card title="Danger zone" tone="danger" subtitle="Destructive actions for this account only.">
        <div className="danger-row">
          <div>
            <strong>Clear run history</strong>
            <p className="muted small">
              Deletes every stored run log in <code>logs/users/&lt;id&gt;/</code>. Evolution memory and
              settings are kept.
            </p>
          </div>
          <Button variant="danger" icon="trash" loading={historyBusy} onClick={() => void clearHistory()}>
            Clear logs
          </Button>
        </div>
      </Card>

      <div className="settings-save">
        <span className="muted small">
          Provider <strong>{providerLabel(form.provider)}</strong> · models saved per account
        </span>
        <Button variant="primary" icon="check" loading={busy} onClick={() => void save()}>
          Save changes
        </Button>
      </div>
    </div>
  );
}
