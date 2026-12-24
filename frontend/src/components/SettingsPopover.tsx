import { useState } from 'react';
import { useColorConvention } from '../hooks/useColorConvention';
import { useDismissablePopover } from '../hooks/useDismissablePopover';
import { SettingsIcon } from './Icons';

export function SettingsPopover() {
  const [open, setOpen] = useState(false);
  const { convention, setConvention } = useColorConvention();
  const containerRef = useDismissablePopover<HTMLDivElement>(open, () => setOpen(false));

  return (
    <div className="settings-popover-wrap" ref={containerRef}>
      <button
        type="button"
        className="icon-button settings-button"
        aria-label="設定"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        title="設定"
      >
        <SettingsIcon size={18} />
        <span className="settings-button-text">設定</span>
      </button>
      {open && (
        <div className="settings-popover" role="menu">
          <div className="settings-section-label">漲跌色慣例</div>
          <label className="settings-radio">
            <input type="radio" name="color-convention" checked={convention === 'tw'} onChange={() => setConvention('tw')} />
            台灣慣例（紅漲、綠跌）
          </label>
          <label className="settings-radio">
            <input type="radio" name="color-convention" checked={convention === 'intl'} onChange={() => setConvention('intl')} />
            國際慣例（綠漲、紅跌）
          </label>
        </div>
      )}
    </div>
  );
}
