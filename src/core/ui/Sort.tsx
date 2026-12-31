import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import type { ReactNode } from 'react';
export function Sort({
  ids,
  drop,
  children,
}: {
  ids: string[];
  drop: (from: number, to: number) => void;
  children: ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  return (
    <DndContext
      collisionDetection={closestCenter}
      sensors={sensors}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id)
          drop(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
      }}
    >
      <SortableContext items={ids}>{children}</SortableContext>
    </DndContext>
  );
}
export function Movable({
  id,
  label,
  children,
  className,
  enabled = true,
  ...marks
}: {
  id: string;
  label: string;
  children: ReactNode;
  className?: string;
  enabled?: boolean;
  /** Which of the forms of Home this one takes, and whether it was planted just now. */
  'data-form'?: string;
  'data-instance'?: string;
  'data-bloom'?: boolean;
}) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id,
    disabled: !enabled,
  });
  return (
    <article
      ref={setNodeRef}
      data-dragging={isDragging}
      {...marks}
      className={className}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        position: 'relative',
      }}
    >
      {enabled && (
        <button
          type="button"
          className="action drag"
          {...attributes}
          {...listeners}
          aria-label={`Reorder ${label}`}
        >
          <GripVertical size={17} />
        </button>
      )}
      {children}
    </article>
  );
}
