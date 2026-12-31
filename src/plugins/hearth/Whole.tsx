import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { KeyboardEvent, ReactNode } from 'react';

/** Takes the whole screen, for something that is read from a metre away or used with one thumb. */
export function Whole({
  title,
  note,
  close,
  keys,
  children,
}: {
  title: string;
  note?: string;
  close: () => void;
  keys?: (e: KeyboardEvent) => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Content className="whole" aria-describedby={undefined} onKeyDown={keys}>
          <header className="line one-row">
            <div className="grow">
              <Dialog.Title className="lead" dir="auto">
                {title}
              </Dialog.Title>
              {note && <p className="quiet">{note}</p>}
            </div>
            <Dialog.Close className="action ghost" aria-label={`Close ${title}`}>
              <X size={20} aria-hidden="true" />
            </Dialog.Close>
          </header>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
