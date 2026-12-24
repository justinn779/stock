import { useCallback, useEffect, useState } from 'react';
import {
  createSmartOrderRule,
  deleteSmartOrderRule,
  fetchIndicatorCatalog,
  fetchSmartOrderRules,
  fetchSmartOrderTriggers,
  fetchTelegramStatus,
  updateSmartOrderRule,
  type SaveSmartOrderRuleInput,
} from '../api';
import type { IndicatorCatalogEntry, SmartOrderCondition, SmartOrderRule, SmartOrderTriggerLog, TelegramStatus, TrackedSymbol } from '../types';
import { lastCheckView } from '../lastCheckFormat';
import { describeRule, RULE_TEMPLATES, triggerView, type RuleTemplate } from '../ruleText';
import { RuleSymbolPicker, type PickedSymbol } from './RuleSymbolPicker';
import twSymbolsData from '../data/twSymbols.json';
import usSymbolsData from '../data/usSymbols.json';
import type { SymbolRef } from '../types';
import { BellIcon, ChevronIcon, PlusIcon, TrashIcon } from './Icons';

const TW_REFERENCE: SymbolRef[] = twSymbolsData;
const US_REFERENCE: SymbolRef[] = usSymbolsData;

const SIGNAL_LIGHT_VALUES = ['紅', '黃紅', '綠', '黃藍', '藍'];

interface Props {
  trackedSymbols: TrackedSymbol[];
  showToast: (message: string) => void;
  /** 每次加 1 就打開新增表單（首頁的「建立一條」用） */
  openNew?: number;
}

type EditState = 'none' | 'new' | number;

/** 006 的設計：新規則要等收盤判斷後上膛，所以最快下一個交易日盤中才開始檢查。 */
export const NEW_RULE_NOTE = '新規則從下一個交易日盤中開始檢查。';

export function SmartOrderPanel({ trackedSymbols, showToast, openNew = 0 }: Props) {
  const [catalog, setCatalog] = useState<IndicatorCatalogEntry[]>([]);
  const [rules, setRules] = useState<SmartOrderRule[]>([]);
  const [triggers, setTriggers] = useState<SmartOrderTriggerLog[]>([]);
  const [telegramStatus, setTelegramStatus] = useState<TelegramStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<EditState>('none');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (openNew > 0) setEditing('new');
  }, [openNew]);

  const refresh = useCallback(async () => {
    const [catalogRes, rulesRes, triggersRes, telegramRes] = await Promise.allSettled([
      fetchIndicatorCatalog(),
      fetchSmartOrderRules(),
      fetchSmartOrderTriggers(),
      fetchTelegramStatus(),
    ]);
    if (catalogRes.status === 'fulfilled') setCatalog(catalogRes.value);
    if (rulesRes.status === 'fulfilled') setRules(rulesRes.value);
    if (triggersRes.status === 'fulfilled') setTriggers(triggersRes.value);
    if (telegramRes.status === 'fulfilled') setTelegramStatus(telegramRes.value);
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
    const timer = setInterval(refresh, 30_000);
    return () => clearInterval(timer);
  }, [refresh]);

  async function handleToggleActive(rule: SmartOrderRule) {
    try {
      setBusy(true);
      await updateSmartOrderRule(rule.id, ruleToInput(rule, { active: !rule.active }));
      await refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(rule: SmartOrderRule) {
    try {
      setBusy(true);
      await deleteSmartOrderRule(rule.id);
      await refresh();
      showToast(`已刪除規則「${rule.name}」`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(input: SaveSmartOrderRuleInput) {
    try {
      setBusy(true);
      if (editing === 'new') {
        await createSmartOrderRule(input);
        const untracked = input.scope === 'STOCK' && input.code && !trackedSymbols.some((s) => s.code.toUpperCase() === input.code?.toUpperCase());
        showToast(`已新增規則「${input.name}」。${NEW_RULE_NOTE}${untracked ? '這檔不在自選股，條件照常檢查。' : ''}`);
      } else if (typeof editing === 'number') {
        await updateSmartOrderRule(editing, input);
        showToast(`已更新規則「${input.name}」`);
      }
      setEditing('none');
      await refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const editingRule = typeof editing === 'number' ? rules.find((r) => r.id === editing) ?? null : null;

  if (loading && rules.length === 0) {
    return (
      <div className="panel smart-order-panel">
        <h2>
          <BellIcon size={16} /> 條件通知
        </h2>
        <p className="tab-intro">條件成立時用 Telegram 通知，不會自動下單。</p>
        <p className="empty">載入中…</p>
      </div>
    );
  }

  return (
    <div className="panel smart-order-panel">
      <h2>
        <BellIcon size={16} /> 條件通知
      </h2>

      <p className="tab-intro">條件成立時用 Telegram 通知，不會自動下單。</p>

      <TelegramStatusBlock status={telegramStatus} onRecheck={refresh} />

      {editing !== 'none' ? (
        <RuleForm
          catalog={catalog}
          trackedSymbols={trackedSymbols}
          initial={editingRule}
          busy={busy}
          onCancel={() => setEditing('none')}
          onSave={handleSave}
        />
      ) : (
        <button type="button" className="smart-order-add-button" onClick={() => setEditing('new')} disabled={busy}>
          <PlusIcon size={13} /> 新增規則
        </button>
      )}

      <ul className="smart-order-rule-list">
        {rules.map((rule) => (
          <li key={rule.id} className="smart-order-rule-item">
            <div className="smart-order-rule-main">
              <div className="smart-order-rule-title">
                <span className="market-badge market-badge-inline">{rule.scope === 'STOCK' ? rule.code : rule.market}</span>
                <span>{rule.name}</span>
              </div>
              <div className="smart-order-rule-conditions">{describeRule(rule, catalog)}</div>
              <div className="smart-order-rule-meta">
                {ruleStatusText(rule)} · 每日上限 {rule.maxNotificationsPerDay} 次 · 今日已發 {rule.notifiedCountToday} 次
              </div>
              <LastCheckLine rule={rule} />
            </div>
            <div className="smart-order-rule-actions">
              <label className="smart-order-toggle">
                <input type="checkbox" checked={rule.active} onChange={() => handleToggleActive(rule)} disabled={busy} />
                啟用
              </label>
              <button type="button" className="link-button" onClick={() => setEditing(rule.id)} disabled={busy}>
                編輯
              </button>
              <button type="button" className="icon-button" aria-label="刪除規則" onClick={() => handleDelete(rule)} disabled={busy}>
                <TrashIcon size={13} />
              </button>
            </div>
          </li>
        ))}
        {rules.length === 0 && <li className="empty">目前沒有任何條件通知規則，點上面「新增規則」開始設定</li>}
      </ul>

      <button
        type="button"
        className="link-button smart-order-history-toggle"
        onClick={() => setHistoryOpen((o) => !o)}
      >
        <ChevronIcon size={12} open={historyOpen} /> 通知紀錄（{triggers.length}）
      </button>
      {historyOpen && (
        <ul className="smart-order-trigger-list">
          {triggers.map((t) => {
            const v = triggerView(t, rules, catalog);
            return (
              <li key={t.id} className="smart-order-trigger-item">
                <span className="smart-order-trigger-time">{new Date(t.triggeredAt).toLocaleString('zh-TW')}</span>
                <span className="smart-order-trigger-rule">
                  {v.ruleName}
                  {v.stockLabel && <span className="smart-order-trigger-stock"> · {v.stockLabel}</span>}
                </span>
                <span className="smart-order-trigger-conditions">{v.conditions}</span>
                <span className="smart-order-trigger-stage">{t.stage === 'EOD' ? '盤後條件' : '盤中條件'}</span>
                {t.notifyStatus === 'SKIPPED' ? (
                  <span className="smart-order-trigger-status skipped">未判斷：{t.errorMessage}</span>
                ) : (
                  <span className={`smart-order-trigger-status ${t.notifyStatus === 'SENT' ? 'sent' : 'failed'}`}>
                    {t.notifyStatus === 'SENT' ? '已通知' : '通知失敗'}
                  </span>
                )}
              </li>
            );
          })}
          {triggers.length === 0 && <li className="empty">尚無通知紀錄</li>}
        </ul>
      )}
    </div>
  );
}

function LastCheckLine({ rule }: { rule: SmartOrderRule }) {
  const view = lastCheckView(rule.lastCheck);
  if (!view) return null;
  return <div className={`smart-order-rule-meta smart-order-last-check ${view.warning ? 'quote-warning' : ''}`}>{view.text}</div>;
}

function ruleStatusText(rule: SmartOrderRule): string {
  if (!rule.active) return '已停用';
  // v5 的 armedToday 依該市場的當地日期；舊版後端沒有這個欄位時才用瀏覽器的今天比較
  const armed = rule.armedToday ?? rule.armedDate === new Date().toISOString().slice(0, 10);
  return armed ? '盤後條件已成立' : '等待盤後條件成立';
}

function ruleToInput(rule: SmartOrderRule, overrides: Partial<SaveSmartOrderRuleInput> = {}): SaveSmartOrderRuleInput {
  return {
    name: rule.name,
    scope: rule.scope,
    market: (rule.market ?? 'TW') as 'TW' | 'US',
    code: rule.code,
    active: rule.active,
    eodConditions: rule.eodConditions,
    intradayConditions: rule.intradayConditions,
    conditionLogic: rule.conditionLogic,
    maxNotificationsPerDay: rule.maxNotificationsPerDay,
    ...overrides,
  };
}

function TelegramStatusBlock({ status, onRecheck }: { status: TelegramStatus | null; onRecheck: () => void }) {
  if (!status) {
    return null;
  }
  if (!status.botConfigured) {
    return (
      <div className="smart-order-telegram-block warn">
        <p>尚未設定 Telegram 推播：請到 Render 後端環境變數設定 <code>TELEGRAM_BOT_TOKEN</code>（透過 Telegram 的 @BotFather 建立 Bot 取得）。</p>
      </div>
    );
  }
  if (!status.bound) {
    return (
      <div className="smart-order-telegram-block warn">
        <p>Bot 已設定，但尚未綁定接收者：請用 Telegram 找到你建立的 Bot，傳送一次 <code>/start</code>，最多一分鐘內會自動綁定。</p>
        <button type="button" className="link-button" onClick={onRecheck}>
          重新檢查
        </button>
      </div>
    );
  }
  return (
    <div className="smart-order-telegram-block ok">
      <p>已綁定 Telegram（{status.boundCount} 個接收者），條件成立時會推播通知。</p>
    </div>
  );
}

function RuleForm({
  catalog,
  trackedSymbols,
  initial,
  busy,
  onCancel,
  onSave,
}: {
  catalog: IndicatorCatalogEntry[];
  trackedSymbols: TrackedSymbol[];
  initial: SmartOrderRule | null;
  busy: boolean;
  onCancel: () => void;
  onSave: (input: SaveSmartOrderRuleInput) => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [scope, setScope] = useState<'STOCK' | 'MARKET'>(initial?.scope ?? 'STOCK');
  const [market, setMarket] = useState<'TW' | 'US'>((initial?.market as 'TW' | 'US') ?? 'TW');
  const [picked, setPicked] = useState<PickedSymbol | null>(() => {
    if (!initial?.code) return null;
    const known = trackedSymbols.find((t) => t.code === initial.code);
    return { market: (initial.market as 'TW' | 'US') ?? 'TW', code: initial.code, name: known?.nameZh ?? '' };
  });
  const [template, setTemplate] = useState<RuleTemplate | null>(null);
  const [autoName, setAutoName] = useState('');
  const code = picked?.code ?? '';
  const [active, setActive] = useState(initial?.active ?? true);
  const [conditionLogic, setConditionLogic] = useState<'AND' | 'OR'>(initial?.conditionLogic ?? 'AND');
  const [maxNotificationsPerDay, setMaxNotificationsPerDay] = useState(initial?.maxNotificationsPerDay ?? 1);
  const [eodConditions, setEodConditions] = useState<SmartOrderCondition[]>(initial?.eodConditions ?? []);
  const [intradayConditions, setIntradayConditions] = useState<SmartOrderCondition[]>(initial?.intradayConditions ?? []);

  const notTracked = scope === 'STOCK' && picked !== null && !trackedSymbols.some((t) => t.code.toUpperCase() === picked.code.toUpperCase());

  function nameFor(t: RuleTemplate, p: PickedSymbol | null): string {
    return `${p?.name ?? ''}${t.name}`;
  }

  function applyTemplate(t: RuleTemplate) {
    setTemplate(t);
    setScope('STOCK');
    setEodConditions([]);
    setIntradayConditions(t.intraday.map((c) => ({ ...c })));
    setConditionLogic(t.logic);
    const next = nameFor(t, picked);
    setName(next);
    setAutoName(next);
  }

  function pickSymbol(p: PickedSymbol) {
    setPicked(p);
    setMarket(p.market);
    // 名稱還是範本自動帶的，就跟著股票改
    if (template && (name === '' || name === autoName)) {
      const next = nameFor(template, p);
      setName(next);
      setAutoName(next);
    }
  }
  const eodCatalog = catalog.filter((c) => c.timing === 'EOD' && c.scope === scope);
  const intradayCatalog = catalog.filter((c) => c.timing === 'INTRADAY' && c.scope === scope);

  function canSubmit(): boolean {
    if (name.trim().length === 0) return false;
    if (scope === 'STOCK' && code.trim().length === 0) return false;
    return true;
  }

  function handleSubmit() {
    if (!canSubmit()) return;
    onSave({
      name: name.trim(),
      scope,
      market,
      code: scope === 'STOCK' ? code.trim().toUpperCase() : null,
      active,
      eodConditions,
      intradayConditions,
      conditionLogic,
      maxNotificationsPerDay,
    });
  }

  return (
    <div className="smart-order-form">
      {!initial && (
        <div className="smart-order-templates" role="group" aria-label="常用範本">
          <span className="smart-order-templates-label">常用範本，點一下帶入：</span>
          {RULE_TEMPLATES.map((t) => (
            <button key={t.id} type="button" className={`segment-tab ${template?.id === t.id ? 'active' : ''}`} aria-pressed={template?.id === t.id} onClick={() => applyTemplate(t)}>
              {t.name}
            </button>
          ))}
        </div>
      )}
      <div className="form-row">
        <label>
          規則名稱
          <input type="text" className="text-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：台積電融資過熱" />
        </label>
        <label>
          範圍
          <select className="select-input" value={scope} onChange={(e) => setScope(e.target.value as 'STOCK' | 'MARKET')}>
            <option value="STOCK">個股</option>
            <option value="MARKET">大盤/總經</option>
          </select>
        </label>
        {scope === 'MARKET' && (
          <label>
            市場
            <select className="select-input" value={market} onChange={(e) => setMarket(e.target.value as 'TW' | 'US')}>
              <option value="TW">台股</option>
              <option value="US">美股</option>
            </select>
          </label>
        )}
        {scope === 'STOCK' && (
          <div className="rule-symbol-field">
            <span className="rule-symbol-label">個股</span>
            <RuleSymbolPicker
              twReference={TW_REFERENCE}
              usReference={US_REFERENCE}
              value={picked}
              onPick={pickSymbol}
              onClear={() => setPicked(null)}
            />
            {notTracked && <p className="smart-order-hint">這檔不在自選股，條件照常檢查。</p>}
          </div>
        )}
      </div>

      <div className="form-row">
        <label>
          條件合併方式
          <select className="select-input" value={conditionLogic} onChange={(e) => setConditionLogic(e.target.value as 'AND' | 'OR')}>
            <option value="AND">全部成立（AND）</option>
            <option value="OR">任一成立（OR）</option>
          </select>
        </label>
        <label>
          每日最多通知次數
          <input
            type="number"
            className="text-input"
            min={1}
            value={maxNotificationsPerDay}
            onChange={(e) => setMaxNotificationsPerDay(Math.max(1, Number(e.target.value) || 1))}
          />
        </label>
        <label className="smart-order-toggle smart-order-active-toggle">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          啟用
        </label>
      </div>

      <ConditionGroupEditor
        title="盤後條件（用收盤資料判斷，符合才會監看盤中條件）"
        conditions={eodConditions}
        catalog={eodCatalog}
        onChange={setEodConditions}
      />
      <ConditionGroupEditor
        title="盤中條件（用盤中最新報價判斷）"
        conditions={intradayConditions}
        catalog={intradayCatalog}
        onChange={setIntradayConditions}
      />

      {!initial && (
        <p className="smart-order-plain" data-testid="new-rule-note">
          {NEW_RULE_NOTE}
        </p>
      )}
      {(eodConditions.length > 0 || intradayConditions.length > 0) && (
        <p className="smart-order-plain" data-testid="rule-plain">
          白話：{describeRule({ eodConditions, intradayConditions, conditionLogic }, catalog)}
        </p>
      )}

      <div className="smart-order-form-actions">
        <button type="button" onClick={handleSubmit} disabled={busy || !canSubmit()}>
          儲存
        </button>
        <button type="button" className="link-button" onClick={onCancel} disabled={busy}>
          取消
        </button>
      </div>
    </div>
  );
}

function ConditionGroupEditor({
  title,
  conditions,
  catalog,
  onChange,
}: {
  title: string;
  conditions: SmartOrderCondition[];
  catalog: IndicatorCatalogEntry[];
  onChange: (next: SmartOrderCondition[]) => void;
}) {
  function updateRow(index: number, next: SmartOrderCondition) {
    onChange(conditions.map((c, i) => (i === index ? next : c)));
  }
  function removeRow(index: number) {
    onChange(conditions.filter((_, i) => i !== index));
  }
  function addRow() {
    const first = catalog[0];
    onChange([...conditions, { indicatorKey: first?.key ?? '', operator: 'GTE', value: '' }]);
  }

  return (
    <div className="smart-order-condition-group">
      <div className="smart-order-condition-group-title">{title}</div>
      {conditions.map((condition, index) => {
        const entry = catalog.find((c) => c.key === condition.indicatorKey);
        const isStringValue = entry?.valueType === 'STRING';
        return (
          <div key={index} className="smart-order-condition-row">
            <select
              className="select-input"
              value={condition.indicatorKey}
              onChange={(e) => updateRow(index, { ...condition, indicatorKey: e.target.value })}
            >
              {catalog.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            {!isStringValue && (
              <select
                className="select-input smart-order-operator-select"
                value={condition.operator}
                onChange={(e) => updateRow(index, { ...condition, operator: e.target.value as SmartOrderCondition['operator'] })}
              >
                <option value="GTE">≥</option>
                <option value="LTE">≤</option>
                <option value="GT">&gt;</option>
                <option value="LT">&lt;</option>
                <option value="EQ">=</option>
              </select>
            )}
            {isStringValue ? (
              <select className="select-input" value={condition.value} onChange={(e) => updateRow(index, { ...condition, value: e.target.value })}>
                <option value="">請選擇</option>
                {SIGNAL_LIGHT_VALUES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                className="text-input smart-order-value-input"
                value={condition.value}
                onChange={(e) => updateRow(index, { ...condition, value: e.target.value })}
                placeholder="門檻值"
              />
            )}
            <button type="button" className="icon-button" aria-label="移除條件" onClick={() => removeRow(index)}>
              <TrashIcon size={12} />
            </button>
          </div>
        );
      })}
      <button type="button" className="link-button" onClick={addRow} disabled={catalog.length === 0}>
        <PlusIcon size={11} /> 新增條件
      </button>
    </div>
  );
}
