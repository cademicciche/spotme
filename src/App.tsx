import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/features/auth/AuthContext';
import { RequireRole, RootRedirect } from '@/features/auth/AuthGuards';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterTrainerPage,
  ResetPasswordPage,
  TrainerOnboardingPage,
} from '@/features/auth/AuthPages';
import { InviteAcceptPage } from '@/features/invitations/InviteAcceptPage';
import { TrainerLayout } from '@/layouts/TrainerLayout';
import { ClientLayout } from '@/layouts/ClientLayout';
import { TrainerDashboardPage } from '@/features/clients/TrainerDashboardPage';
import { TrainerClientsPage } from '@/features/clients/TrainerClientsPage';
import { TrainerClientDetailPage } from '@/features/clients/TrainerClientDetailPage';
import { TrainerPlansPage } from '@/features/plans/TrainerPlansPage';
import { PlanBuilderPage } from '@/features/plans/PlanBuilderPage';
import { ExerciseLibraryPage } from '@/features/exercises/ExerciseLibraryPage';
import { TrainerCalendarPage } from '@/features/scheduling/TrainerCalendarPage';
import { TrainerAnalyticsPage } from '@/features/analytics/TrainerAnalyticsPage';
import { ClientHomePage } from '@/features/workouts/ClientHomePage';
import { ClientWorkoutsPage } from '@/features/workouts/ClientWorkoutsPage';
import { WorkoutLoggerPage } from '@/features/workouts/WorkoutLoggerPage';
import { ClientWorkoutDetailPage } from '@/features/workouts/ClientWorkoutDetailPage';
import { ClientCalendarPage } from '@/features/scheduling/ClientCalendarPage';
import { ClientProgressPage } from '@/features/analytics/ClientProgressPage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { SettingsAndProfilePage } from '@/pages/SettingsAndProfilePage';
import { ThemeProvider } from '@/hooks/useTheme';
import { DeviceModeProvider, useDeviceMode } from '@/hooks/useDeviceMode';
import { PwaInstallProvider } from '@/hooks/usePwaInstall';
import { PrelineScript } from '@/components/PrelineScript';

function AppToaster() {
  const { isMobile } = useDeviceMode();
  return (
    <Toaster
      richColors
      position={isMobile ? 'top-center' : 'top-right'}
      offset={isMobile ? 16 : undefined}
    />
  );
}

export function App() {
  return (
    <DeviceModeProvider>
      <PwaInstallProvider>
        <ThemeProvider>
          <AuthProvider>
            <BrowserRouter>
              <PrelineScript />
              <Routes>
                {/* Public auth & invitation routes */}
                <Route path="/" element={<RootRedirect />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterTrainerPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/invite/:token" element={<InviteAcceptPage />} />

                {/* Trainer protected routes */}
                <Route element={<RequireRole role="trainer" />}>
                  <Route path="/trainer/onboarding" element={<TrainerOnboardingPage />} />
                  <Route path="/trainer" element={<TrainerLayout />}>
                    <Route index element={<TrainerDashboardPage />} />
                    <Route path="clients" element={<TrainerClientsPage />} />
                    <Route path="clients/:clientId" element={<TrainerClientDetailPage />} />
                    <Route path="plans" element={<TrainerPlansPage />} />
                    <Route path="plans/new" element={<PlanBuilderPage />} />
                    <Route path="plans/:planId" element={<PlanBuilderPage />} />
                    <Route path="workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
                    <Route path="exercises" element={<ExerciseLibraryPage />} />
                    <Route path="calendar" element={<TrainerCalendarPage />} />
                    <Route path="analytics" element={<TrainerAnalyticsPage />} />
                    <Route path="notifications" element={<NotificationsPage />} />
                    <Route path="settings" element={<SettingsAndProfilePage />} />
                  </Route>
                </Route>

                {/* Client protected routes */}
                <Route element={<RequireRole role="client" />}>
                  <Route path="/client" element={<ClientLayout />}>
                    <Route index element={<ClientHomePage />} />
                    <Route path="workouts" element={<ClientWorkoutsPage />} />
                    <Route path="workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
                    <Route path="workouts/history/:sessionId" element={<ClientWorkoutDetailPage />} />
                    <Route path="calendar" element={<ClientCalendarPage />} />
                    <Route path="progress" element={<ClientProgressPage />} />
                    <Route path="notifications" element={<NotificationsPage />} />
                    <Route path="profile" element={<SettingsAndProfilePage />} />
                  </Route>
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
            <AppToaster />
          </AuthProvider>
        </ThemeProvider>
      </PwaInstallProvider>
    </DeviceModeProvider>
  );
}

export default App;
