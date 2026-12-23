import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchMyStrategyOptions } from '../api';
import { Skeleton } from '../components/Skeleton';
import { StrategyEditor } from './StrategyEditor';
import { TrialResultView } from './TrialResultView';
import { TrialStatus } from './TrialStatus';
import { useCountdown } from './useCountdown';
import { canonicalField, normalizeStrategy, strategySignature, validateDraft } from './format';
import { MAX_NAME_LENGTH, MAX_STRATEGIES, STORAGE_KEY, validateName } from './storage';
import { useMyStrategies } from './useMyStrategies';
import { useTrial } from './useTrial';
import type { MyStrategyOptions, SavedStrategy, StrategyInput } from './types';

function defaultName(items: SavedStrategy[]): string {
  for (let n = items.length + 1; ; n += 1) {
    const name = `我的策略 ${n}`;
    if (!items.some((i) => i.name === name)) return name;
  }
}

/** 從總覽帶進來的東西：範本的設定（存成新策略），或要編輯的已儲存策略 */
export type IncomingEdit =
  | { kind: 'draft'; name: string; principal: number; strategy: StrategyInput; sourceTemplateId: string | null }
  | { kind: 'open'; id: string };

interface PanelProps {
  incoming?: IncomingEdit | null;
  onIncomingConsumed?: () => void;
}

export function MyStrategyPanel({ incoming = null, onIncomingConsumed }: PanelProps) {
  const { store, problem, backedUp, save, copy, remove } = useMyStrategies();
  const [options, setOptions] = useState<MyStrategyOptions | null>(null);
  const [optionsFailed, setOptionsFailed] = useState(false);

  // 目前編輯的草稿；selectedId 為 null 表示還沒存過的新策略
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [principal, setPrincipal] = useState<number | null>(null);
  const [strategy, setStrategy] = useState<StrategyInput | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [sourceTemplateId, setSourceTemplateId] = useState<string | null>(null);

  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [submittedSig, setSubmittedSig] = useState<string | null>(null);
  const [serverError, setServerError] = useState<{ field: string | null; message: string } | null>(null);
  const lastInput = useRef<{ principal: number; strategy: StrategyInput } | null>(null);

  const { phase, run, cancel, cooldownUntil } = useTrial();
  const cooldownLeft = useCountdown(cooldownUntil);

  const loadOptions = useCallback(async () => {
    setOptionsFailed(false);
    try {
      setOptions(await fetchMyStrategyOptions());
    } catch {
      setOptionsFailed(true);
    }
  }, []);

  useEffect(() => {
    void loadOptions();
  }, [loadOptions]);

  const startNew = useCallback(
    (opts: MyStrategyOptions, items: SavedStrategy[]) => {
      setSelectedId(null);
      setSourceTemplateId(null);
      setName(defaultName(items));
      setPrincipal(opts.defaults.principal);
      setStrategy(structuredClone(opts.defaults.strategy));
      setEditorKey((k) => k + 1);
      setServerError(null);
      setSubmittedSig(null);
      cancel();
    },
    [cancel],
  );

  // 條件清單載入後，第一次進來先放一份預設草稿
  useEffect(() => {
    if (options && strategy === null) startNew(options, store.items);
  }, [options, strategy, startNew, store.items]);

  const select = (item: SavedStrategy) => {
    setSelectedId(item.id);
    setSourceTemplateId(item.sourceTemplateId);
    setName(item.name);
    setPrincipal(item.principal);
    setStrategy(structuredClone(item.strategy));
    setEditorKey((k) => k + 1);
    setServerError(null);
    setSubmittedSig(null);
    setMessage(null);
    setConfirmDeleteId(null);
    cancel();
  };

  // 從總覽帶進來：範本當成新策略的草稿，已儲存的策略直接打開
  useEffect(() => {
    if (!incoming || !options || strategy === null) return;
    if (incoming.kind === 'open') {
      const item = store.items.find((i) => i.id === incoming.id);
      if (item) select(item);
    } else {
      setSelectedId(null);
      setSourceTemplateId(incoming.sourceTemplateId);
      setName(incoming.name);
      setPrincipal(incoming.principal);
      setStrategy(structuredClone(incoming.strategy));
      setEditorKey((k) => k + 1);
      setServerError(null);
      setSubmittedSig(null);
      setMessage(null);
      cancel();
    }
    onIncomingConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming, options, strategy === null]);

  const errors = useMemo(() => (options && strategy ? validateDraft({ principal, strategy }, options) : {}), [options, principal, strategy]);
  const hasErrors = Object.keys(errors).length > 0;
  const nameError = validateName(name, store.items, selectedId);
  const currentSig = principal !== null && strategy ? strategySignature(principal, strategy) : null;
  const running = phase.kind === 'running';

  const onTrial = () => {
    if (!strategy || principal === null || hasErrors) return;
    const input = { principal, strategy: normalizeStrategy(strategy) };
    lastInput.current = input;
    setSubmittedSig(strategySignature(input.principal, input.strategy));
    setServerError(null);
    setMessage(null);
    void run(input.principal, input.strategy);
  };

  const onRetry = () => {
    if (lastInput.current) void run(lastInput.current.principal, lastInput.current.strategy);
  };

  // 後端 400：訊息顯示在對應欄位旁
  useEffect(() => {
    if (phase.kind === 'invalid' && strategy) {
      setServerError({ field: canonicalField(phase.field, strategy), message: phase.message });
    }
  }, [phase, strategy]);

  const onSave = () => {
    if (!strategy || principal === null) return;
    if (hasErrors) return setMessage({ kind: 'error', text: '設定有地方需要修正，請先調整後再儲存。' });
    const out = save({ id: selectedId, name, principal, strategy: normalizeStrategy(strategy), sourceTemplateId });
    if (!out.ok) return setMessage({ kind: 'error', text: out.error });
    setSelectedId(out.id);
    setMessage({ kind: 'ok', text: `已儲存「${name.trim()}」。` });
  };

  const onSaveAsNew = () => {
    if (!strategy || principal === null) return;
    if (hasErrors) return setMessage({ kind: 'error', text: '設定有地方需要修正，請先調整後再儲存。' });
    const out = save({ id: null, name, principal, strategy: normalizeStrategy(strategy), sourceTemplateId });
    if (!out.ok) return setMessage({ kind: 'error', text: out.error });
    setSelectedId(out.id);
    setMessage({ kind: 'ok', text: `已另存為新策略「${name.trim()}」。` });
  };

  const onCopy = (id: string) => {
    const out = copy(id);
    if (!out.ok) return setMessage({ kind: 'error', text: out.error });
    const item = loadFresh(out.id);
    if (item) select(item);
    setMessage({ kind: 'ok', text: '已複製。' });
  };

  /** 複製後 store 的 state 要等下一輪才更新，所以從瀏覽器讀最新的一份 */
  const loadFresh = (id: string): SavedStrategy | undefined => {
    try {
      const doc = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as { items?: SavedStrategy[] };
      return doc.items?.find((i) => i.id === id);
    } catch {
      return undefined;
    }
  };

  const onDelete = (id: string) => {
    const out = remove(id);
    setConfirmDeleteId(null);
    if (!out.ok) return setMessage({ kind: 'error', text: out.error });
    if (selectedId === id && options) startNew(options, store.items.filter((i) => i.id !== id));
    setMessage({ kind: 'ok', text: '已刪除。' });
  };

  const stale = phase.kind === 'done' && submittedSig !== null && currentSig !== submittedSig;
  const full = store.items.length >= MAX_STRATEGIES;

  return (
    <div className="ms-panel">
      <aside className="ms-list panel" aria-label="已儲存的策略">
        <h2>我的策略</h2>
        <button type="button" className="ms-secondary ms-new" onClick={() => options && startNew(options, store.items)} disabled={!options}>
          ＋新策略
        </button>
        {store.items.length === 0 ? (
          <p className="empty">還沒有儲存的策略。在右邊調整後按「儲存」。</p>
        ) : (
          <ul className="ms-saved">
            {store.items.map((item) => (
              <li key={item.id} className={item.id === selectedId ? 'ms-saved-item active' : 'ms-saved-item'}>
                <button type="button" className="ms-saved-open" aria-current={item.id === selectedId} onClick={() => select(item)}>
                  <strong>{item.name}</strong>
                  <span>{item.principal.toLocaleString('zh-TW')} 元</span>
                </button>
                <span className="ms-saved-actions">
                  <button type="button" className="ms-link-btn" onClick={() => onCopy(item.id)} disabled={full} aria-label={`複製 ${item.name}`}>
                    複製
                  </button>
                  {confirmDeleteId === item.id ? (
                    <>
                      <button type="button" className="ms-link-btn ms-danger" onClick={() => onDelete(item.id)} aria-label={`確認刪除 ${item.name}`}>
                        確定刪除
                      </button>
                      <button type="button" className="ms-link-btn" onClick={() => setConfirmDeleteId(null)}>
                        取消
                      </button>
                    </>
                  ) : (
                    <button type="button" className="ms-link-btn" onClick={() => setConfirmDeleteId(item.id)} aria-label={`刪除 ${item.name}`}>
                      刪除
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="ms-hint">
          最多 {MAX_STRATEGIES} 個（已存 {store.items.length} 個）。
        </p>
      </aside>

      <main className="ms-main">
        {problem && (
          <div className="ms-banner ms-banner-warn" role="alert">
            {problem === 'NEWER'
              ? '瀏覽器裡的策略資料是比這個版本更新的格式，無法讀取。'
              : '瀏覽器裡的策略資料已損壞，無法讀取。'}
            {backedUp ? '原內容已另存備份（stockwash.myStrategies.backup），沒有被覆蓋。' : '備份也失敗了，所以暫時不能儲存新的策略。'}
          </div>
        )}

        {!options ? (
          <div className="panel">
            {optionsFailed ? (
              <p className="ms-field-error" role="alert">
                讀取策略選項失敗。
                <button type="button" className="ms-secondary" onClick={() => void loadOptions()}>
                  重新讀取
                </button>
              </p>
            ) : (
              <>
                <p className="empty">載入策略選項中…</p>
                <Skeleton height={120} />
              </>
            )}
          </div>
        ) : (
          strategy && (
            <>
              <div className="panel ms-edit-panel">
                <h2>{selectedId ? '編輯策略' : '新策略'}</h2>
                <div className="ms-row ms-name-row">
                  <label className="ms-label" htmlFor="ms-name">
                    策略名稱
                  </label>
                  <input id="ms-name" type="text" maxLength={MAX_NAME_LENGTH + 20} value={name} aria-invalid={!!nameError} onChange={(e) => setName(e.target.value)} />
                  {nameError && <p className="ms-field-error">{nameError}</p>}
                </div>
                <StrategyEditor
                  key={editorKey}
                  options={options}
                  principal={principal}
                  strategy={strategy}
                  errors={errors}
                  serverError={serverError}
                  onPrincipal={(v) => setPrincipal(Number.isNaN(v) ? null : v)}
                  onStrategy={(s) => {
                    setStrategy(s);
                    setServerError(null);
                  }}
                />

                <div className="ms-actions">
                  <button type="button" className="ms-primary" onClick={onTrial} disabled={hasErrors || running || cooldownLeft > 0 || principal === null}>
                    {running ? '試算中…' : cooldownLeft > 0 ? `試算（${cooldownLeft} 秒後可再試）` : '試算'}
                  </button>
                  <button type="button" className="ms-secondary" onClick={onSave} disabled={!!nameError || (!selectedId && full)}>
                    {selectedId ? '儲存變更' : '儲存'}
                  </button>
                  {selectedId && (
                    <button type="button" className="ms-secondary" onClick={onSaveAsNew} disabled={!!nameError || full}>
                      另存新策略
                    </button>
                  )}
                </div>
                {hasErrors && <p className="ms-hint ms-warn">設定有地方需要修正（見紅字提示），修正後才能試算。</p>}
                <p className="ms-hint">存在這個瀏覽器。換裝置或清除瀏覽資料後就會不見。</p>
                {message && (
                  <p className={message.kind === 'ok' ? 'ms-saved-msg' : 'ms-field-error'} role={message.kind === 'ok' ? 'status' : 'alert'}>
                    {message.text}
                  </p>
                )}
              </div>

              <TrialStatus phase={phase} cooldownUntil={cooldownUntil} onRetry={onRetry} />
              {phase.kind === 'done' && (
                <div className="panel">
                  <TrialResultView trial={phase.trial} stale={stale} />
                </div>
              )}
            </>
          )
        )}
      </main>
    </div>
  );
}
