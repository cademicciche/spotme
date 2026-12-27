import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TopbarBreadcrumbSelector } from '@/components/dashboard/TopbarBreadcrumbSelector';
import { DashboardRightPanel } from '@/components/dashboard/DashboardRightPanel';
import { ThemeProvider } from '@/hooks/useTheme';
import { TrainerLayout } from '@/layouts/TrainerLayout';
import { ClientLayout } from '@/layouts/ClientLayout';
import { useNotificationsStore, useTrainerClientsStore } from '@/stores';
import type { Profile, TrainerClient } from '@/types/database';

const mockTrainerProfile: Profile = {
  id: 'trainer-1',
  role: 'trainer',
  email: 'coach@spotme.fit',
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
  email: 'jordan@spotme.fit',
  full_name: 'Jordan Rivera',
  avatar_url: null,
  bio: '',
  goals: 'Deadlift 315 lb and train 4x weekly',
  timezone: 'America/New_York',
  preferred_unit: 'lb',
  height_cm: null,
  onboarding_completed: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const mockSecondClient: Profile = {
  ...mockClientProfile,
  id: 'client-2',
  email: 'sam@spotme.fit',
  full_name: 'Sam Patel',
  goals: 'Run a sub-25 minute 5K',
};

let currentAuthProfile: Profile = mockTrainerProfile;

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({
    profile: currentAuthProfile,
    signOut: vi.fn().mockResolvedValue(undefined),
  }),
}));

describe('Dashboard redesign UI components', () => {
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
    const rel2: TrainerClient = {
      id: 'rel-2',
      trainer_id: 'trainer-1',
      client_id: 'client-2',
      status: 'active',
      started_at: '2026-01-02T00:00:00Z',
      ended_at: null,
      created_at: '2026-01-02T00:00:00Z',
      updated_at: '2026-01-02T00:00:00Z',
      client: mockSecondClient,
    };

    useTrainerClientsStore.setState({
      byId: { 'rel-1': rel1, 'rel-2': rel2 },
      idsByTrainerId: { 'trainer-1': ['rel-1', 'rel-2'] },
      activeCountByTrainerId: { 'trainer-1': 2 },
      fetchByTrainer: vi.fn().mockResolvedValue([rel1, rel2]),
    });

    useNotificationsStore.setState({
      unreadCount: 0,
      fetchUnreadCount: vi.fn().mockResolvedValue(0),
    });
  });

  it('opens TopbarBreadcrumbSelector as a Clients selector and supports actions', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onInvite = vi.fn();

    render(
      <TopbarBreadcrumbSelector
        heading="Clients"
        ariaLabel="Select client"
        showMonogram
        activeOption={{ id: 'client-1', label: 'Jordan Rivera' }}
        options={[
          { id: 'client-1', label: 'Jordan Rivera' },
          { id: 'client-2', label: 'Sam Patel' },
        ]}
        onSelect={onSelect}
        actions={[{ id: 'invite', label: 'Invite client', icon: <span>+</span>, onSelect: onInvite }]}
      />
    );

    const trigger = screen.getByRole('button', { name: 'Select client' });
    await user.click(trigger);

    expect(screen.getByText('Clients (2)')).toBeVisible();
    expect(screen.getByRole('option', { name: /Jordan Rivera/i })).toHaveAttribute(
      'aria-selected',
      'true'
    );

    await user.click(screen.getByRole('option', { name: /Sam Patel/i }));
    expect(onSelect).toHaveBeenCalledWith('client-2');

    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: /Invite client/i }));
    expect(onInvite).toHaveBeenCalledTimes(1);
  });

  it('renders Calendar and Current Goals inside DashboardRightPanel', () => {
    render(
      <MemoryRouter>
        <DashboardRightPanel
          timezone="America/New_York"
          events={[
            {
              id: 'ev-1',
              kind: 'appointment',
              title: 'Strength Check-in',
              subtitle: 'Jordan Rivera',
              dateKey: '2026-12-28',
              timeLabel: '10:00 AM',
              avatarName: 'Jordan Rivera',
              to: '/trainer/calendar',
            },
          ]}
          calendarLinkTo="/trainer/calendar"
          goalScore={76}
          goalTrendLabel="+12%"
          statedGoalText="Deadlift 315 lb and train 4x weekly"
          goalsLinkTo="/trainer/clients/client-1"
          goalItems={[
            {
              id: 'g-1',
              label: 'Weekly workouts (7d)',
              value: '3 / 3 completed',
              level: 3,
              statusLabel: 'Good',
            },
          ]}
        />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Calendar' })).toBeVisible();
    expect(screen.getByText('Strength Check-in')).toBeVisible();
    expect(screen.getByRole('link', { name: /View all/i })).toHaveAttribute(
      'href',
      '/trainer/calendar'
    );
    expect(screen.getByRole('heading', { name: 'Current goals' })).toBeVisible();
    expect(screen.getByText('76%')).toBeVisible();
    expect(screen.getByText('Deadlift 315 lb and train 4x weekly')).toBeVisible();
    expect(screen.getByText('3 / 3 completed')).toBeVisible();
  });

  it('hides the topbar Client selector on general Trainer dashboard and shows it for a specific client', async () => {
    const user = userEvent.setup();

    // 1. General trainer dashboard (/trainer) -> no Client selector in top bar
    const { unmount } = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/trainer']}>
          <Routes>
            <Route path="/trainer" element={<TrainerLayout />}>
              <Route index element={<div>Studio Home</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    );

    expect(screen.getByText('Studio Home')).toBeVisible();
    expect(screen.getByRole('link', { name: 'SpotMe Trainer Home' })).toHaveTextContent('SpotMe');
    const trainerLogoSvg = screen.getByRole('img', { name: 'SpotMe icon' });
    expect(trainerLogoSvg.querySelector('g.spotme-barbell-drop')).toBeInTheDocument();
    expect(trainerLogoSvg.querySelector('path.spotme-smile-draw')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Select client' })).not.toBeInTheDocument();
    unmount();

    // 2. Client-specific trainer dashboard (/trainer?clientId=client-1) -> shows Client selector
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/trainer?clientId=client-1']}>
          <Routes>
            <Route path="/trainer" element={<TrainerLayout />}>
              <Route index element={<div>Client Scoped Home</div>} />
              <Route path="clients/:clientId" element={<div>Client Detail</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    );

    const clientTrigger = screen.getByRole('button', { name: 'Select client' });
    expect(clientTrigger).toHaveTextContent('Jordan Rivera');

    await user.click(clientTrigger);
    expect(screen.getByText('Clients (2)')).toBeVisible();
    expect(screen.getByRole('option', { name: /Sam Patel/i })).toBeVisible();
  });

  it('never displays a Client selector on ClientLayout', () => {
    currentAuthProfile = mockClientProfile;
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/client']}>
          <Routes>
            <Route path="/client" element={<ClientLayout />}>
              <Route index element={<div>Client Home</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    );

    expect(screen.getByText('Client Home')).toBeVisible();
    expect(screen.getByRole('link', { name: 'SpotMe Client Home' })).toHaveTextContent('SpotMe');
    const clientLogoSvg = screen.getByRole('img', { name: 'SpotMe icon' });
    expect(clientLogoSvg.querySelector('g.spotme-barbell-drop')).toBeInTheDocument();
    expect(clientLogoSvg.querySelector('path.spotme-smile-draw')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Select client' })).not.toBeInTheDocument();
  });
});
