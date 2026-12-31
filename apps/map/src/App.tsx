import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { requestScenarioFeatures, requestScenariosFor } from '@maronn-openid-connect/test-catalog/premises';
import { ChangesScreen } from './components/ChangesScreen';
import { EndpointScreen } from './components/EndpointScreen';
import { FunctionScreen } from './components/FunctionScreen';
import { GeneratedScreen } from './components/GeneratedScreen';
import { MobileMenu, MobileMenuSection, useMobileMenu } from './components/MobileMenu';
import { Search } from './components/Search';
import { Sidebar } from './components/Sidebar';
import { WiringScreen } from './components/WiringScreen';
import { HistoryScreen } from './components/HistoryScreen';
import { indexChanges } from './lib/changes';
import { buildHash, parseHash, plainView, type View } from './lib/hash';
import { defaultEnabled, enabledIds, featuresMissing, featuresToShow, visibleEndpoints, type SearchHit } from './lib/model';
import { EMPTY_TRACE, sourceOf, type TraceState, type TraceUpdate } from './lib/trace';
import type { MapData, Reach } from './types';

const FEATURES_KEY = 'oidc-map-features';
const SIDEBAR_KEY = 'oidc-map-sidebar';

/** A value the browser kept for this page, or undefined (no storage, a private window). */
function readSaved(key: string): string | undefined {
  try {
    return localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Keep a value for the next visit; without storage the page works for this visit only. */
function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // no storage: the setting lasts for this visit
  }
}

/** The features a reader turned on last time, if they did. */
function readSavedFeatures(): string[] | undefined {
  const saved = readSaved(FEATURES_KEY);
  if (saved === undefined) return undefined;
  try {
    return JSON.parse(saved) as string[];
  } catch {
    return undefined;
  }
}

type Loaded = { state: 'loading' } | { state: 'failed'; message: string } | { state: 'ready'; data: MapData };

/** Load the data of the map and show it, or say why it cannot. */
export function App() {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  useEffect(() => {
    fetch('./data/map.json')
      .then(async (response) => {
        if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
        return (await response.json()) as MapData;
      })
      .then((data) => {
        if (data.version !== 4) throw new Error(`地図のデータの版（${String(data.version)}）がこのページ（4）と合いません`);
        setLoaded({ state: 'ready', data });
      })
      .catch((error: unknown) => setLoaded({ state: 'failed', message: error instanceof Error ? error.message : String(error) }));
  }, []);
  if (loaded.state === 'loading') return <p className="empty">地図を読み込んでいます…</p>;
  if (loaded.state === 'failed') {
    return (
      <p className="empty">
        地図のデータ（data/map.json）を読み込めませんでした: {loaded.message}。<code>pnpm run build:map</code> でビルドしてください。
      </p>
    );
  }
  return (
    <MobileMenu>
      <ProviderMap data={loaded.data} />
    </MobileMenu>
  );
}

/** The depth of the page in the history of the map: the entries a back button can return through. */
function historyDepth(): number {
  const state = history.state as { mapDepth?: number } | null;
  return typeof state?.mapDepth === 'number' ? state.mapDepth : 0;
}

/**
 * The map: the endpoints of a configuration on the left, the open endpoint or
 * function filling the rest. The map of a pull request opens on the changes
 * of the pull request.
 */
function ProviderMap({ data }: { data: MapData }) {
  const { mobile, close: closeMenu } = useMobileMenu();
  // Whether the map is of a pull request is known before a view is: the changes as the default framework reaches them.
  const anyChanges = useMemo(() => indexChanges(data), [data]);
  const fallbackEndpoint = useCallback(
    (framework: string) => {
      const flow = data.flows[framework];
      return flow?.endpoints.some((endpoint) => endpoint.id === 'token') ? 'token' : (flow?.endpoints[0]?.id ?? null);
    },
    [data],
  );
  const fromHash = useCallback(
    (framework: string): View => {
      const view = parseHash(location.hash, data, { framework, endpoint: null, step: null, fn: null, trace: EMPTY_TRACE });
      if (view.changes === true && anyChanges === undefined) view.changes = false;
      if (view.endpoint === null && view.fn === null && view.changes !== true && view.wiring !== true && view.generated === undefined && view.history === undefined) {
        if (anyChanges !== undefined) view.changes = true;
        else view.endpoint = fallbackEndpoint(view.framework);
      }
      return view;
    },
    [data, anyChanges, fallbackEndpoint],
  );
  const [view, setView] = useState<View>(() => fromHash(data.frameworks[0] ?? 'hono'));
  const currentView = useRef(view);
  // The changes as the endpoints of the framework shown reach them: an implementation in hono or nextjs reaches only its own endpoints.
  const changes = useMemo(() => indexChanges(data, sourceOf(view.framework)), [data, view.framework]);
  const [depth, setDepth] = useState(historyDepth);
  const [enabled, setEnabled] = useState<Set<string>>(() => new Set(readSavedFeatures() ?? defaultEnabled(data.features)));
  const [sidebar, setSidebar] = useState(() => readSaved(SIDEBAR_KEY) !== 'closed' && window.matchMedia('(min-width: 900px)').matches);

  // The first entry names the view, so a reload or a shared link opens the same page.
  useEffect(() => {
    const hash = buildHash(view, data);
    if (hash && location.hash !== `#${hash}`) history.replaceState({ mapDepth: historyDepth() }, '', `#${hash}`);
  }, []);
  // Back, forward, or a hash typed by hand.
  useEffect(() => {
    const onChange = () => {
      const next = fromHash(currentView.current.framework);
      currentView.current = next;
      setView(next);
      setDepth(historyDepth());
      closeMenu();
    };
    window.addEventListener('popstate', onChange);
    window.addEventListener('hashchange', onChange);
    return () => {
      window.removeEventListener('popstate', onChange);
      window.removeEventListener('hashchange', onChange);
    };
  }, [fromHash, closeMenu]);

  /** Show a view: a new page (push) leaves an entry the back button returns to; a step of the same endpoint (replace) does not. */
  const navigate = useCallback(
    (next: View, mode: 'push' | 'replace') => {
      const hash = `#${buildHash(next, data)}`;
      if (hash !== location.hash) {
        if (mode === 'push') {
          history.pushState({ mapDepth: historyDepth() + 1 }, '', hash);
        } else {
          history.replaceState({ mapDepth: historyDepth() }, '', hash);
        }
      }
      setDepth(historyDepth());
      currentView.current = next;
      setView(next);
      if (mode === 'push') closeMenu();
    },
    [data, closeMenu],
  );

  const flow = data.flows[view.framework] ?? (data.flows[data.frameworks[0] as string] as MapData['flows'][string]);
  const endpoints = useMemo(() => visibleEndpoints(flow, data.features, enabled), [flow, data.features, enabled]);
  const enabledFeatureIds = useMemo(() => enabledIds(data.features, enabled), [data.features, enabled]);
  // An endpoint, step or request may need a feature that is off.
  useEffect(() => {
    if (view.fn !== null) return;
    const scenario = requestScenariosFor(view.endpoint ?? '', undefined, view.framework).find((candidate) => candidate.id === view.trace.request);
    const required = scenario === undefined ? [] : requestScenarioFeatures(scenario);
    const missing = [
      ...featuresToShow(flow, data.features, enabled, view.endpoint, view.step),
      ...featuresMissing(data.features, enabled, required),
    ];
    if (missing.length === 0) return;
    const next = new Set([...enabled, ...missing]);
    save(FEATURES_KEY, JSON.stringify([...next]));
    setEnabled(next);
  }, [flow, data.features, enabled, view]);
  const card = view.fn === null ? undefined : data.functions[view.fn];
  const onWiring = card === undefined && view.wiring === true;
  const onGenerated = card === undefined && !onWiring && view.generated !== undefined;
  const onHistory = card === undefined && !onWiring && !onGenerated && view.history !== undefined;
  const onChanges = card === undefined && !onWiring && !onGenerated && !onHistory && view.changes === true && changes !== undefined;
  const endpoint = onChanges || onWiring || onGenerated || onHistory ? undefined : (endpoints.find((candidate) => candidate.id === view.endpoint) ?? (view.fn === null ? endpoints[0] : undefined));
  const narrow = () => !window.matchMedia('(min-width: 900px)').matches;

  /** The view to go from to another page: without the node its trace was to select, nor the generated function or the change of the history it showed. */
  const leave = (): View => {
    const next = plainView(view);
    delete next.generated;
    delete next.history;
    return next;
  };
  const openEndpoint = (id: string) => {
    navigate({ ...leave(), endpoint: id, step: null, fn: null, changes: false, wiring: false, trace: EMPTY_TRACE }, 'push');
    if (narrow()) setSidebar(false);
  };
  const openStep = (endpointId: string, step: string) => navigate({ ...leave(), endpoint: endpointId, step, fn: null, changes: false, wiring: false, trace: EMPTY_TRACE }, 'push');
  const openFunction = (id: string) => navigate({ ...leave(), fn: id, changes: false, wiring: false, trace: EMPTY_TRACE }, 'push');
  const openChanges = () => navigate({ ...leave(), endpoint: null, step: null, fn: null, changes: true, wiring: false, trace: EMPTY_TRACE }, 'push');
  const openWiring = () => navigate({ ...leave(), endpoint: null, step: null, fn: null, changes: false, wiring: true, trace: EMPTY_TRACE }, 'push');
  /** Open the code the CLI generates: the functions it changed or wrote, or one by its key, in the framework given (the one shown without it). */
  const openGenerated = (key = '', of = view.framework) => {
    // The generated code of Express and Fastify is that of Hono on the map: the reader stays in the framework chosen.
    const framework = sourceOf(view.framework) === of ? view.framework : of;
    navigate({ ...leave(), framework, endpoint: null, step: null, fn: null, changes: false, wiring: false, generated: key, trace: EMPTY_TRACE }, 'push');
    if (narrow()) setSidebar(false);
  };
  /** Open the history of main: its list, or one change by its key. */
  const openHistory = (key = '') => {
    navigate({ ...leave(), endpoint: null, step: null, fn: null, changes: false, wiring: false, history: key, trace: EMPTY_TRACE }, 'push');
    if (narrow()) setSidebar(false);
  };
  /** Open an endpoint's trace along a way to a change: its frames open, its sides chosen, the features it needs on, the diagram on the changed frame. */
  const openWay = (way: Reach) => {
    // A way through a feature that is off turns it on: the trace shows only the frames of the features that are on.
    const missing = featuresMissing(data.features, enabled, way.features);
    if (missing.length > 0) {
      const next = new Set([...enabled, ...missing]);
      save(FEATURES_KEY, JSON.stringify([...next]));
      setEnabled(next);
    }
    const framework = way.frameworks.includes(view.framework) ? view.framework : (way.frameworks[0] ?? view.framework);
    const trace: TraceState = { open: way.frames, choices: Object.keys(way.decisions).length === 0 ? [] : [way.decisions], errors: false, focus: way.frames[way.frames.length - 1] ?? '' };
    navigate({ framework, endpoint: way.endpoint, step: null, fn: null, changes: false, trace, target: way.target }, 'push');
  };
  /** Open an exchange of the live OP in the flow of its endpoint: the flow view opens it (`;x=`) and replays the way it took. */
  const openExchange = (endpointId: string, exchange: string) => navigate({ ...leave(), endpoint: endpointId, step: null, fn: null, changes: false, wiring: false, trace: { ...EMPTY_TRACE, flow: true, exchange } }, 'push');
  /** Change the trace of the open page: its frames, choices and focus, kept in the hash without a new entry of the history. */
  const onTrace: TraceUpdate = (trace, basedOn) => {
    const current = currentView.current;
    if (current.framework !== view.framework || current.endpoint !== view.endpoint || current.fn !== view.fn) return false;
    if (basedOn !== undefined && basedOn !== current.trace) return false;
    navigate({ ...current, trace }, 'replace');
    return true;
  };
  const onPick = (hit: SearchHit) => {
    if ('fn' in hit.target) openFunction(hit.target.fn);
    else openStep(hit.target.endpoint, hit.target.step);
  };

  return (
    <div className={`app${sidebar ? ' sidebar-open' : ''}`}>
      <MobileMenuSection section="navigation">
        <header className="top">
          {!mobile ? (
            <button
              type="button"
              className="icon"
              aria-label={sidebar ? 'エンドポイントの一覧を閉じる' : 'エンドポイントの一覧を開く'}
              aria-expanded={sidebar}
              onClick={() => {
                save(SIDEBAR_KEY, sidebar ? 'closed' : 'open');
                setSidebar(!sidebar);
              }}
            >
              ☰
            </button>
          ) : null}
          <h1 className="brand"><span className="brand-title">地図</span><span className="brand-sub">OIDC Provider</span></h1>
          <label className="framework-select">
            <span className="visually-hidden">フレームワーク</span>
            <select value={view.framework} onChange={(event) => navigate({ ...plainView(view), framework: event.target.value, step: null, trace: EMPTY_TRACE }, 'replace')}>
              {data.frameworks.map((name) => <option key={name} value={name}>{name === 'nextjs' ? 'Next.js' : name.charAt(0).toUpperCase() + name.slice(1)}</option>)}
            </select>
          </label>
          <Search data={data} endpoints={endpoints} onPick={onPick} />
          {/* The tests are a page of their own (apps/tests), deployed beside the map at ./tests/. */}
          <a className="header-link" href="./tests/" title="テストケースの一覧とそのコード">テスト</a>
        </header>
      </MobileMenuSection>
      <div className="body">
        {sidebar || mobile ? (
          <MobileMenuSection section="endpoints">
            <Sidebar
              data={data}
              changes={changes}
              framework={view.framework}
              enabled={enabled}
              endpoints={endpoints}
              selected={view.fn === null ? (endpoint?.id ?? null) : null}
              onToggleFeature={(id, on) => {
                const next = new Set(enabled);
                if (on) next.add(id);
                else next.delete(id);
                save(FEATURES_KEY, JSON.stringify([...next]));
                setEnabled(next);
              }}
              onEndpoint={openEndpoint}
              onChanges={openChanges}
              onWiring={openWiring}
              onGenerated={() => openGenerated()}
              onHistory={() => openHistory()}
              page={onChanges ? 'changes' : onWiring ? 'wiring' : onGenerated ? 'generated' : onHistory ? 'history' : 'endpoint'}
            />
          </MobileMenuSection>
        ) : null}
        <main className="main">
          {card !== undefined ? (
            <FunctionScreen
              key={card.id}
              data={data}
              changes={changes}
              framework={view.framework}
              flow={flow}
              card={card}
              trace={view.trace}
              enabled={enabledFeatureIds}
              canGoBack={depth > 0}
              onTrace={onTrace}
              onBack={() => history.back()}
              onOpenFunction={openFunction}
              onOpenStep={openStep}
              onOpenEndpoint={openEndpoint}
              onFramework={(framework) => navigate({ ...view, framework }, 'replace')}
              onOpenGenerated={openGenerated}
              onOpenHistory={openHistory}
            />
          ) : onGenerated ? (
            <GeneratedScreen
                            data={data}
              framework={view.framework}
              selected={view.generated ?? ''}
              onOpen={(key) => openGenerated(key)}
              onFramework={(framework) => navigate({ ...view, framework }, 'replace')}
              onOpenFunction={openFunction}
            />
          ) : onHistory ? (
            <HistoryScreen data={data} framework={view.framework} entry={view.history ?? ''} onOpenEntry={openHistory} onOpenList={() => openHistory()} onOpenFunction={openFunction} onOpenEndpoint={openEndpoint} />
          ) : onWiring ? (
            <WiringScreen data={data} framework={view.framework} onOpenFunction={openFunction} />
          ) : onChanges ? (
            <ChangesScreen data={data} index={changes} framework={view.framework} onOpenFunction={openFunction} onOpenEndpoint={openEndpoint} onOpenWay={openWay} />
          ) : endpoint !== undefined ? (
            <EndpointScreen
              key={`${view.framework}/${endpoint.id}`}
              data={data}
              changes={changes}
              framework={view.framework}
              endpoint={endpoint}
              trace={view.trace}
              enabled={enabledFeatureIds}
              step={view.step}
              target={view.target ?? null}
              onTrace={onTrace}
              onOpenFunction={openFunction}
              onOpenExchange={openExchange}
            />
          ) : (
            <p className="empty">左の一覧からエンドポイントを選んでください。</p>
          )}
        </main>
      </div>
    </div>
  );
}
