import React from 'react';
import { useAuth } from '../context/AuthContext';

export function OrganizerGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <p>Carregando...</p>;
  }

  if (!user || user.role !== 'organizer') {
    return (
      <section>
        <h2>Acesso restrito</h2>
        <p>Você não tem permissão para acessar a área de organizador.</p>
      </section>
    );
  }

  return <>{children}</>;
}
