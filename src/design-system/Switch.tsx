import * as Radix from '@radix-ui/react-switch';
import type { ReactNode } from 'react';

export function Switch({
  label,
  checked,
  set,
  disabled,
}: {
  label: string;
  checked: boolean;
  set: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Radix.Root
      checked={checked}
      disabled={disabled}
      aria-label={label}
      onCheckedChange={set}
      className="switch-track"
    >
      <Radix.Thumb className="switch-knob" />
    </Radix.Root>
  );
}
/** One ruled option: what it is, what it does, and whether it is on. */
export function SwitchRow({
  title,
  tip,
  note,
  children,
  ...control
}: {
  title: string;
  /** The lantern that explains it. */
  tip?: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
  label: string;
  checked: boolean;
  set: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="option">
      <div className="grow">
        <div className="lit">
          <strong>{title}</strong>
          {tip}
        </div>
        {note && <p className="quiet">{note}</p>}
        {children}
      </div>
      <Switch {...control} />
    </div>
  );
}
