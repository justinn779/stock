import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { GLOSSARY, GlossaryText, Term } from './Glossary';

describe('術語說明', () => {
  it('點一下展開說明，再點收起（手機也能用）', async () => {
    render(<Term term="RSI" />);
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /RSI：/ }));
    expect(screen.getByRole('note')).toHaveTextContent(GLOSSARY.RSI);
    await userEvent.click(screen.getByRole('button', { name: /RSI：/ }));
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });
  it('後端給的理由文字裡的術語會加上說明，長的詞（MA20）不會被拆開', () => {
    render(<GlossaryText text="RSI=32.6(中性)，收盤站上MA20，三大法人買超" />);
    expect(screen.getByRole('button', { name: /^RSI：/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^MA20：/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^三大法人：/ })).toBeInTheDocument();
  });
  it('沒有說明的詞原樣顯示', () => {
    render(<Term term="不存在">原文</Term>);
    expect(screen.getByText('原文')).toBeInTheDocument();
  });
});
