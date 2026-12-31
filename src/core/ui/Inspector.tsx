import { useSpace } from '@core/connections/Spaces';
import { Related } from '@core/links/Related';
import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import { loadable } from '@core/ui/loadable';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowUpRight, X } from 'lucide-react';
import { m } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { motion } from '../../design-system/tokens';
import { useMedia } from '../../design-system/useMedia';

/** Formatting comes with the first drawer that needs it. Until then the plain text is there. */
const Prose = loadable(async () => ({ default: (await import('@core/ui/Prose')).Prose }));

/**
 * Unified Desktop Right Inspector Drawer / Mobile Bottom Sheet.
 * Lets users inspect linked items, backlinks, timeline moments, or search results without losing
 * scroll position on the current page.
 */
export function InspectorDrawer() {
  const item = useShellStore((s) => s.inspectorItem);
  const setItem = useShellStore((s) => s.setInspectorItem);
  const { registry, jump, space } = useSpace();
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const phone = useMedia('(max-width: 767px)');
  const opener = useRef<Element | null>(null);
  const [viewport, resize] = useState({ height: window.innerHeight, top: 0 });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => resize({ height: vv.height, top: vv.offsetTop });
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);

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
          style={viewport}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement;
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const target = opener.current;
            if (
              document.activeElement === document.body &&
              target instanceof HTMLElement &&
              target.isConnected
            )
              target.focus({ preventScroll: true });
          }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) setItem(null);
          }}
        >
          <m.aside
            aria-label="Item inspector"
            className="inspector-drawer stack"
            initial={reduced ? false : phone ? { y: 32, opacity: 0.92 } : { x: 32, opacity: 0.92 }}
            animate={{ x: 0, y: 0, opacity: 1 }}
            transition={motion.inspector}
          >
            <div className="line">
              <span className="pill accent">
                {manifest && <PluginIcon name={manifest.icon} />}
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

            {item.subtitle && <Prose waiting={<p>{item.subtitle}</p>} body={item.subtitle} />}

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
