import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { AUTH_FEEDBACK_CODES } from '@/lib/authErrors';
import { useLang } from '@/lib/lang.jsx';
import Icon from '@/components/ui/Icon';
import SlicedTitle from '@/components/ui/SlicedTitle';
import googleLogo from '@/assets/auth/google.svg';
import githubLogo from '@/assets/auth/github.svg';

const COPY = {
  zh: {
    title: '侦探身份终端',
    subtitle: '登录后，继续你的调查。',
    google: '使用 Google 登录', github: '使用 GitHub 登录',
    accountHint: '要找回已有档案，请使用上次登录的账号。',
    working: '请在授权窗口中完成登录…', checking: '正在连接云端档案…',
    retry: '重新连接', retryLater: '秒后重试',
    config_missing: '登录服务尚未配置，请联系管理员。',
    backend_mismatch: '登录服务和档案服务的项目不一致，请联系管理员。',
    backend_not_ready: '暂时无法读取云端档案，请稍后重新连接。',
    domain_unauthorized: '当前网址尚未获准登录，请从游戏主站或桌面启动器进入。',
    provider_disabled: '该登录方式暂不可用，请联系管理员检查登录配置。',
    provider_not_allowed: '旧会话已结束，请使用 Google 或 GitHub 登录。',
    browser_unsupported: '浏览器无法保存登录状态，请允许网站使用本地存储。',
    invalid_credential: '登录凭据已失效，请重新登录。',
    rate_limited: '操作过于频繁，请稍后重试。',
    github_cancelled: '已取消 GitHub 授权。', google_cancelled: '已取消 Google 授权。',
    account_exists: '这个账号已有其他登录方式。请先用原账号登录，再到设置中绑定另一种方式。',
    popup_blocked: '请允许本站打开登录弹窗，然后重试。',
    redirect_incomplete: '浏览器未能恢复授权。请允许本站打开弹窗后重新登录。',
    network: '网络连接中断或登录服务暂时不可用，请重试。',
    profile_conflict: '该账号关联了另一份档案。请使用原账号登录或联系管理员。',
    account_disabled: '该账号已停用，请联系管理员。',
    unknown: '登录未完成，请重试。',
  },
  en: {
    title: 'Detective Sign-In',
    subtitle: 'Sign in to continue your investigation.',
    google: 'Sign in with Google', github: 'Sign in with GitHub',
    accountHint: 'To resume a case, use the same account as last time.',
    working: 'Finish signing in in the popup…', checking: 'Connecting to your cloud profile…',
    retry: 'Reconnect', retryLater: 's to retry',
    config_missing: 'Sign-in is not configured. Contact the administrator.',
    backend_mismatch: 'The sign-in and profile services use different projects. Contact the administrator.',
    backend_not_ready: 'Your cloud profile is temporarily unavailable. Please reconnect shortly.',
    domain_unauthorized: 'This site is not authorized. Use the official game site or desktop launcher.',
    provider_disabled: 'This sign-in method is unavailable. Contact the administrator.',
    provider_not_allowed: 'Your previous session ended. Sign in with Google or GitHub.',
    browser_unsupported: 'Allow site storage in your browser to stay signed in.',
    invalid_credential: 'Your credential expired. Sign in again.',
    rate_limited: 'Too many attempts. Please try again later.',
    github_cancelled: 'GitHub sign-in cancelled.', google_cancelled: 'Google sign-in cancelled.',
    account_exists: 'Sign in with the original account, then link the other provider in Settings.',
    popup_blocked: 'Allow sign-in popups for this site and try again.',
    redirect_incomplete: 'Your browser could not restore sign-in. Allow popups for this site and try again.',
    network: 'The network or sign-in service is unavailable. Please try again.',
    profile_conflict: 'Another profile uses this account. Try the original account or contact support.',
    account_disabled: 'This account is disabled. Contact the administrator.',
    unknown: 'Sign-in did not finish. Please try again.',
  },
};

export default function AuthGate() {
  const auth = useAuth();
  const { lang, setLang } = useLang();
  const text = COPY[lang] || COPY.zh;
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState('');
  const [cooldowns, setCooldowns] = useState(auth.cooldownRemaining);
  const coolingDown = Boolean(cooldowns.google || cooldowns.github);
  const ready = auth.firebaseConfigured && auth.authBackendReady;
  const error = !auth.firebaseConfigured ? AUTH_FEEDBACK_CODES.CONFIG_MISSING
    : feedback || auth.authServiceError;
  const retryable = auth.firebaseConfigured && [
    AUTH_FEEDBACK_CODES.BACKEND_NOT_READY,
    AUTH_FEEDBACK_CODES.BACKEND_MISMATCH,
    AUTH_FEEDBACK_CODES.NETWORK,
  ].includes(error);

  useEffect(() => {
    if (!coolingDown) return undefined;
    const timer = window.setInterval(() => setCooldowns(auth.cooldownRemaining()), 1000);
    return () => window.clearInterval(timer);
  }, [auth.cooldownRemaining, coolingDown]);

  const run = async (action, task) => {
    if (busy) return;
    setBusy(action);
    setFeedback('');
    try { await task(); }
    catch (failure) { setFeedback(failure?.feedbackCode || AUTH_FEEDBACK_CODES.UNKNOWN); }
    finally { setBusy(''); setCooldowns(auth.cooldownRemaining()); }
  };

  return (
    <main className="auth-gate td-page-shell">
      <div className="auth-grid" aria-hidden="true" />
      <button className="auth-lang td-ui-button td-button-ghost" onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')} type="button">
        {lang === 'zh' ? 'EN' : '中'}
      </button>
      <section className="auth-panel td-ui-card" aria-busy={Boolean(busy)}>
        <div className="auth-orb" aria-hidden="true"><Icon name="fingerprint" size={30} /></div>
        <p className="auth-eyebrow">TERMINAL DETECTIVE</p>
        <SlicedTitle as="h1">{text.title}</SlicedTitle>
        <p className="auth-subtitle">{text.subtitle}</p>
        <div className="auth-actions">
          {[
            { id: 'google', logo: googleLogo, login: auth.loginWithGoogle },
            { id: 'github', logo: githubLogo, login: auth.loginWithGitHub },
          ].map(({ id, logo, login }) => (
            <button className={`auth-provider auth-${id}`} key={id} type="button"
              disabled={!ready || Boolean(busy) || cooldowns[id] > 0}
              onClick={() => void run(id, login)}>
              <img src={logo} alt="" width="20" height="20" />
              {text[id]}{cooldowns[id] > 0 && <small>{cooldowns[id]}{text.retryLater}</small>}
            </button>
          ))}
        </div>
        {error && !busy && (
          <div className={`auth-feedback ${error.endsWith('_cancelled') || error === AUTH_FEEDBACK_CODES.PROVIDER_NOT_ALLOWED ? 'info' : ''}`} role="alert">
            {text[error] || text.unknown}
            {retryable && <button type="button" onClick={() => void run('retry', auth.retryAuthBackend)}>{text.retry}</button>}
          </div>
        )}
        {(busy || (!ready && !error)) && <p className="auth-working" role="status">
          {busy && busy !== 'retry' ? text.working : text.checking}
        </p>}
        <p className="auth-security"><Icon name="lock" size={14} /> {text.accountHint}</p>
      </section>
    </main>
  );
}
