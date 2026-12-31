import { useState } from 'react';
import { apiRequest, setSessionToken } from './lib/api.ts';
import type { AuthUser } from './types.ts';
import AuthPortal from './components/AuthPortal.tsx';
import AdminDashboard from './components/AdminDashboard.tsx';
import StudentDashboard from './components/StudentDashboard.tsx';
import DriverDashboard from './components/DriverDashboard.tsx';
import GeminiChatbot from './components/GeminiChatbot.tsx';

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless of network outcome
    } finally {
      setSessionToken(null);
      setUser(null);
    }
  }

  return (
    <>
      {!user ? (
        <AuthPortal onAuthenticated={(authenticated) => setUser(authenticated)} />
      ) : user.role === 'admin' ? (
        <AdminDashboard user={user} onLogout={handleLogout} />
      ) : user.role === 'student' ? (
        <StudentDashboard user={user} onLogout={handleLogout} />
      ) : (
        <DriverDashboard user={user} onLogout={handleLogout} />
      )}
      <GeminiChatbot user={user} />
    </>
  );
}
