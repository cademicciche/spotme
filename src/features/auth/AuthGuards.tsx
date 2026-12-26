import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { BrandLogo } from '@/components/BrandLogo';
import { useAuth } from '@/features/auth/AuthContext';
import type { UserRole } from '@/types/database';

export function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-6">
      <BrandLogo variant="icon" size="xl" className="animate-pulse shadow-md" />
      <p className="text-sm font-medium text-muted-foreground">Loading SpotMe...</p>
    </div>
  );
}

export function RequireRole({ role }: { role: UserRole }) {
  const { user, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullScreenLoader />;
  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }
  if (!profile) return <FullScreenLoader />;

  if (profile.role !== role) {
    return <Navigate to={profile.role === 'trainer' ? '/trainer' : '/client'} replace />;
  }

  if (
    role === 'trainer' &&
    !profile.onboarding_completed &&
    location.pathname !== '/trainer/onboarding'
  ) {
    return <Navigate to="/trainer/onboarding" replace />;
  }

  return <Outlet />;
}

export function RootRedirect() {
  const { user, profile, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (!profile) return <FullScreenLoader />;
  if (profile.role === 'trainer') {
    return (
      <Navigate
        to={profile.onboarding_completed ? '/trainer' : '/trainer/onboarding'}
        replace
      />
    );
  }
  return <Navigate to="/client" replace />;
}
