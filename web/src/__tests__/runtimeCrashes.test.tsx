import React from 'react';
import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BugDetailPage, RunDetailPage, SuitesPage } from '../App';
import { useAgentMotion } from '../components/useAgentMotion';
import { TestDetailModal } from '../components/TestDetailModal';
import { OfficeView } from '../components/OfficeView';
import { ENGINE_THEMES } from '../components/OfficeCharacters';
import { Badge, Button, Icon, PageHeading } from '../views/shared';
import { SUPPORTED_AGENT_ENGINES, type OfficeAgent } from '../hooks/useTobiState';

function makeMinimalTobi(overrides?: Record<string, unknown>) {
  return {
    activeProjectId: 'custom-shop',
    auditScope: 'fullstack',
    agentDigest: null,
    downloadMasterBugReport: vi.fn(),
    copyBddToClipboard: vi.fn(),
    state: {
      project: {
        name: 'Shop App',
        url: 'http://localhost:3000',
        repoPath: '.',
        branch: 'main',
        environment: 'Local',
        lastAudit: 'now',
      },
      metrics: {
        passRate: '0%',
        totalRuns: 0,
        failedTests: 0,
        openBugs: 0,
        avgDuration: '0s',
        activeRun: '',
        totalTests: 0,
      },
      runs: [],
      bugs: [],
      specs: [],
      suites: [],
      officeAgents: [],
      journeyMap: { nodes: [], edges: [] },
      liveRun: {
        id: '',
        suite: '',
        target: 'http://localhost:3000',
        status: 'Idle',
        currentStep: 0,
        totalSteps: 0,
        elapsedTime: '0s',
        steps: [],
        telemetryLogs: [],
      },
    },
    ...(overrides || {}),
  } as unknown as Parameters<typeof RunDetailPage>[0]['tobi'];
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('runtime crash regressions', () => {
  it('RunDetailPage transitions from undefined run to defined run with empty tests without throwing', () => {
    const navigate = vi.fn();
    const emptyTobi = makeMinimalTobi();
    const { rerender } = render(<RunDetailPage navigate={navigate} tobi={emptyTobi} />);
    expect(screen.getByText('Sin runs registrados')).toBeInTheDocument();

    const withEmptyTestsRun = makeMinimalTobi({
      state: {
        ...emptyTobi.state,
        runs: [
          {
            id: '#RUN-EMPTY',
            suite: 'Empty Suite',
            branch: 'main',
            status: 'Completed',
            total: 0,
            passed: 0,
            failed: 0,
            skipped: 0,
            duration: '0s',
            date: '2026-12-22',
            commit: 'abc',
            tests: [],
          },
        ],
      },
    });
    rerender(<RunDetailPage navigate={navigate} tobi={withEmptyTestsRun} />);
    expect(screen.getByText('Run #RUN-EMPTY')).toBeInTheDocument();
  });

  it('SuitesPage renders without throwing when runs is empty', () => {
    const navigate = vi.fn();
    const tobi = makeMinimalTobi({
      state: {
        ...makeMinimalTobi().state,
        runs: [],
        suites: [
          {
            name: 'Suite Alpha',
            specFile: 'alpha.spec.ts',
            testsCount: 0,
            passRate: '0%',
            duration: '0s',
            status: 'Skipped',
            description: 'Alpha',
          },
        ],
      },
    });
    render(<SuitesPage navigate={navigate} tobi={tobi} />);
    expect(screen.getByText('Suites')).toBeInTheDocument();
  });

  it('BugDetailPage renders empty state when bugs is empty', () => {
    const navigate = vi.fn();
    render(<BugDetailPage navigate={navigate} tobi={makeMinimalTobi()} />);
    expect(screen.getByText('Sin bugs registrados')).toBeInTheDocument();
  });

  it('useAgentMotion handles dynamically added and removed agents without throwing', () => {
    const baseAgent: OfficeAgent = {
      id: 'orchestrator',
      initials: 'OR',
      name: 'Antigravity',
      role: 'Lead',
      employment: 'Desk',
      status: 'working',
      activity: 'desk',
      bubble: 'hi',
      idleBubble: 'idle',
      task: 'task',
      mcp: 'mcp',
      tone: 'agent',
      run: '#RUN-1',
    };
    const extraAgent: OfficeAgent = { ...baseAgent, id: 'dynamic-agent-2', name: 'Dynamic' };

    const { rerender } = renderHook(
      ({ list }: { list: OfficeAgent[] }) => useAgentMotion(list, false, false),
      { initialProps: { list: [baseAgent] } },
    );

    expect(() => rerender({ list: [baseAgent, extraAgent] })).not.toThrow();
    expect(() => rerender({ list: [extraAgent] })).not.toThrow();
    expect(() => rerender({ list: [] })).not.toThrow();
  });

  it('TestDetailModal copies the active custom projectSlug in the MCP heal command', () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    render(
      <TestDetailModal
        projectSlug="custom-shop"
        onClose={vi.fn()}
        test={{
          name: 'TC-SEL-1: checkout button',
          spec: 'custom-shop.spec.ts',
          status: 'Failed',
          duration: '1.2s',
          steps: [
            {
              step: 1,
              action: 'Click',
              target: "page.locator('.old-btn')",
              status: 'Failed',
              duration: '1.0s',
              actual: "TimeoutError: waiting for locator('.old-btn')",
            },
          ],
        }}
      />,
    );

    const healTab = screen.getByRole('button', { name: /auto-heal/i });
    fireEvent.click(healTab);
    const mcpCopyBtn = screen.getByRole('button', { name: /copiar mcp tobitests_heal_selectors/i });
    fireEvent.click(mcpCopyBtn);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain('{"project":"custom-shop","apply":true}');
  });

  it('TestDetailModal renders derived custom project name instead of hardcoded VetConnect', () => {
    render(
      <TestDetailModal
        projectSlug="custom-shop"
        projectUrl="http://localhost:4100"
        onClose={vi.fn()}
        test={{
          name: 'TC-HOME-1: renders catalog',
          spec: 'custom-shop.spec.ts',
          status: 'Passed',
          duration: '0.4s',
          steps: [],
        }}
      />,
    );

    expect(screen.getByText(/Shop · http:\/\/localhost:4100 · custom-shop\.spec\.ts/)).toBeInTheDocument();
    expect(screen.queryByText(/VetConnect/i)).not.toBeInTheDocument();
  });

  it('OfficeView clears pending simulation timeouts on unmount without throwing', () => {
    vi.useFakeTimers();
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout');
    const setAllAgentsMode = vi.fn();
    const toggleAgentStatus = vi.fn();
    const agent: OfficeAgent = {
      id: 'orchestrator',
      initials: 'OR',
      name: 'Antigravity',
      role: 'Lead',
      employment: 'Desk',
      status: 'working',
      activity: 'desk',
      bubble: 'hi',
      idleBubble: 'idle',
      task: 'task',
      mcp: 'mcp',
      tone: 'agent',
      run: '#RUN-1',
    };
    const tobi = makeMinimalTobi({
      setAllAgentsMode,
      toggleAgentStatus,
      antigravityLive: null,
      state: {
        ...makeMinimalTobi().state,
        officeAgents: [agent],
      },
    });

    const { unmount } = render(
      <OfficeView
        navigate={vi.fn()}
        tobi={tobi}
        Badge={Badge}
        Button={Button}
        Icon={Icon}
        PageHeading={PageHeading}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /simular flujo e2e completo/i }));
    clearTimeoutSpy.mockClear();

    unmount();

    expect(clearTimeoutSpy).toHaveBeenCalled();
    expect(() => vi.runAllTimers()).not.toThrow();
  });

  it('ENGINE_THEMES badges match SUPPORTED_AGENT_ENGINES for every engine', () => {
    for (const [id, cfg] of Object.entries(SUPPORTED_AGENT_ENGINES)) {
      expect(ENGINE_THEMES[id]).toBeDefined();
      expect(ENGINE_THEMES[id].badge).toBe(cfg.badge);
    }
  });

  it('OfficeView includes SUBAGENT logs under the Subagentes filter', () => {
    const toggleAgentStatus = vi.fn();
    const subagent: OfficeAgent = {
      id: 'explorer',
      initials: 'EX',
      name: 'Explorer QA',
      role: 'Explorer',
      employment: 'Desk',
      status: 'working',
      activity: 'desk',
      bubble: 'hi',
      idleBubble: 'idle',
      task: 'task',
      mcp: 'mcp',
      tone: 'agent',
      run: '#RUN-1',
    };
    const tobi = makeMinimalTobi({
      toggleAgentStatus,
      setAllAgentsMode: vi.fn(),
      antigravityLive: null,
      state: {
        ...makeMinimalTobi().state,
        officeAgents: [subagent],
      },
    });

    render(
      <OfficeView
        navigate={vi.fn()}
        tobi={tobi}
        Badge={Badge}
        Button={Button}
        Icon={Icon}
        PageHeading={PageHeading}
      />,
    );

    const pauseBtns = screen.getAllByRole('button', { name: /mandar a descansar/i });
    fireEvent.click(pauseBtns[pauseBtns.length - 1]);
    fireEvent.click(screen.getByTestId('office-filter-subagent'));
    expect(screen.getByTestId('office-feed')).toHaveTextContent('[SUBAGENT]');
  });
});
