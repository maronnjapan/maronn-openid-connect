import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { CodeIndex, GeneratedEntry, LinkTarget, MapData } from '../types';
import { changedFunctions, changersOf, frameworkName, generatedCount, generatedFrom, linesText } from '../lib/generated';
import { codeIndexOf, locationOf, type CodeLocation } from '../lib/links';
import { sourceOf } from '../lib/trace';
import { CodeDrawer } from './CodeDrawer';
import { SourceView, type SourceMark } from './SourceView';
import { useSource } from './useSource';

export interface GeneratedScreenProps {
  data: MapData;
  framework: string;
  /** The key of the function to show; '' for the list. */
  selected: string;
  /** Open a function by its key, or the list with ''. */
  onOpen: (key: string) => void;
  onFramework: (framework: string) => void;
  onOpenFunction: (id: string) => void;
}

/** Choose the generated code of Hono or of Next.js. */
function FrameworkChoice({ framework, onFramework }: Pick<GeneratedScreenProps, 'framework' | 'onFramework'>) {
  return (
    <div className="seg" role="group" aria-label="生成後のコードのフレームワーク">
      {['hono', 'nextjs'].map((name) => (
        <button key={name} type="button" aria-pressed={sourceOf(framework) === name} onClick={() => onFramework(name)}>
          {frameworkName(name)}
        </button>
      ))}
    </div>
  );
}

/**
 * The code the CLI generates with the features on by default: the functions
 * whose code is not that of the apps, and for one of them the code of the
 * apps, the function of the CLI that changed it and the generated code side
 * by side.
 */
export function GeneratedScreen(props: GeneratedScreenProps) {
  const { data, framework, selected } = props;
  const entry = changedFunctions(data, framework).find((candidate) => candidate.key === selected);
  return entry === undefined ? <ChangedFunctions {...props} /> : <Compared {...props} entry={entry} />;
}

/** What the reader of a framework that shares the code of another is told. */
function sharedCodeNote(framework: string): string {
  return sourceOf(framework) === framework ? '' : ` ${frameworkName(framework)} の生成コードは地図に入れていないので、同じ生成元から作る Hono のコードを出しています。`;
}

/** The list of the functions the CLI changed or wrote. */
function ChangedFunctions({ data, framework, onOpen, onFramework }: GeneratedScreenProps) {
  const entries = changedFunctions(data, framework);
  const groups = [
    { title: '生成元から変えた関数', entries: entries.filter((entry) => entry.from !== undefined) },
    { title: 'CLI が組み立てる関数', entries: entries.filter((entry) => entry.from === undefined) },
  ];
  return (
    <section className="screen changes-screen" aria-label="生成後のコード">
      <header className="screen-head">
        <div className="title-row">
          <h2>生成後のコード</h2>
          <FrameworkChoice framework={framework} onFramework={onFramework} />
        </div>
        <p className="lead">既定の機能で <code>maronn-oidc generate {sourceOf(framework)}</code> が書き出すコードを、生成元のコードと比べます。関数を選ぶと、生成元、書き換えた CLI の関数、生成後のコードを並べます。</p>
        <p className="note">
          {generatedCount(data, framework)} 個の関数のうち、生成元と中身が違うのは次の {entries.length} 個です。残りは生成元と同じコードです。
          {sharedCodeNote(framework)}
        </p>
      </header>
      <div className="generated-list">
        {groups.map((group) =>
          group.entries.length === 0 ? null : (
            <section key={group.title}>
              <h3>{group.title}</h3>
              <ul className="links">
                {group.entries.map((entry) => (
                  <li key={entry.id}>
                    <button type="button" className="row" onClick={() => onOpen(entry.key)}>
                      <span className="row-title mono">{entry.name}()</span>
                      <span className="row-text mono">{entry.path}</span>
                      <span className="row-text">
                        {changersOf(data, entry).map((changer) => `${changer.name}()`).join('、')} が{entry.from === undefined ? '組み立てます' : ` ${entry.changes?.length ?? 0} か所を変えます`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ),
        )}
      </div>
    </section>
  );
}

/** One side of the comparison: some lines of a file, loaded when they show. */
function CodePane({ index, title, where, label, file, start, end, marks, focus, reveal, actions, paneRef, onLink }: {
  index: CodeIndex;
  title: string;
  where: string;
  label: string;
  file: string;
  start: number;
  end: number;
  marks?: readonly SourceMark[];
  focus: { line: number } | undefined;
  reveal: number;
  actions?: ReactNode;
  paneRef: RefObject<HTMLElement | null>;
  onLink: (target: LinkTarget) => void;
}) {
  const { document, error, retry } = useSource(index.sources[file]?.url);
  return (
    <section ref={paneRef} className="generated-pane" aria-label={title}>
      <header>
        <h3>{title}</h3>
        {actions}
        <p className="where mono">{where}</p>
      </header>
      {error !== undefined ? (
        <div className="empty" role="alert">
          <p>コードを読み込めませんでした: {error}</p>
          <button type="button" className="link" onClick={retry}>
            再試行
          </button>
        </div>
      ) : document === undefined ? (
        <p className="empty" role="status">
          コードを読み込んでいます…
        </p>
      ) : (
        <SourceView index={index} document={document} label={label} start={start} end={end} marks={marks ?? []} focus={focus} reveal={reveal} onLink={onLink} />
      )}
    </section>
  );
}

type Side = 'from' | 'cli' | 'to';

/** The code of the apps, the function of the CLI that changed it and the generated code, side by side: from a changed place the reader goes to the same place on another side. */
function Compared({ data, framework, entry, onOpen, onFramework, onOpenFunction }: GeneratedScreenProps & { entry: GeneratedEntry }) {
  const index = useMemo(() => codeIndexOf(data), [data]);
  const changers = changersOf(data, entry);
  const changes = entry.changes ?? [];
  const source = entry.from === undefined ? undefined : data.functions[entry.from];
  const [current, setCurrent] = useState<number | undefined>(undefined);
  const [changerId, setChangerId] = useState(changers[0]?.id);
  const [reveal, setReveal] = useState(0);
  /** The function of the CLI has no changed place to show: it goes back to its first line only when the reader asks for it. */
  const [changerReveal, setChangerReveal] = useState(0);
  /** The side the reader asked to go to, which takes the focus once it shows the place. */
  const [target, setTarget] = useState<Side | undefined>(undefined);
  const [code, setCode] = useState<CodeLocation | undefined>(undefined);
  const panes: Record<Side, RefObject<HTMLElement | null>> = { from: useRef<HTMLElement>(null), cli: useRef<HTMLElement>(null), to: useRef<HTMLElement>(null) };
  const changer = changers.find((candidate) => candidate.id === changerId) ?? changers[0];
  // The function of the other framework starts afresh, under the same buttons: the one pressed keeps the focus.
  const [shown, setShown] = useState(entry.id);
  if (shown !== entry.id) {
    setShown(entry.id);
    setCurrent(undefined);
    setTarget(undefined);
    setCode(undefined);
  }

  /** Show a changed place on both sides of it, and go to a side. */
  const show = (change: number | undefined, side?: Side) => {
    setCurrent(change);
    setTarget(side);
    setReveal((count) => count + 1);
  };
  const showChanger = (change: number, id: string) => {
    setChangerId(id);
    setChangerReveal((count) => count + 1);
    show(change, 'cli');
  };
  useEffect(() => {
    if (target === undefined) return;
    const pane = panes[target].current;
    // On a narrow screen the sides are one above another: the one asked for comes into view.
    pane?.scrollIntoView({ block: 'nearest' });
    pane?.querySelector<HTMLElement>('.source-code')?.focus({ preventScroll: true });
  }, [target, reveal]);

  const changerButtons = (change: number) =>
    changers.map((candidate) => (
      <button key={candidate.id} type="button" className="link mono" onClick={() => showChanger(change, candidate.id)}>
        {candidate.name}()
      </button>
    ));
  /** The changed places as one side marks them: each with a button to the same place on the other side, and one to each function of the CLI. */
  const marksOf = (side: 'from' | 'to'): SourceMark[] =>
    changes.map((change, position) => {
      const other = side === 'from' ? 'to' : 'from';
      const [own, there] = [linesText(change[side]), linesText(change[other])];
      const words = { from: '生成元', to: '生成後' };
      return {
        lines: change[side],
        content: (
          <span role="group" aria-label={`変更 ${position + 1}（${own === undefined ? `${words[side]}にはない` : `${words[side]} ${own}`}）`}>
            <span className="source-mark-name">変更 {position + 1}</span>
            <button type="button" className="link" onClick={() => show(position, other)}>
              {there === undefined ? `${words[other]}では消えた所` : own === undefined ? `消えた${words[other]} ${there}` : `${words[other]} ${there}`}
            </button>
            {changerButtons(position)}
          </span>
        ),
      };
    });
  /** The line that shows a changed place on a side: its first, or the one after the place when it has none there. */
  const focusOn = (side: 'from' | 'to') => {
    const change = current === undefined ? undefined : changes[current];
    return change === undefined ? undefined : { line: change[side][0] };
  };
  const onLink = (link: LinkTarget) => setCode(locationOf(index, link));
  const drawerButton = (id: string) => (
    <button type="button" className="link" onClick={() => setCode({ id })}>
      コードを開く
    </button>
  );
  return (
    <section className="screen changes-screen" aria-label={`${entry.name}() の生成後のコード`}>
      <header className="screen-head generated-head">
        <div className="title-row">
          <button type="button" className="back" onClick={() => onOpen('')}>
            ← 一覧
          </button>
          <h2 className="mono">{entry.name}()</h2>
          <FrameworkChoice framework={framework} onFramework={onFramework} />
          {changes.length === 0 ? null : (
            <span className="generated-steps" role="group" aria-label="変えた所を順に見る">
              <button type="button" className="code-button" disabled={current === undefined || current === 0} onClick={() => show((current ?? 0) - 1)}>
                前の変更
              </button>
              <span className="note">
                {current === undefined ? '' : `${current + 1} / `}
                {changes.length} か所
              </span>
              <button type="button" className="code-button" disabled={current === changes.length - 1} onClick={() => show(current === undefined ? 0 : current + 1)}>
                次の変更
              </button>
            </span>
          )}
        </div>
        <p className="note">
          {source === undefined
            ? 'CLI がコードを組み立てる関数です。生成元のコードはありません。'
            : '生成元のコードと、既定の機能で生成したコードです。変わった所の上のボタンで、もう一方の同じ所と、書き換えた CLI の関数へ移ります。生成元の説明のコメントは、生成後のコードには入りません。'}
          {sharedCodeNote(framework)}
        </p>
      </header>
      <div className={`generated-panes${source === undefined ? ' no-source' : ''}`}>
        {source?.source === undefined ? null : (
          <CodePane
            index={index}
            title="生成元"
            where={`${data.sources[source.source.file]?.path ?? source.source.file}:${source.source.start}–${source.source.end}`}
            label={`生成元の ${source.name}() のコード`}
            {...source.source}
            marks={marksOf('from')}
            focus={focusOn('from')}
            reveal={reveal}
            paneRef={panes.from}
            onLink={onLink}
            actions={
              <>
                <button type="button" className="link" onClick={() => onOpenFunction(source.id)}>
                  関数の画面
                </button>
                {drawerButton(source.id)}
              </>
            }
          />
        )}
        {changer === undefined ? null : (
          <CodePane
            key={changer.id}
            index={index}
            title={source === undefined ? '組み立てる CLI の関数' : '書き換えた CLI の関数'}
            where={`${data.sources[changer.source.file]?.path ?? changer.source.file}:${changer.source.start}–${changer.source.end}`}
            label={`CLI の ${changer.name}() のコード`}
            {...changer.source}
            focus={undefined}
            reveal={changerReveal}
            paneRef={panes.cli}
            onLink={onLink}
            actions={
              <>
                {changers.length < 2 ? null : (
                  <span className="seg" role="group" aria-label="CLI の関数">
                    {changers.map((candidate) => (
                      <button key={candidate.id} type="button" aria-pressed={candidate.id === changer.id} onClick={() => setChangerId(candidate.id)}>
                        {candidate.name}()
                      </button>
                    ))}
                  </span>
                )}
                {drawerButton(changer.id)}
              </>
            }
          />
        )}
        {entry.file === undefined ? null : (
          <CodePane
            index={index}
            title="生成後"
            where={`${entry.path}:${entry.start}–${entry.end}`}
            label={`生成後の ${entry.name}() のコード`}
            file={entry.file}
            start={entry.start}
            end={entry.end}
            marks={marksOf('to')}
            focus={focusOn('to')}
            reveal={reveal}
            paneRef={panes.to}
            onLink={onLink}
            actions={drawerButton(entry.id)}
          />
        )}
      </div>
      {code === undefined ? null : <CodeDrawer data={data} initial={code} onClose={() => setCode(undefined)} />}
    </section>
  );
}

/** What a function of the apps becomes in the generated code, in the pane beside its trace: where it is, whether the CLI changed it, and the ways to the code. */
export function GeneratedPlaces({ data, id, onOpen, onOpenCode }: { data: MapData; id: string; onOpen: (key: string, framework: string) => void; onOpenCode: (id: string) => void }) {
  const entries = generatedFrom(data, id);
  if (entries.length === 0) return <p className="note">既定の機能で生成するコードに、この関数はありません。機能や保存先を選んだときに生成するファイルか、生成したコードが npm から入れるパッケージの関数です。</p>;
  return (
    <div className="callers">
      {entries.map((entry) => (
        <section key={entry.id}>
          <h4>{frameworkName(entry.framework)}</h4>
          <p className="where mono">
            {entry.path}:{entry.start}–{entry.end}
          </p>
          {entry.changedBy === undefined ? (
            <p className="note">生成元と同じコードです。</p>
          ) : (
            <>
              <p className="note">
                CLI が {entry.changes?.length ?? 0} か所を変えます。書き換える CLI の関数は{' '}
                {changersOf(data, entry).map((changer, position) => (
                  <span key={changer.id}>
                    {position === 0 ? '' : '、'}
                    <button type="button" className="link mono" onClick={() => onOpenCode(changer.id)}>
                      {changer.name}()
                    </button>
                  </span>
                ))}{' '}
                です。
              </p>
              <button type="button" className="code-button" onClick={() => onOpen(entry.key, entry.framework)}>
                生成元と並べて見る
              </button>
            </>
          )}
        </section>
      ))}
    </div>
  );
}
