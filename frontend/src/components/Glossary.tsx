import { Fragment, useState, type ReactNode } from 'react';

/** 術語說明（008 FE4）。文字照 front.md。 */
export const GLOSSARY: Record<string, string> = {
  RSI: '最近 14 天漲跌力道，0～100。70 以上常被視為過熱，30 以下過冷。',
  MACD: '短期和長期均線的差距，用來看趨勢是否轉向。',
  MA5: '最近 5 個交易日的平均收盤價。',
  MA10: '最近 10 個交易日的平均收盤價。',
  MA20: '最近 20 個交易日的平均收盤價，約等於月線。',
  布林通道: '以 20 日均線為中心、上下各兩倍波動的範圍，碰到上緣或下緣代表價格偏離平常。',
  三大法人: '外資、投信、自營商，買賣超代表大資金的方向。',
  景氣燈號: '國發會的景氣對策信號，藍燈低迷、綠燈穩定、紅燈過熱。',
  本檔評分: '技術、籌碼、基本面、總經四個面向合成的分數，-1 偏空到 +1 偏多。',
  目標幅度: '這檔入選時預估的漲跌幅，以入選隔天開盤後的表現判定成敗。',
};

/** 可點也可滑過的說明（手機點一下展開）。 */
export function Term({ term, children }: { term: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const text = GLOSSARY[term];
  if (!text) return <>{children ?? term}</>;
  return (
    <span className="term-wrap">
      <button
        type="button"
        className="term"
        title={text}
        aria-expanded={open}
        aria-label={`${term}：${text}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        {children ?? term}
      </button>
      {open && (
        <span className="term-tip" role="note">
          {text}
        </span>
      )}
    </span>
  );
}

// 長的詞先比，MA5／MA10／MA20 不要被拆開
const TERM_PATTERN = new RegExp(`(${Object.keys(GLOSSARY).sort((a, b) => b.length - a.length).join('|')})`, 'g');

/** 把一段文字裡出現的術語換成可點的說明（後端給的理由文字用）。 */
export function GlossaryText({ text }: { text: string }) {
  const parts = text.split(TERM_PATTERN);
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>{i % 2 === 1 ? <Term term={p} /> : p}</Fragment>
      ))}
    </>
  );
}
