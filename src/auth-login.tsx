import React, { FormEvent, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { getTurnstileSiteKey, signIn, checkSession } from './auth-client/session';

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: { sitekey: string; action: 'login'; callback: (token: string) => void; 'expired-callback': () => void; 'error-callback': () => void }) => string;
      reset: (widgetId?: string) => void;
    };
  }
}

function Login() {
  const [siteKey, setSiteKey] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const challenge = useRef<HTMLDivElement>(null);
  const widget = useRef<string | undefined>(undefined);

  useEffect(() => {
    let live = true;
    getTurnstileSiteKey()
      .then(key => { if (!live) return; setSiteKey(key); })
      .catch(() => { if (live) setError('目前無法載入驗證服務，請稍後再試。'); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!siteKey || !challenge.current) return;
    let disposed = false;
    const render = () => {
      if (!disposed && window.turnstile && challenge.current) {
        widget.current = window.turnstile.render(challenge.current, {
          sitekey: siteKey,
          action: 'login',
          callback: value => { setToken(value); },
          'expired-callback': () => setToken(''),
          'error-callback': () => { setToken(''); setError('驗證服務暫時無法使用，請重新驗證。'); },
        });
      }
    };
    if (window.turnstile) render();
    else {
      const existing = document.querySelector<HTMLScriptElement>('script[data-turnstile]');
      const script = existing ?? document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.dataset.turnstile = 'true';
      script.addEventListener('load', render, { once: true });
      script.addEventListener('error', () => { if (!disposed) setError('驗證服務暫時無法載入，請重新整理頁面。'); }, { once: true });
      if (!existing) document.head.append(script);
    }
    return () => { disposed = true; };
  }, [siteKey]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!username.trim() || !password || !token) {
      setError('請輸入帳號與密碼，並完成下方驗證。');
      return;
    }
    setBusy(true);
    try {
      const status = await signIn(username.trim(), password, token);
      if (status >= 200 && status < 300) {
        setPassword('');
        if (await checkSession()) {
          window.location.replace('/');
          return;
        }
        setError('瀏覽器未能確認登入狀態。請確認允許本站 Cookie、網路連線正常，再重新開啟清洗站。');
      } else if (status === 429) setError('嘗試次數過多，請稍後再試。');
      else if (status >= 500) setError('登入服務暫時無法使用，請稍後再試。');
      else setError('帳號、密碼或驗證未通過，請重新確認後再試。');
      setToken('');
      window.turnstile?.reset(widget.current);
    } catch {
      setError('目前無法連線至登入服務，請檢查網路後再試。');
      setToken('');
      window.turnstile?.reset(widget.current);
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-shell"><section className="auth-card" aria-labelledby="login-title">
    <p className="auth-eyebrow">CASE DATA CLEANING</p>
    <h1 id="login-title">登入系統</h1>
    <p className="auth-copy">使用共用帳號登入個案資料清洗系統。</p>
    <form onSubmit={submit}>
      <label className="auth-label" htmlFor="username">帳號</label>
      <input id="username" autoComplete="username" required value={username} onChange={event => setUsername(event.target.value)} />
      <label className="auth-label" htmlFor="password">密碼</label>
      <input id="password" type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} />
      <div className="auth-challenge"><div ref={challenge} aria-label="人機驗證" /></div>
      {error && <div className="auth-error" role="alert">{error} {error.includes("載入")&&<button type="button" onClick={()=>location.reload()}>重新載入</button>}</div>}
      <button className="button auth-submit" type="submit" disabled={busy || !siteKey}>{busy ? '登入中…' : '登入'}</button>
    </form>
    <p className="auth-footnote">登入後 30 分鐘到期，屆時會清除本次資料。</p>
    <a className="repo" href="https://github.com/anclrevv/case-data-cleaning" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">GitHub 原始碼 ↗</a>
  </section></main>;
}

createRoot(document.getElementById('root')!).render(<Login />);
