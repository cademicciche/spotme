import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { BrandLogo } from '@/components/BrandLogo';
import { useAuth } from '@/features/auth/AuthContext';
import type { UserRole } from '@/types/database';

export function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background-1 px-6">
      <BrandLogo variant="icon" size="xl" className="shadow-md" />
      <div className="flex items-center gap-2.5 text-sm font-medium text-muted-foreground-1">
        <span
          className="inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent text-primary"
          role="status"
          aria-label="loading"
        />
        <span>Loading SpotMe...</span>
      </div>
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
