import React, { useEffect, useState, useCallback } from 'react';
import Home from './Home.jsx';
import Sheet from './Sheet.jsx';

function parsePath() {
  const m = location.pathname.match(/^\/p\/([^/]+)\/?$/);
  return m ? decodeURIComponent(m[1]) : null;
}

export default function App() {
  const [token, setToken] = useState(parsePath);
  useEffect(() => {
    const on = () => setToken(parsePath());
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  const go = useCallback((t) => {
    history.pushState(null, '', t ? `/p/${encodeURIComponent(t)}` : '/');
    setToken(t);
  }, []);
  return token ? <Sheet key={token} token={token} goHome={() => go(null)} /> : <Home open={go} />;
}
