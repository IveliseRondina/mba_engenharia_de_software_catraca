import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, type User } from '../api';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const { refreshUser } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const res = await apiFetch<{ user?: User; error?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    if (!res.ok || !res.data.user) {
      setError('E-mail ou senha inválidos.');
      return;
    }
    await refreshUser();
    navigate(res.data.user.role === 'organizer' ? '/organizer' : '/');
  };

  return (
    <section style={{ maxWidth: 400 }}>
      <h2>Entrar</h2>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <label>
          E-mail
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ display: 'block', width: '100%', padding: 6 }}
          />
        </label>
        <label>
          Senha
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{ display: 'block', width: '100%', padding: 6 }}
          />
        </label>
        <button type="submit">Entrar</button>
      </form>
    </section>
  );
}
