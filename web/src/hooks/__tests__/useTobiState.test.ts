import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTobiState } from '../useTobiState';

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  url: string;
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  close() {
    this.closed = true;
  }
}

describe('useTobiState', () => {
  beforeEach(() => {
    FakeEventSource.instances = [];
    localStorage.clear();
    vi.stubGlobal('EventSource', FakeEventSource);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/projects')) {
          return new Response(JSON.stringify({ projects: [] }), { status: 200 });
        }
        if (url.startsWith('/api/agent/digest')) {
          return new Response(
            JSON.stringify({
              schemaVersion: '2.0.0',
              generatedAt: '2026-12-22T00:00:00Z',
              project: 'tobitests',
              url: 'http://localhost:5180',
              auditScope: 'fullstack',
              activeRun: '#RUN-1',
              summary: { passRate: '100%', totalTests: 1, passed: 1, failed: 0, skipped: 0, openBugs: 0 },
              failureBreakdown: { PRODUCT_BUG: 0, SELECTOR_FRAGILITY: 0, ENV_DRIFT: 0 },
              actionableBugs: [],
              untestedRoutes: [],
            }),
            { status: 200 },
          );
        }
        if (url.startsWith('/api/antigravity/live')) {
          return new Response(JSON.stringify({ blackboardState: 'idle', activeProject: 'tobitests' }), { status: 200 });
        }
        if (url.startsWith('/api/state')) {
          return new Response(
            JSON.stringify({
              project: { name: 'TobiTests', url: 'http://localhost:5180', repoPath: '.', branch: 'main', environment: 'Local', lastAudit: 'now' },
              metrics: { passRate: '100%', totalRuns: 1, failedTests: 0, openBugs: 0, avgDuration: '0.1s', activeRun: '#RUN-LIVE', totalTests: 1 },
              runs: [],
              bugs: [],
              specs: [],
              suites: [],
              officeAgents: [],
              journeyMap: { nodes: [], edges: [] },
              liveRun: { id: '#RUN-LIVE', status: 'Completed', telemetryLogs: [], steps: [], currentStep: 0, totalSteps: 0, elapsedTime: '0s', suite: 'S', target: 'http://localhost:5180' },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reopens EventSource on project switch and keeps EventSource open on onerror with one fallback poller', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useTobiState());
    expect(FakeEventSource.instances.length).toBe(1);
    expect(FakeEventSource.instances[0].url).toContain('project=tobitests');

    const firstEs = FakeEventSource.instances[0];
    act(() => {
      firstEs.onerror?.();
      firstEs.onerror?.();
    });
    expect(firstEs.closed).toBe(false);

    const fetchMock = vi.mocked(globalThis.fetch);
    const callsBefore = fetchMock.mock.calls.length;
    await act(async () => {
      vi.advanceTimersByTime(2600);
    });
    const statePollCalls = fetchMock.mock.calls
      .slice(callsBefore)
      .filter(([u]) => String(u).startsWith('/api/state?project='));
    expect(statePollCalls.length).toBe(1);

    act(() => {
      firstEs.onopen?.();
    });
    const afterOpen = fetchMock.mock.calls.length;
    await act(async () => {
      vi.advanceTimersByTime(2600);
    });
    const afterOpenPolls = fetchMock.mock.calls
      .slice(afterOpen)
      .filter(([u]) => String(u).startsWith('/api/state?project='));
    expect(afterOpenPolls.length).toBe(0);

    act(() => {
      result.current.switchProject('custom-alpha');
    });
    expect(firstEs.closed).toBe(true);
    expect(FakeEventSource.instances.at(-1)?.url).toContain('project=custom-alpha');
  });

  it('blocks live telemetry and SSE overwrites when __lockMock is true', async () => {
    localStorage.setItem('__lockMock', 'true');
    const { result } = renderHook(() => useTobiState());

    await act(async () => {
      FakeEventSource.instances[0].onmessage?.(
        new MessageEvent('message', {
          data: JSON.stringify({
            type: 'ANTIGRAVITY_LIVE',
            payload: { blackboardState: 'standup_meeting', activeProject: 'hacked' },
          }),
        }),
      );
      FakeEventSource.instances[0].onmessage?.(
        new MessageEvent('message', {
          data: JSON.stringify({
            type: 'UPDATE',
            project: 'tobitests',
            payload: {
              project: { name: 'OVERWRITTEN', url: 'http://evil', repoPath: '.', branch: 'main', environment: 'x', lastAudit: 'now' },
            },
          }),
        }),
      );
    });

    expect(result.current.antigravityLive).toBeNull();
    expect(result.current.state.project.name).not.toBe('OVERWRITTEN');
  });

  it('sends ?project= on updateState and fetches live state on switchProject("tobitests")', async () => {
    const { result } = renderHook(() => useTobiState());
    await act(async () => {
      result.current.switchProject('vetconnect');
    });

    const fetchMock = vi.mocked(globalThis.fetch);
    await act(async () => {
      await result.current.updateState({ auditScope: 'backend' });
    });
    expect(
      fetchMock.mock.calls.some(([u, init]) => String(u) === '/api/state?project=vetconnect' && init?.method === 'POST'),
    ).toBe(true);

    fetchMock.mockClear();
    await act(async () => {
      result.current.switchProject('tobitests');
    });
    expect(fetchMock.mock.calls.some(([u]) => String(u) === '/api/state?project=tobitests')).toBe(true);
  });

  it('reverts optimistic Running state on HTTP 409 in runLiveAudit', async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/audit/trigger') {
        return new Response(JSON.stringify({ ok: false, error: 'disabled in test isolation' }), { status: 409 });
      }
      if (url.startsWith('/api/projects')) {
        return new Response(JSON.stringify({ projects: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const { result } = renderHook(() => useTobiState());
    act(() => {
      result.current.runLiveAudit('fullstack');
    });
    await waitFor(() => {
      expect(result.current.state.liveRun.status).toBe('Failed');
    });
  });

  it('keeps protected projects intact on removeProject 403 and reads healedCount in triggerSelfHeal', async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/project/delete') {
        return new Response(JSON.stringify({ ok: false, error: 'Protected demo project' }), { status: 403 });
      }
      if (url === '/api/agent/heal') {
        return new Response(
          JSON.stringify({ ok: true, project: 'tobitests', apply: true, result: { ok: true, healedCount: 2, candidates: [] } }),
          { status: 200 },
        );
      }
      if (url.startsWith('/api/projects')) {
        return new Response(JSON.stringify({ projects: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const { result } = renderHook(() => useTobiState());
    const delProtected = await result.current.removeProject('vetconnect');
    expect(delProtected.ok).toBe(false);

    const delServer403 = await result.current.removeProject('custom-temp');
    expect(delServer403.ok).toBe(false);
    expect(delServer403.error).toContain('Protected demo project');

    let healRes: { ok: boolean; healedCount: number } | undefined;
    await act(async () => {
      healRes = await result.current.triggerSelfHeal(true);
    });
    expect(healRes?.ok).toBe(true);
    expect(healRes?.healedCount).toBe(2);
  });

  it('does not trigger duplicate orchestration POSTs under React StrictMode', async () => {
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.StrictMode, null, children);
    const { result } = renderHook(() => useTobiState(), { wrapper });
    const fetchMock = vi.mocked(globalThis.fetch);
    fetchMock.mockClear();

    act(() => {
      result.current.swapAgentRoles();
    });
    const orchCalls = fetchMock.mock.calls.filter(([u]) => String(u) === '/api/antigravity/orchestration');
    expect(orchCalls.length).toBe(1);
  });

  it('transitions orchestration mode to single when setPrimaryAgent clears secondaryAgent', () => {
    const { result } = renderHook(() => useTobiState());
    act(() => {
      result.current.setSecondaryAgent(null);
    });
    expect(result.current.orchestrationConfig.mode).toBe('single');
    expect(result.current.orchestrationConfig.secondaryAgent).toBeNull();

    const currentPrimary = result.current.orchestrationConfig.primaryAgent;
    act(() => {
      result.current.setPrimaryAgent(currentPrimary);
    });
    expect(result.current.orchestrationConfig.mode).toBe('single');
    expect(result.current.orchestrationConfig.secondaryAgent).toBeNull();
  });
});
