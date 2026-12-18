// A dashed box that takes one file by drag and drop or by a press (opens
// the picker), via react-dropzone. Children may be a function of the drag
// state, to change the text while a file is over the box.
//   <FileDropZone accept=".svykey" onFile={setFile} aria-label="key file">
//     {(over) => (over ? 'Drop it' : 'Drop a file, or press to choose')}
//   </FileDropZone>

import { useEffect, type ReactNode } from 'react';
import { useDropzone } from 'react-dropzone';

import { cx } from '@/shared/lib/cx';
import s from './file-drop-zone.module.css';

export interface FileDropZoneProps {
  onFile: (file: File) => void;
  children: ReactNode | ((dragging: boolean) => ReactNode);
  /** Picker filter (input accept syntax). Drops are not filtered: check the content. */
  accept?: string;
  disabled?: boolean;
  /** Solid border: a file was taken. */
  filled?: boolean;
  /** Focus the box when it mounts. */
  autoFocus?: boolean;
  className?: string;
  'aria-label'?: string;
}

export function FileDropZone({ onFile, children, accept, disabled, filled, autoFocus, className, 'aria-label': ariaLabel }: FileDropZoneProps) {
  const { getRootProps, getInputProps, isDragActive, rootRef } = useDropzone({
    multiple: false,
    disabled,
    onDrop: (files) => { if (files[0]) onFile(files[0]); },
  });
  useEffect(() => {
    if (autoFocus) rootRef.current?.focus();
    // Only on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      {...getRootProps({ className: cx(s.zone, isDragActive && s.active, filled && s.filled, disabled && s.disabled, className) })}
      role="button"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
    >
      <input {...getInputProps({ accept })} />
      {typeof children === 'function' ? children(isDragActive) : children}
    </div>
  );
}
