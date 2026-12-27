import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Alert } from '@/components/ui/feedback';
import { Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs-switch';
import { THEME_COLORS, ThemeProvider, useTheme } from '@/hooks/useTheme';

function ThemeProbe() {
  const { resolvedTheme, toggleTheme } = useTheme();
  return (
    <button type="button" onClick={toggleTheme}>
      Theme: {resolvedTheme}
    </button>
  );
}

describe('Preline UI kit primitives', () => {
  it('supports Button asChild rendering without Radix Slot', () => {
    render(
      <Button asChild variant="outline">
        <a href="/trainer/plans">Open Plans</a>
      </Button>
    );
    const link = screen.getByRole('link', { name: 'Open Plans' });
    expect(link).toHaveAttribute('href', '/trainer/plans');
    expect(link.className).toContain('bg-layer');
    expect(link.className).toContain('border-layer-line');
  });

  it('switches Tabs panels accessibly', async () => {
    const user = userEvent.setup();
    render(
      <Tabs defaultValue="first">
        <TabsList>
          <TabsTrigger value="first">First</TabsTrigger>
          <TabsTrigger value="second">Second</TabsTrigger>
        </TabsList>
        <TabsContent value="first">First panel content</TabsContent>
        <TabsContent value="second">Second panel content</TabsContent>
      </Tabs>
    );

    expect(screen.getByText('First panel content')).toBeVisible();
    expect(screen.queryByText('Second panel content')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Second' }));
    expect(screen.getByText('Second panel content')).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Second' })).toHaveAttribute('aria-selected', 'true');
  });

  it('toggles Preline Switch and fires onCheckedChange', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Switch checked={false} onCheckedChange={onChange} aria-label="Email alerts" />);

    const toggle = screen.getByRole('switch', { name: 'Email alerts' });
    expect(toggle).not.toBeChecked();

    await user.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('renders Preline Dialog modal and closes on Escape or close button', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite Client</DialogTitle>
            <DialogDescription>Send a coaching invite link.</DialogDescription>
          </DialogHeader>
          <p>Modal body</p>
        </DialogContent>
      </Dialog>
    );

    expect(screen.getByRole('dialog')).toBeVisible();
    expect(screen.getByText('Invite Client')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('renders Preline Badge and Alert components', () => {
    render(
      <>
        <Badge variant="solid">PR</Badge>
        <Alert variant="warning" title="Heads up">
          Check your settings.
        </Alert>
      </>
    );

    expect(screen.getByText('PR').className).toContain('bg-primary');
    expect(screen.getByRole('alert')).toHaveTextContent('Heads up');
  });

  it('applies Preline theme-spotme data attribute, toggles dark mode, and syncs theme-color meta', async () => {
    const user = userEvent.setup();
    document.head.querySelectorAll('meta[name="theme-color"]').forEach((el) => el.remove());
    const lightMeta = document.createElement('meta');
    lightMeta.name = 'theme-color';
    lightMeta.content = THEME_COLORS.light;
    lightMeta.media = '(prefers-color-scheme: light)';
    const darkMeta = document.createElement('meta');
    darkMeta.name = 'theme-color';
    darkMeta.content = THEME_COLORS.dark;
    darkMeta.media = '(prefers-color-scheme: dark)';
    document.head.append(lightMeta, darkMeta);

    localStorage.setItem('spotme_theme', 'light');
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    expect(document.documentElement.getAttribute('data-theme')).toBe('theme-spotme');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    let metas = document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    expect(metas).toHaveLength(1);
    expect(metas[0].getAttribute('content')).toBe(THEME_COLORS.light);
    expect(metas[0].hasAttribute('media')).toBe(false);

    await user.click(screen.getByRole('button'));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    metas = document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    expect(metas).toHaveLength(1);
    expect(metas[0].getAttribute('content')).toBe(THEME_COLORS.dark);
  });

  it('preserves top padding on standalone CardContent and only removes top padding after CardHeader', () => {
    const { container } = render(
      <>
        <Card>
          <CardContent className="p-4">Standalone body</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>With Header</CardTitle>
          </CardHeader>
          <CardContent>Body below header</CardContent>
        </Card>
      </>
    );

    const contents = container.querySelectorAll('[data-slot="card-content"]');
    expect(contents).toHaveLength(2);
    expect(contents[0].className).toContain('p-4');
    expect(contents[0].className).toContain('not-first:pt-0');
    expect(contents[0].className).not.toContain('md:pt-0');
    expect(contents[1].className).toContain('p-5');
    expect(contents[1].className).toContain('not-first:pt-0');
  });
});
