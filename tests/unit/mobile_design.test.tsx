import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { detectMobileUserAgent } from '@/lib/device';
import { DeviceModeProvider } from '@/hooks/useDeviceMode';
import { ThemeProvider } from '@/hooks/useTheme';
import { TrainerLayout } from '@/layouts/TrainerLayout';
import { ClientLayout } from '@/layouts/ClientLayout';
import { CalendarGrid, type CalendarEventItem } from '@/features/scheduling/CalendarGrid';
import { WorkoutLoggerPage } from '@/features/workouts/WorkoutLoggerPage';
import { ClientHomePage } from '@/features/workouts/ClientHomePage';
import {
  useAppointmentsStore,
  useNotificationsStore,
  usePlanAssignmentsStore,
  useTrainerClientsStore,
  useWorkoutFeedbackStore,
  useWorkoutSessionsStore,
} from '@/stores';
import type { Profile, TrainerClient, WorkoutSession } from '@/types/database';

const mockTrainerProfile: Profile = {
  id: 'trainer-1',
  role: 'trainer',
  email: 'alex@spotme.app',
  full_name: 'Alex Coach',
  avatar_url: null,
  bio: '',
  goals: '',
  timezone: 'America/New_York',
  preferred_unit: 'lb',
  height_cm: null,
  onboarding_completed: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const mockClientProfile: Profile = {
  id: 'client-1',
  role: 'client',
  email: 'jordan@spotme.app',
  full_name: 'Jordan Rivera',
  avatar_url: null,
  bio: '',
  goals: 'Deadlift 315 lb',
  timezone: 'America/New_York',
  preferred_unit: 'lb',
  height_cm: null,
  onboarding_completed: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

let currentAuthProfile: Profile = mockTrainerProfile;

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({
    profile: currentAuthProfile,
    signOut: vi.fn().mockResolvedValue(undefined),
  }),
}));

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

beforeEach(() => {
  localStorage.setItem('spotme_theme', 'light');
  currentAuthProfile = mockTrainerProfile;
  const rel1: TrainerClient = {
    id: 'rel-1',
    trainer_id: 'trainer-1',
    client_id: 'client-1',
    status: 'active',
    started_at: '2026-01-01T00:00:00Z',
    ended_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    client: mockClientProfile,
  };

  useTrainerClientsStore.setState({
    byId: { 'rel-1': rel1 },
    idsByTrainerId: { 'trainer-1': ['rel-1'] },
    activeCountByTrainerId: { 'trainer-1': 1 },
    fetchByTrainer: vi.fn().mockResolvedValue([rel1]),
  });

  useNotificationsStore.setState({
    unreadCount: 3,
    fetchUnreadCount: vi.fn().mockResolvedValue(3),
  });
});

afterEach(() => {
  delete document.documentElement.dataset.device;
});

describe('detectMobileUserAgent', () => {
  it('returns true for mobile phone user agents (iOS and Android phones)', () => {
    const mobilePhoneUAs = [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.6422.80 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.6422.113 Mobile Safari/537.36',
      'Mozilla/5.0 (Android 14; Mobile; rv:126.0) Gecko/126.0 Firefox/126.0',
      'Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/24.0 Chrome/117.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1',
    ];

    for (const ua of mobilePhoneUAs) {
      expect(detectMobileUserAgent(ua), `Expected mobile for: ${ua}`).toBe(true);
    }
  });

  it('returns false for desktop user agents', () => {
    const desktopUAs = [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36 Edg/125.0.0.0',
      'Mozilla/5.0 (X11; Linux x86_64; rv:126.0) Gecko/20100101 Firefox/126.0',
    ];

    for (const ua of desktopUAs) {
      expect(detectMobileUserAgent(ua, false), `Expected desktop for: ${ua}`).toBe(false);
    }
  });

  it('returns false for tablet user agents (iPad, Android tablets, Kindle/Silk)', () => {
    const tabletUAs = [
      'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
      'Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.6422.113 Safari/537.36',
      'Mozilla/5.0 (Linux; Android 11; KFRASWI) AppleWebKit/537.36 (KHTML, like Gecko) Silk/120.2.1 like Chrome/120.0.6099.230 Safari/537.36',
    ];

    for (const ua of tabletUAs) {
      expect(detectMobileUserAgent(ua, false), `Expected non-mobile for tablet: ${ua}`).toBe(false);
    }
  });

  it('respects User-Agent Client Hints mobile flag when UA is reduced', () => {
    expect(detectMobileUserAgent('Mozilla/5.0 (Linux; K)', true)).toBe(true);
    expect(detectMobileUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', true)).toBe(
      false
    );
  });
});

describe('Mobile vs Desktop/Tablet redesigned layouts', () => {
  it('renders TrainerLayout mobile bottom tabs, animated brand header, and More bottom sheet on mobile', async () => {
    const user = userEvent.setup();
    render(
      <DeviceModeProvider forceMobile={true}>
        <ThemeProvider>
          <MemoryRouter initialEntries={['/trainer']}>
            <Routes>
              <Route path="/trainer" element={<TrainerLayout />}>
                <Route index element={<div>Trainer Dashboard Body</div>} />
                <Route path="exercises" element={<div>Exercises Body</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </ThemeProvider>
      </DeviceModeProvider>
    );

    expect(document.documentElement.dataset.device).toBe('mobile');
    expect(screen.getByRole('link', { name: 'SpotMe Trainer Home' })).toHaveTextContent('SpotMe');
    expect(
      screen.getByRole('navigation', { name: 'Mobile trainer navigation' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Trainer navigation' })).not.toBeInTheDocument();

    // Quick search button works on mobile
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(screen.getByRole('dialog', { name: 'Quick search' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close search' }));

    // Open the "More" bottom sheet and verify secondary routes + Invite action
    await user.click(screen.getByRole('button', { name: /more/i }));
    expect(screen.getByText('Coaching Menu')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /exercise library/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /analytics/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /settings/i })).toBeInTheDocument();
  });

  it('shows the conditional Client selector bar in TrainerLayout on mobile when scoped to a client', () => {
    render(
      <DeviceModeProvider forceMobile={true}>
        <ThemeProvider>
          <MemoryRouter initialEntries={['/trainer?clientId=client-1']}>
            <Routes>
              <Route path="/trainer" element={<TrainerLayout />}>
                <Route index element={<div>Client Scoped Home</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </ThemeProvider>
      </DeviceModeProvider>
    );

    expect(screen.getByRole('button', { name: 'Select client' })).toHaveTextContent(
      'Jordan Rivera'
    );
    expect(screen.getByRole('button', { name: 'Select client view' })).toHaveTextContent(
      'Dashboard'
    );
  });

  it('keeps the redesigned desktop/tablet sidebar layout in TrainerLayout when not on mobile', () => {
    render(
      <DeviceModeProvider forceMobile={false}>
        <ThemeProvider>
          <MemoryRouter initialEntries={['/trainer']}>
            <Routes>
              <Route path="/trainer" element={<TrainerLayout />}>
                <Route index element={<div>Trainer Dashboard Body</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </ThemeProvider>
      </DeviceModeProvider>
    );

    expect(document.documentElement.dataset.device).toBe('desktop');
    expect(screen.getByRole('navigation', { name: 'Trainer navigation' })).toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: 'Mobile trainer navigation' })
    ).not.toBeInTheDocument();
  });

  it('hides bottom tab navigation during active workout logging on mobile in ClientLayout', () => {
    render(
      <DeviceModeProvider forceMobile={true}>
        <ThemeProvider>
          <MemoryRouter initialEntries={['/client/workouts/log/session-123']}>
            <Routes>
              <Route path="/client" element={<ClientLayout />}>
                <Route path="workouts/log/:sessionId" element={<div>Active Workout Logger</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </ThemeProvider>
      </DeviceModeProvider>
    );

    expect(screen.getByText('Active Workout Logger')).toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: 'Mobile client navigation' })
    ).not.toBeInTheDocument();
  });

  it('renders mobile week strip and day agenda in CalendarGrid on mobile', async () => {
    const user = userEvent.setup();
    const anchor = new Date(2026, 11, 26);
    const onAnchorChange = vi.fn();
    const onSelectEvent = vi.fn();
    const events: CalendarEventItem[] = [
      {
        id: 'appt-1',
        kind: 'appointment',
        title: '1-on-1 Session • Jordan',
        subtitle: 'Downtown Studio',
        dateKey: '2026-12-26',
        timeLabel: '9:00 AM',
        status: 'scheduled',
      },
    ];

    render(
      <DeviceModeProvider forceMobile={true}>
        <CalendarGrid
          view="week"
          onViewChange={vi.fn()}
          anchorDate={anchor}
          onAnchorChange={onAnchorChange}
          timezone="America/New_York"
          events={events}
          onSelectEvent={onSelectEvent}
        />
      </DeviceModeProvider>
    );

    const eventBtn = screen.getByRole('button', { name: /1-on-1 Session • Jordan/i });
    expect(eventBtn).toBeInTheDocument();
    await user.click(eventBtn);
    expect(onSelectEvent).toHaveBeenCalledWith(events[0]);
  });

  it('renders oversized segmented athletic mobile home screen in ClientHomePage on mobile', async () => {
    const user = userEvent.setup();
    useWorkoutSessionsStore.setState({
      fetchByClient: vi.fn().mockResolvedValue([]),
      fetchRecentPrSets: vi.fn().mockResolvedValue([]),
      recentPrSets: [],
    });
    usePlanAssignmentsStore.setState({
      fetchByClient: vi.fn().mockResolvedValue([]),
    });
    useAppointmentsStore.setState({
      fetchByClient: vi.fn().mockResolvedValue([]),
    });
    useWorkoutFeedbackStore.setState({
      fetchByClient: vi.fn().mockResolvedValue([]),
    });

    render(
      <DeviceModeProvider forceMobile={true}>
        <MemoryRouter>
          <ClientHomePage />
        </MemoryRouter>
      </DeviceModeProvider>
    );

    const tablist = screen.getByRole('tablist', { name: 'Client home views' });
    expect(tablist).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Today' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText(/Days Since Last Workout/i)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Schedule' }));
    expect(screen.getByRole('heading', { name: 'Calendar' })).toBeInTheDocument();
  });

  it('renders Fitbod-inspired framed hero timer, timeline exercises, and circular finish FAB in WorkoutLoggerPage on mobile', () => {
    currentAuthProfile = mockClientProfile;
    const mockSession: WorkoutSession = {
      id: 'sess-mobile-1',
      client_id: 'client-1',
      trainer_id: 'trainer-1',
      plan_assignment_id: null,
      plan_day_id: null,
      title: 'Upper Body Strength',
      scheduled_date: '2026-12-26',
      status: 'in_progress',
      started_at: new Date(Date.now() - 202_000).toISOString(),
      completed_at: null,
      duration_seconds: null,
      total_volume_kg: 0,
      total_working_sets: 0,
      total_reps: 0,
      client_notes: '',
      created_at: '2026-12-26T10:00:00Z',
      updated_at: '2026-12-26T10:00:00Z',
      workout_exercises: [
        {
          id: 'we-1',
          workout_session_id: 'sess-mobile-1',
          exercise_id: 'ex-1',
          exercise_name: 'Barbell Bench Press',
          measurement_type: 'weight_reps',
          sort_order: 0,
          superset_group: null,
          prescribed_sets: 4,
          prescribed_rep_min: 5,
          prescribed_rep_max: 5,
          prescribed_weight_kg: 80,
          prescribed_duration_sec: null,
          prescribed_distance_m: null,
          prescribed_rest_seconds: 90,
          prescribed_tempo: null,
          prescribed_notes: '',
          is_skipped: false,
          created_at: '2026-12-26T10:00:00Z',
          workout_sets: [
            {
              id: 'ws-1',
              workout_exercise_id: 'we-1',
              set_number: 1,
              set_type: 'working',
              prescribed_reps: '5',
              prescribed_weight_kg: 80,
              prescribed_duration_sec: null,
              prescribed_distance_m: null,
              actual_reps: null,
              actual_weight_kg: null,
              actual_duration_sec: null,
              actual_distance_m: null,
              rpe: null,
              rir: null,
              is_completed: false,
              is_pr: false,
              completed_at: null,
              created_at: '2026-12-26T10:00:00Z',
              updated_at: '2026-12-26T10:00:00Z',
            },
          ],
        },
      ],
    };

    useWorkoutSessionsStore.setState({
      byId: { 'sess-mobile-1': mockSession },
      fetchSessionById: vi.fn().mockResolvedValue(mockSession),
      fetchPreviousExercisePerformance: vi.fn().mockResolvedValue({}),
    });

    render(
      <DeviceModeProvider forceMobile={true}>
        <MemoryRouter initialEntries={['/client/workouts/log/sess-mobile-1']}>
          <Routes>
            <Route path="/client/workouts/log/:sessionId" element={<WorkoutLoggerPage />} />
          </Routes>
        </MemoryRouter>
      </DeviceModeProvider>
    );

    expect(screen.getByLabelText('Elapsed workout timer')).toBeInTheDocument();
    expect(screen.getByText('1 exercise')).toBeInTheDocument();
    expect(screen.getByText('Barbell Bench Press')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finish workout' })).toBeInTheDocument();
  });
});
