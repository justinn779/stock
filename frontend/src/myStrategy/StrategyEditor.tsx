import { useId, useState } from 'react';
import { NumberField } from './NumberField';
import { ALLOCATION_LABEL, DIRECTION_LABEL, indicatorOf, operatorLabel, type FieldErrors } from './format';
import type { AllocationMode, Direction, ExitRule, MyStrategyOptions, StrategyCondition, StrategyInput } from './types';

interface Props {
  options: MyStrategyOptions;
  principal: number | null;
  strategy: StrategyInput;
  errors: FieldErrors;
  /** 後端 400 回的欄位與訊息 */
  serverError: { field: string | null; message: string } | null;
  onPrincipal: (v: number) => void;
  onStrategy: (s: StrategyInput) => void;
}

const GROUP_LABEL: Record<string, string> = { CHIP: '籌碼', SCORE: '評分', PRICE: '價格', TECHNICAL: '技術指標' };

function rangeOf(options: MyStrategyOptions, field: string) {
  return options.ranges.find((r) => r.field === field);
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="ms-field-error" role="alert">
      {message}
    </p>
  ) : null;
}

export function StrategyEditor({ options, principal, strategy, errors, serverError, onPrincipal, onStrategy }: Props) {
  const uid = useId();
  const [advancedOpen, setAdvancedOpen] = useState(strategy.conditions.items.length > 0);
  const s = strategy;
  const set = (patch: Partial<StrategyInput>) => onStrategy({ ...s, ...patch });
  const setScore = (patch: Partial<StrategyInput['score']>) => set({ score: { ...s.score, ...patch } });
  const setExit = (patch: Partial<StrategyInput['exit']>) => set({ exit: { ...s.exit, ...patch } });
  const setAlloc = (patch: Partial<StrategyInput['allocation']>) => set({ allocation: { ...s.allocation, ...patch } });

  /** 後端回的欄位錯誤，顯示在對應欄位旁 */
  const errorFor = (field: string): string | undefined =>
    errors[field] ?? (serverError?.field === field ? serverError.message : undefined);
  const topServerError = serverError && (!serverError.field || !fieldKnown(serverError.field, errors, s)) ? serverError.message : null;

  const techRange = rangeOf(options, 'strategy.score.technicalWeight');
  const techMax = techRange?.max ?? 0.8;
  const techPct = Math.round(s.score.technicalWeight * 100);
  const chipPct = Math.round((techMax - s.score.technicalWeight) * 100);
  const entryRange = rangeOf(options, 'strategy.score.entryThreshold');
  const hasConditions = s.conditions.items.length > 0;

  const slider = (key: 'rsiWeight' | 'macdWeight' | 'ma5Weight', label: string) => {
    const r = rangeOf(options, `strategy.score.${key}`);
    const field = `strategy.score.${key}`;
    return (
      <label className="ms-row" key={key}>
        <span className="ms-label">{label}</span>
        <input
          type="range"
          aria-label={`${label}比重`}
          min={r?.min ?? 0}
          max={r?.max ?? 4}
          step={r?.step ?? 1}
          value={s.score[key]}
          onChange={(e) => setScore({ [key]: Number(e.target.value) })}
        />
        <output className="ms-value">{s.score[key]}</output>
        <FieldError id={`${uid}-${key}`} message={errorFor(field)} />
      </label>
    );
  };

  const exitRule = (key: 'takeProfit' | 'stopLoss', label: string) => {
    const rule = s.exit[key];
    const mode = rule?.mode ?? 'OFF';
    const field = `strategy.exit.${key}.${rule?.mode ?? 'PCT'}`;
    const change = (next: string) => {
      if (next === 'OFF') return setExit({ [key]: null });
      const m = next as ExitRule['mode'];
      const dflt = options.defaults.strategy.exit[key];
      const r = rangeOf(options, `strategy.exit.${key}.${m}`);
      setExit({ [key]: { mode: m, value: dflt && dflt.mode === m ? dflt.value : (r?.min ?? 1) } });
    };
    const r = rule ? rangeOf(options, `strategy.exit.${key}.${rule.mode}`) : undefined;
    return (
      <div className="ms-row">
        <span className="ms-label">{label}</span>
        <select aria-label={`${label}方式`} value={mode} onChange={(e) => change(e.target.value)}>
          <option value="OFF">關閉</option>
          <option value="PCT">固定百分比</option>
          <option value="ATR">依波動倍數</option>
        </select>
        {rule && (
          <NumberField
            id={`${uid}-${key}`}
            label={`${label}數值`}
            value={rule.value}
            min={r?.min}
            max={r?.max}
            step={r?.step}
            unit={rule.mode === 'PCT' ? '%' : '倍（近 14 日平均波動）'}
            invalid={!!errorFor(field)}
            describedBy={`${uid}-${key}-err`}
            onChange={(v) => setExit({ [key]: { mode: rule.mode, value: v } })}
          />
        )}
        <FieldError id={`${uid}-${key}-err`} message={errorFor(field)} />
      </div>
    );
  };

  const updateCondition = (i: number, patch: Partial<StrategyCondition>) =>
    set({ conditions: { ...s.conditions, items: s.conditions.items.map((c, idx) => (idx === i ? { ...c, ...patch } : c)) } });

  const removeCondition = (i: number) => {
    const items = s.conditions.items.filter((_, idx) => idx !== i);
    onStrategy({
      ...s,
      conditions: { ...s.conditions, items },
      exit: items.length === 0 ? { ...s.exit, conditionsFail: false } : s.exit,
    });
  };

  const addCondition = () => {
    const first = options.indicators[0];
    if (!first) return;
    set({
      conditions: {
        ...s.conditions,
        items: [...s.conditions.items, { indicatorKey: first.key, operator: (options.operators[0] ?? 'GT') as StrategyCondition['operator'], value: first.min ?? 0 }],
      },
    });
  };

  const groups = [...new Set(options.indicators.map((i) => i.group))];

  return (
    <div className="ms-editor">
      {topServerError && (
        <p className="ms-field-error ms-top-error" role="alert">
          {topServerError}
        </p>
      )}

      <section className="ms-section" aria-label="基本">
        <h3>基本</h3>
        <div className="ms-row">
          <span className="ms-label">技術面比重</span>
          <input
            type="range"
            aria-label="技術面比重"
            min={Math.round((techRange?.min ?? 0) * 100)}
            max={Math.round(techMax * 100)}
            step={Math.round((techRange?.step ?? 0.05) * 100)}
            value={techPct}
            onChange={(e) => setScore({ technicalWeight: Number(e.target.value) / 100 })}
          />
          <output className="ms-value" aria-label="技術面與籌碼面比重">
            技術面 {techPct}、籌碼面 {chipPct}
          </output>
          <p className="ms-hint">技術面加籌碼面固定占 {Math.round(techMax * 100)}%，另外 {100 - Math.round(techMax * 100)}% 是基本面和總經，一年試算時當作 0。</p>
          <FieldError id={`${uid}-tech`} message={errorFor('strategy.score.technicalWeight')} />
        </div>
        {slider('rsiWeight', 'RSI')}
        {slider('macdWeight', 'MACD')}
        {slider('ma5Weight', '均線')}
        <div className="ms-row">
          <span className="ms-label">入選最低分數</span>
          <NumberField
            id={`${uid}-entry`}
            label="入選最低分數"
            value={s.score.entryThreshold}
            min={entryRange?.min}
            max={entryRange?.max}
            step={entryRange?.step}
            invalid={!!errorFor('strategy.score.entryThreshold')}
            describedBy={`${uid}-entry-err`}
            onChange={(v) => setScore({ entryThreshold: v })}
          />
          <FieldError id={`${uid}-entry-err`} message={errorFor('strategy.score.entryThreshold')} />
        </div>
        <div className="ms-row">
          <span className="ms-label">方向</span>
          <select aria-label="方向" value={s.direction} onChange={(e) => set({ direction: e.target.value as Direction })}>
            {(['LONG', 'SHORT', 'BOTH'] as const).map((d) => (
              <option key={d} value={d}>
                {DIRECTION_LABEL[d]}
              </option>
            ))}
          </select>
          {s.direction !== 'LONG' && (
            <p className="ms-hint ms-warn">實際放空有券源和借券費用的限制，試算沒有計入。</p>
          )}
        </div>
      </section>

      <details className="ms-section ms-advanced" open={advancedOpen} onToggle={(e) => setAdvancedOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary>
          <h3>進階：條件{hasConditions ? `（${s.conditions.items.length}）` : ''}</h3>
        </summary>
        <p className="ms-hint">分數夠高之外，再加上條件過濾，最多 {options.maxConditions} 個。</p>
        {hasConditions && s.conditions.items.length > 1 && (
          <div className="ms-row">
            <span className="ms-label">符合方式</span>
            <select aria-label="符合方式" value={s.conditions.logic} onChange={(e) => set({ conditions: { ...s.conditions, logic: e.target.value as 'AND' | 'OR' } })}>
              <option value="AND">全部符合</option>
              <option value="OR">任一符合</option>
            </select>
          </div>
        )}
        <ul className="ms-conditions">
          {s.conditions.items.map((c, i) => {
            const ind = indicatorOf(options, c.indicatorKey);
            const field = `strategy.conditions.items[${i}].value`;
            return (
              <li key={i} className="ms-condition">
                <select
                  aria-label={`條件 ${i + 1} 指標`}
                  value={c.indicatorKey}
                  onChange={(e) => {
                    const next = indicatorOf(options, e.target.value);
                    updateCondition(i, { indicatorKey: e.target.value, ...(next?.min != null ? { value: Math.max(next.min, Math.min(c.value, next.max ?? c.value)) } : {}) });
                  }}
                >
                  {groups.map((g) => (
                    <optgroup key={g} label={GROUP_LABEL[g] ?? g}>
                      {options.indicators
                        .filter((x) => x.group === g)
                        .map((x) => (
                          <option key={x.key} value={x.key}>
                            {x.label}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
                <select aria-label={`條件 ${i + 1} 比較`} value={c.operator} onChange={(e) => updateCondition(i, { operator: e.target.value as StrategyCondition['operator'] })}>
                  {options.operators.map((op) => (
                    <option key={op} value={op}>
                      {operatorLabel(op)}
                    </option>
                  ))}
                </select>
                <NumberField
                  id={`${uid}-c${i}`}
                  label={`條件 ${i + 1} 數值`}
                  value={c.value}
                  min={ind?.min ?? undefined}
                  max={ind?.max ?? undefined}
                  step={ind?.step}
                  unit={ind?.unit ?? undefined}
                  invalid={!!errorFor(field)}
                  describedBy={`${uid}-c${i}-err`}
                  onChange={(v) => updateCondition(i, { value: v })}
                />
                <button type="button" className="ms-link-btn" aria-label={`刪除條件 ${i + 1}`} onClick={() => removeCondition(i)}>
                  刪除
                </button>
                {ind?.description && <p className="ms-hint ms-condition-desc">{ind.description}</p>}
                <FieldError id={`${uid}-c${i}-err`} message={errorFor(field)} />
              </li>
            );
          })}
        </ul>
        <FieldError id={`${uid}-conds`} message={errorFor('strategy.conditions.items')} />
        <button type="button" className="ms-secondary" onClick={addCondition} disabled={s.conditions.items.length >= options.maxConditions || options.indicators.length === 0}>
          ＋新增條件
        </button>
      </details>

      <section className="ms-section" aria-label="賣出">
        <h3>賣出</h3>
        <p className="ms-hint">先符合哪一個就賣出。</p>
        {exitRule('takeProfit', '停利')}
        {exitRule('stopLoss', '停損')}
        <div className="ms-row">
          <span className="ms-label">最長持有天數</span>
          <NumberField
            id={`${uid}-days`}
            label="最長持有天數"
            value={s.exit.maxHoldingDays}
            min={rangeOf(options, 'strategy.exit.maxHoldingDays')?.min}
            max={rangeOf(options, 'strategy.exit.maxHoldingDays')?.max}
            step={rangeOf(options, 'strategy.exit.maxHoldingDays')?.step ?? 1}
            unit="個交易日（買進當天算第 1 天，不能關閉）"
            invalid={!!errorFor('strategy.exit.maxHoldingDays')}
            describedBy={`${uid}-days-err`}
            onChange={(v) => setExit({ maxHoldingDays: v })}
          />
          <FieldError id={`${uid}-days-err`} message={errorFor('strategy.exit.maxHoldingDays')} />
        </div>
        <label className="ms-check">
          <input type="checkbox" checked={s.exit.scoreWeakens} onChange={(e) => setExit({ scoreWeakens: e.target.checked })} />
          評分轉弱就賣出（偏多：短期分數 ≤ 0；偏空：≥ 0）
        </label>
        <label className="ms-check">
          <input type="checkbox" checked={s.exit.conditionsFail && hasConditions} disabled={!hasConditions} onChange={(e) => setExit({ conditionsFail: e.target.checked })} />
          進場條件不再成立就賣出
        </label>
        {!hasConditions && <p className="ms-hint">要先在「進階」加上條件，才能使用這一項。</p>}
        <FieldError id={`${uid}-cf`} message={errorFor('strategy.exit.conditionsFail')} />
      </section>

      <section className="ms-section" aria-label="資金">
        <h3>資金</h3>
        <div className="ms-row">
          <span className="ms-label">投入金額</span>
          <NumberField
            id={`${uid}-principal`}
            label="投入金額"
            value={principal}
            min={rangeOf(options, 'principal')?.min}
            max={rangeOf(options, 'principal')?.max}
            step={rangeOf(options, 'principal')?.step}
            unit="元"
            invalid={!!errorFor('principal')}
            describedBy={`${uid}-principal-err`}
            onChange={onPrincipal}
          />
          <FieldError id={`${uid}-principal-err`} message={errorFor('principal')} />
        </div>
        <div className="ms-row">
          <span className="ms-label">分配方式</span>
          <select
            aria-label="分配方式"
            value={s.allocation.mode}
            onChange={(e) => {
              const mode = e.target.value as AllocationMode;
              setAlloc({ mode, amountPerStock: mode === 'FIXED' ? (s.allocation.amountPerStock ?? rangeOf(options, 'strategy.allocation.amountPerStock')?.min ?? 10000) : null });
            }}
          >
            {(['EQUAL', 'SCORE_WEIGHTED', 'FIXED'] as const).map((m) => (
              <option key={m} value={m}>
                {ALLOCATION_LABEL[m]}
              </option>
            ))}
          </select>
        </div>
        {s.allocation.mode === 'FIXED' && (
          <div className="ms-row">
            <span className="ms-label">每檔金額</span>
            <NumberField
              id={`${uid}-per`}
              label="每檔金額"
              value={s.allocation.amountPerStock}
              min={rangeOf(options, 'strategy.allocation.amountPerStock')?.min}
              max={principal ?? undefined}
              step={rangeOf(options, 'strategy.allocation.amountPerStock')?.step}
              unit="元"
              invalid={!!errorFor('strategy.allocation.amountPerStock')}
              describedBy={`${uid}-per-err`}
              onChange={(v) => setAlloc({ amountPerStock: v })}
            />
            <FieldError id={`${uid}-per-err`} message={errorFor('strategy.allocation.amountPerStock')} />
          </div>
        )}
        <div className="ms-row">
          <span className="ms-label">同時最多持有</span>
          <NumberField
            id={`${uid}-max`}
            label="同時最多持有"
            value={s.allocation.maxPositions}
            min={rangeOf(options, 'strategy.allocation.maxPositions')?.min}
            max={rangeOf(options, 'strategy.allocation.maxPositions')?.max}
            step={1}
            unit="檔"
            invalid={!!errorFor('strategy.allocation.maxPositions')}
            describedBy={`${uid}-max-err`}
            onChange={(v) => setAlloc({ maxPositions: v })}
          />
          <FieldError id={`${uid}-max-err`} message={errorFor('strategy.allocation.maxPositions')} />
        </div>
        <p className="ms-hint">可以買零股。</p>
      </section>
    </div>
  );
}

/** 後端回的 field 是否在畫面上有對應位置（沒有就顯示在表單頂端）。 */
function fieldKnown(field: string, errors: FieldErrors, s: StrategyInput): boolean {
  if (field in errors) return true;
  const known = [
    'principal',
    'strategy.score.rsiWeight',
    'strategy.score.macdWeight',
    'strategy.score.ma5Weight',
    'strategy.score.technicalWeight',
    'strategy.score.entryThreshold',
    'strategy.exit.maxHoldingDays',
    'strategy.exit.conditionsFail',
    'strategy.allocation.maxPositions',
    'strategy.conditions.items',
  ];
  if (known.includes(field)) return true;
  if (/^strategy\.exit\.(takeProfit|stopLoss)\.(PCT|ATR)$/.test(field)) return true;
  if (field === 'strategy.allocation.amountPerStock') return s.allocation.mode === 'FIXED';
  const m = /^strategy\.conditions\.items\[(\d+)\]\.value$/.exec(field);
  return !!m && Number(m[1]) < s.conditions.items.length;
}

