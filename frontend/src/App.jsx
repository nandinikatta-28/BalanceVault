import { useEffect, useState } from 'react';
import { apiRequest } from './lib/api.js';
import AdminDashboard from './screens/AdminDashboard.jsx';
import AuthScreen from './screens/AuthScreen.jsx';
import MemberDashboard from './screens/MemberDashboard.jsx';

const tokenStorageKey = 'balancevault.accessToken';

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem(tokenStorageKey));
  const [user, setUser] = useState(null);
  const [sessionState, setSessionState] = useState(token ? 'loading' : 'signed-out');
  const [sessionError, setSessionError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!token) {
      setSessionState('signed-out');
      setUser(null);
      return;
    }

    const controller = new AbortController();
    setSessionState('loading');
    setSessionError('');
    apiRequest('/api/auth/me', { token, signal: controller.signal })
      .then(({ user: currentUser }) => {
        setUser(currentUser);
        setSessionState('signed-in');
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error.status === 401) {
          sessionStorage.removeItem(tokenStorageKey);
          setToken(null);
          return;
        }
        setSessionError(error.message);
        setSessionState('error');
      });

    return () => controller.abort();
  }, [token, retryCount]);

  function signIn(accessToken) {
    sessionStorage.setItem(tokenStorageKey, accessToken);
    setToken(accessToken);
  }

  function signOut() {
    sessionStorage.removeItem(tokenStorageKey);
    setToken(null);
    setUser(null);
    setSessionError('');
    setSessionState('signed-out');
  }

  if (sessionState === 'signed-out') {
    return <AuthScreen onAuthenticated={signIn} />;
  }

  if (sessionState === 'loading') {
    return <div className="boot-screen"><span className="loader" />Checking your session</div>;
  }

  if (sessionState === 'error') {
    return (
      <div className="connection-screen">
        <div className="connection-panel">
          <span className="eyebrow">Connection interrupted</span>
          <h1>Your session is still here.</h1>
          <p>{sessionError}</p>
          <div className="button-row">
            <button className="button button-primary" onClick={() => setRetryCount((count) => count + 1)}>Retry</button>
            <button className="button button-quiet" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </div>
    );
  }

  if (user?.role === 'ADMIN') {
    return <AdminDashboard token={token} user={user} onSignOut={signOut} />;
  }

  return <MemberDashboard token={token} user={user} onSignOut={signOut} />;
}