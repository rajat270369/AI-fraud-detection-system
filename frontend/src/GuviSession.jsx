import { createContext, useContext, useEffect, useRef, useState } from 'react';

const Session = createContext(null);
const BASE = (
  import.meta.env.PROD
    ? 'https://ai-fraud-detection-system-wqdj.onrender.com'
    : ''
).replace(/\/+$/, '');

// Browser credentials are held in memory only. Never ship database credentials to Vite.
export async function guviRequest(credentials, path, options = {}) {
  const headers = new Headers(options.headers);
  if (options.body != null) headers.set('Content-Type', 'application/json');
  headers.set('Accept', 'application/json');
  if (credentials) {
    const bytes = new TextEncoder().encode(`${credentials.username}:${credentials.password}`);
    headers.set('Authorization', `Basic ${btoa(String.fromCharCode(...bytes))}`);
  }
  let response;
  try { response = await fetch(`${BASE}${path}`, { ...options, headers, cache: 'no-store' }); }
  catch (error) { if (error.name === 'AbortError') throw error; throw new Error('Cannot reach the FRAUD-X API. Check Spring Boot on port 8081 and the Vite proxy.'); }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) throw new Error('Authentication failed. Check your username and password.');
    if (response.status === 403) throw new Error('This account does not have permission for this operation.');
    throw new Error(body?.error || body?.message || `API request failed (${response.status}).`);
  }
  if (body == null) throw new Error('The API did not return JSON. Check your proxy and API URL.');
  return body;
}

export function GuviSessionProvider({ children }) {
  const [session, setSession] = useState(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const sequence = useRef(0);
  const active = useRef(null);
  useEffect(() => () => { sequence.current++; active.current?.abort(); }, []);
  async function signIn(username, password) {
    const id = ++sequence.current;
    active.current?.abort();
    const controller = new AbortController(); active.current = controller;
    setAuthError(''); setAuthBusy(true);
    try {
      const credentials = { username: username.trim(), password };
      const identity = await guviRequest(credentials, '/api/me', { signal: controller.signal });
      if (!['USER', 'ADMIN'].includes(identity.role)) throw new Error('Unsupported account role.');
      if (sequence.current === id) setSession({ credentials, identity });
    } catch (error) { if (sequence.current === id && error.name !== 'AbortError') setAuthError(error.message); }
    finally { if (sequence.current === id) setAuthBusy(false); }
  }
  function signOut() { sequence.current++; active.current?.abort(); setSession(null); setAuthBusy(false); setAuthError(''); }
  return <Session.Provider value={{ session, authBusy, authError, signIn, signOut }}>{children}</Session.Provider>;
}
export function useGuviSession() {
  const value = useContext(Session);
  if (!value) throw new Error('FRAUD-X session provider is missing. Check GuviRoute.jsx.');
  return value;
}
