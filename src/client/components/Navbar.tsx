import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '12px 24px',
        borderBottom: '1px solid #ddd',
        marginBottom: 24,
        backgroundColor: '#fafafa'
      }}
    >
      <nav style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
        <Link to="/" style={{ fontWeight: 700, fontSize: 18, textDecoration: 'none', color: '#111' }}>
          Catraca
        </Link>
        <Link to="/">Vitrine</Link>
        {user?.role === 'participant' && <Link to="/my-tickets">Meus ingressos</Link>}
        {user?.role === 'organizer' && <Link to="/organizer">Área do Organizador</Link>}
      </nav>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        {user ? (
          <>
            <span>
              {user.name} ({user.role === 'organizer' ? 'Organizador' : 'Participante'})
            </span>
            <button type="button" onClick={handleLogout}>
              Sair
            </button>
          </>
        ) : (
          <>
            <Link to="/login">Entrar</Link>
            <Link to="/register">Criar conta</Link>
          </>
        )}
      </div>
    </header>
  );
}
