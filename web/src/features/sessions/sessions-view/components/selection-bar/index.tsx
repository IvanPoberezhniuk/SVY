import { createPortal } from 'react-dom';

import { useTabBar } from '@/shared/hooks/use-chrome';
import { Button, Icon, ProgressRing, Text } from '@/shared/ui';

import s from '../../sessions-view.module.css';
import { type BarProps } from './selection-bar.types';

/** Selection actions laid exactly over the bottom tab bar (portalled into
 *  it), so they take the tabs' place instead of adding a second island.
 *  Rendered only while this page is shown and something is selected or a
 *  bulk job runs. */
export function SelectionBar({ picked, busy, onMerge, onDownload, onDelete, onCancel, onClear }: BarProps) {
  const tabBar = useTabBar();
  if (!tabBar) return null;
  const allRecording = picked.every((si) => si.open);
  const many = picked.length > 1;
  return createPortal(
    <div className={s.selBar} role="toolbar" aria-label="selected sessions" data-covers-tabs>
      {busy ? (
        <>
          <ProgressRing pct={busy.pct} tone="ok" label={`${busy.verb} progress`} />
          <Text role="status">{`${busy.verb} ${busy.done + 1} of ${busy.total}`}</Text>
          {busy.verb !== 'Deleting' && (
            <Button iconOnly aria-label="cancel" title="Cancel" onClick={onCancel}>
              <Icon name="x" />
            </Button>
          )}
        </>
      ) : (
        <>
          <Button iconOnly aria-label="clear selection" title="Clear selection (Esc)" onClick={onClear}>
            <Icon name="x" />
          </Button>
          <Text className={s.selCount}>{`${picked.length} selected`}</Text>
          {many && (
            <Button iconOnly aria-label="open selected together" title="Open together as one survey" onClick={(e) => onMerge(e.currentTarget)}>
              <Icon name="stack" />
            </Button>
          )}
          <Button iconOnly aria-label={many ? 'download selected as zip' : 'download selected'}
            title={many ? 'Download as .zip' : 'Download'} onClick={onDownload}>
            <Icon name="download" />
          </Button>
          <Button iconOnly variant="danger" aria-label="delete selected" disabled={allRecording}
            title={allRecording ? 'Stop recording first' : 'Delete'} onClick={onDelete}>
            <Icon name="trash" />
          </Button>
        </>
      )}
    </div>,
    tabBar,
  );
}
