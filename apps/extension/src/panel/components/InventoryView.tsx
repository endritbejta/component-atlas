import { isEdited } from '@component-atlas/inventory';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useRef, type Dispatch, type ReactNode } from 'react';
import { INVENTORY_OVERSCAN_ROWS, INVENTORY_ROW_HEIGHT_PX } from '../../config';
import { formatCount } from '../format';
import type { InventoryAction, InventoryComponent, InventoryState } from '../inventory/inventory-state';
import type { Thumbnails } from '../thumbnails/use-thumbnails';
import { Badge, Button, Icon, Switch, classNames } from '../ui';
import { CaptureAllButton } from './CaptureAllButton';
import { ThumbnailSlot } from './ThumbnailSlot';

interface InventoryViewProps {
  state: InventoryState;
  dispatch: Dispatch<InventoryAction>;
  visible: readonly InventoryComponent[];
  total: number;
  /** Components the user hid: listed only while the Hidden toggle is on. */
  hiddenCount: number;
  searchRef: React.RefObject<HTMLInputElement | null>;
  thumbnails: Thumbnails;
  /** More controls for the bar: the export buttons. */
  actions?: ReactNode;
}

/** Search, the X-ray toggle and the virtualised list of components, most instances first. */
export function InventoryView({
  state,
  dispatch,
  visible,
  total,
  hiddenCount,
  searchRef,
  thumbnails,
  actions,
}: InventoryViewProps) {
  const listRef = useRef<HTMLDivElement>(null);
  // TanStack Virtual hands out new functions every render, so the React Compiler leaves this component alone.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: visible.length,
    getScrollElement: () => listRef.current,
    estimateSize: () => INVENTORY_ROW_HEIGHT_PX,
    overscan: INVENTORY_OVERSCAN_ROWS,
  });

  useEffect(() => {
    if (visible.length > 0) virtualizer.scrollToIndex(state.cursor, { align: 'auto' });
  }, [virtualizer, state.cursor, visible.length]);

  const listed =
    visible.length === total ? formatCount(total) : `${formatCount(visible.length)} of ${formatCount(total)}`;
  const activeId = visible[state.cursor] ? `component-${visible[state.cursor]?.component.id}` : undefined;

  return (
    <section className="inventory">
      <label className="search">
        <Icon name="search" />
        <input
          ref={searchRef}
          type="search"
          className="search__input"
          placeholder="Search components…"
          aria-label="Search components"
          value={state.query}
          onChange={(event) => {
            dispatch({ type: 'search', query: event.target.value });
          }}
        />
        <kbd className="search__key" aria-hidden="true">
          /
        </kbd>
      </label>
      <div className="inventory-bar">
        <Switch
          on={state.xray}
          title="Outline every component at once (x)"
          onClick={() => {
            dispatch({ type: 'toggleXray' });
          }}
        >
          X-ray
        </Switch>
        {hiddenCount > 0 && (
          <Switch
            on={state.showHidden}
            data-testid="show-hidden"
            title="List the components you marked “not a component”"
            onClick={() => {
              dispatch({ type: 'toggleHidden' });
            }}
          >
            Hidden {formatCount(hiddenCount)}
          </Switch>
        )}
        <CaptureAllButton thumbnails={thumbnails} />
        <span className="divider" aria-hidden="true" />
        {actions}
      </div>
      <div className="list-head grid-row" aria-hidden="true">
        <span className="list-head__name">Component ({listed})</span>
        <span>Type</span>
        <ColumnLabel full="Variants" short="Var." title="Looks the component comes in" />
        <ColumnLabel full="Atoms" short="Atm." title="Exact atoms clustered into the component" />
        <ColumnLabel full="Instances" short="Inst." />
      </div>
      <div
        ref={listRef}
        className="list"
        role="listbox"
        aria-label="Components"
        aria-activedescendant={activeId}
        tabIndex={0}
        data-testid="component-list"
        onMouseLeave={() => {
          dispatch({ type: 'hover', component: null });
        }}
      >
        {visible.length === 0 && <p className="empty">No components match “{state.query}”.</p>}
        <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
          {virtualizer.getVirtualItems().map((item) => {
            const entry = visible[item.index];
            if (!entry) return null;
            return (
              <ComponentRow
                key={entry.component.id}
                entry={entry}
                index={item.index}
                top={item.start}
                cursor={item.index === state.cursor}
                pinned={state.pinned === entry.component.id}
                dispatch={dispatch}
                thumbnails={thumbnails}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** A count column's heading, abbreviated when the panel is too narrow for the word. */
function ColumnLabel({ full, short, title }: { full: string; short: string; title?: string }) {
  return (
    <span className="numeric" title={title}>
      <span className="label-full">{full}</span>
      <span className="label-short">{short}</span>
    </span>
  );
}

interface ComponentRowProps {
  entry: InventoryComponent;
  index: number;
  top: number;
  cursor: boolean;
  pinned: boolean;
  dispatch: Dispatch<InventoryAction>;
  thumbnails: Thumbnails;
}

function ComponentRow({
  entry: { component, colour, marks },
  index,
  top,
  cursor,
  pinned,
  dispatch,
  thumbnails,
}: ComponentRowProps) {
  const { reveal } = thumbnails;
  return (
    <div
      id={`component-${component.id}`}
      role="option"
      aria-selected={cursor}
      className={classNames(
        'row',
        'grid-row',
        cursor && 'cursor',
        pinned && 'pinned',
        marks.hidden && 'hidden',
      )}
      style={{ transform: `translateY(${top}px)`, height: INVENTORY_ROW_HEIGHT_PX }}
      data-testid="component-row"
      data-component-id={component.id}
      onMouseEnter={() => {
        dispatch({ type: 'hover', component: component.id });
      }}
      onClick={() => {
        dispatch({ type: 'point', index });
        dispatch({ type: 'togglePin', component: component.id });
      }}
      onDoubleClick={() => {
        dispatch({ type: 'open', component: component.id });
      }}
    >
      <span className="swatch" style={{ background: colour }} />
      <ThumbnailSlot
        view={thumbnails.componentView(component)}
        size="row"
        label={component.name}
        onReveal={
          reveal
            ? (image) => {
                reveal(image, colour);
              }
            : undefined
        }
      />
      <span className="row__name">
        <span className="name" data-testid="component-name" title={component.descriptor}>
          {component.name}
        </span>
        {component.landmark && <Badge>landmark</Badge>}
        {marks.hidden && <Badge>hidden</Badge>}
        {isEdited(marks) && !marks.hidden && (
          <Badge tone="accent" testId="edited" title="You changed this component">
            edited
          </Badge>
        )}
      </span>
      <span className="category" data-testid="component-category">
        {component.category}
      </span>
      <span
        className="numeric variant-count"
        data-testid="variant-count"
        title={component.variants.map((variant) => variant.label).join(' · ')}
      >
        {formatCount(component.variants.length)}
      </span>
      <span
        className="numeric atom-count"
        data-testid="atom-count"
        title={`${component.atoms.length} member atoms`}
      >
        {formatCount(component.atoms.length)}
      </span>
      <span className="numeric count" data-testid="instance-count">
        {formatCount(component.instanceCount)}
      </span>
      <Button
        variant="ghost"
        className="open"
        aria-label={`Open ${component.name}`}
        title="Details (Enter)"
        icon="chevronRight"
        onClick={(event) => {
          event.stopPropagation();
          dispatch({ type: 'open', component: component.id });
        }}
      />
    </div>
  );
}
