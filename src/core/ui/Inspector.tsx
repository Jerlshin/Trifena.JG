import { useSpace } from '@core/connections/Spaces';
import { Related } from '@core/links/Related';
import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import { Prose } from '@core/ui/Prose';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowUpRight, X } from 'lucide-react';
import { m } from 'motion/react';
import { motion } from '../../design-system/tokens';

/**
 * Unified Desktop Right Inspector Drawer / Mobile Bottom Sheet.
 * Lets users inspect linked items, backlinks, timeline moments, or search results without losing
 * scroll position on the current page.
 */
export function InspectorDrawer() {
  const item = useShellStore((s) => s.inspectorItem);
  const setItem = useShellStore((s) => s.setInspectorItem);
  const { registry, jump, space } = useSpace();

  if (!item) return null;
  const manifest = registry.getById(item.pluginId);

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) setItem(null);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="veil" />
        <Dialog.Content
          aria-describedby={undefined}
          className="inspector-frame"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) setItem(null);
          }}
        >
          <m.aside
            aria-label="Item inspector"
            className="inspector-drawer stack"
            initial={matchMedia('(max-width:767px)').matches ? { y: 32 } : { x: 32 }}
            animate={{ x: 0, y: 0 }}
            transition={motion.inspector}
          >
            <div className="line">
              <span className="pill accent">
                {manifest && <PluginIcon name={manifest.icon} className="h-3.5 w-3.5" />}
                {manifest?.displayName ?? item.pluginId}
              </span>
              <span className="grow quiet">{space.title}</span>
              <Dialog.Close className="action ghost" aria-label="Close inspector">
                <X size={18} />
              </Dialog.Close>
            </div>

            <Dialog.Title className="inspector-title">{item.title}</Dialog.Title>

            {item.tags.length > 0 && (
              <div className="chips">
                {item.tags.map((t) => (
                  <span key={t} className="pill">
                    #{t}
                  </span>
                ))}
              </div>
            )}

            {item.subtitle && <Prose body={item.subtitle} />}

            <Related id={item.id} pluginId={item.pluginId} />

            <p className="quiet">Updated {new Date(item.updatedAt).toLocaleString()}</p>

            <div className="line">
              <button
                type="button"
                className="action primary grow"
                onClick={() => {
                  setItem(null);
                  jump(item);
                }}
              >
                Open in {manifest?.displayName ?? item.pluginId}
                <ArrowUpRight size={16} aria-hidden="true" />
              </button>
            </div>
          </m.aside>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
