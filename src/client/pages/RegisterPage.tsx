import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, type User } from '../api';
import { useAuth } from '../context/AuthContext';

export function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const { refreshUser } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const res = await apiFetch<{ user?: User; error?: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password })
    });
    if (!res.ok) {
      setError(
        res.status === 409
          ? 'E-mail já cadastrado.'
          : 'Dados inválidos. Informe nome, e-mail válido e senha com pelo menos 6 caracteres.'
      );
      return;
    }
    await refreshUser();
    navigate('/');
  };

  return (
    <section style={{ maxWidth: 400 }}>
      <h2>Criar conta de participante</h2>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <label>
          Nome
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ display: 'block', width: '100%', padding: 6 }}
          />
        </label>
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
          Senha (mín. 6 caracteres)
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{ display: 'block', width: '100%', padding: 6 }}
          />
        </label>
        <button type="submit">Criar conta</button>
      </form>
    </section>
  );
}
