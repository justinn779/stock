import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ApiError } from '../api';
import { clearAdminCredential, getAdminCredential, setAdminCredential } from '../adminCredential';

interface Props {
  title: string;
  confirmLabel: string;
  children: ReactNode;
  /** 送出變更；回 401 要丟出 ApiError。成功後由呼叫端更新畫面。 */
  onSubmit: (credential: string) => Promise<void>;
  onClose: () => void;
}

/** 會改變設定的操作都要先確認，並輸入管理憑證。憑證只在記憶體，不寫進任何儲存空間。 */
export function AdminConfirmDialog({ title, confirmLabel, children, onSubmit, onClose }: Props) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [credential, setCredential] = useState(getAdminCredential);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (submitting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [submitting, onClose]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (credential.trim() === '') {
      setError('請輸入管理憑證');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(credential);
      setAdminCredential(credential);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearAdminCredential();
        setCredential('');
        setError('管理憑證不正確');
      } else if (err instanceof ApiError && err.status === 404) {
        setError('找不到這個版本，請重新整理後再試');
      } else {
        setError('操作失敗，設定沒有變更，請稍後再試');
      }
      setSubmitting(false);
    }
  }

  return (
    <div className="strategy-dialog-backdrop">
      <form className="strategy-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={handleSubmit}>
        <h3 id={titleId}>{title}</h3>
        <div className="strategy-dialog-body">{children}</div>
        <label className="strategy-dialog-field">
          管理憑證
          <input
            ref={inputRef}
            type="password"
            name="admin-credential"
            autoComplete="current-password"
            className="text-input"
            value={credential}
            onChange={(e) => setCredential(e.target.value)}
            disabled={submitting}
          />
        </label>
        {error && (
          <p className="strategy-dialog-error" role="alert">
            {error}
          </p>
        )}
        <div className="strategy-dialog-actions">
          <button type="button" className="strategy-secondary-button" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" disabled={submitting}>
            {submitting ? '送出中…' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
