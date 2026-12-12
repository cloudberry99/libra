import { useEffect, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Trash2 } from 'lucide-react';
import type { Endpoint } from '../../shared/types';
import { Field, IconButton } from './ui';

export type AlternateLineDraft = { id: string; endpoint: Endpoint };

export function alternateLineDraft(endpoint: Endpoint): AlternateLineDraft {
  // Addresses and names remain editable, so neither can identify a draft row.
  return { id: crypto.randomUUID(), endpoint: { ...endpoint } };
}

export function AlternateLines({
  lines,
  disabled,
  change,
}: {
  lines: AlternateLineDraft[];
  disabled: boolean;
  change: (lines: AlternateLineDraft[]) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = lines.find((line) => line.id === activeId);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // Complete a keyboard-triggered dialog scroll before a quick confirmation.
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, scrollBehavior: 'auto' }),
  );
  useEffect(() => {
    if (!activeId) return;
    // The pointer sensor cancels on Esc without consuming it. Keep that same
    // keypress from also requesting closure of the editor's native dialog.
    const preventClose = (event: KeyboardEvent) => {
      if (event.key === 'Escape') event.preventDefault();
    };
    document.addEventListener('keydown', preventClose, true);
    return () => document.removeEventListener('keydown', preventClose, true);
  }, [activeId]);
  const position = (id: string | number) => lines.findIndex((line) => line.id === id) + 1;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{
        screenReaderInstructions: {
          draggable: '按空格开始排序，使用上下方向键移动，再按空格确认，或按 Esc 取消。',
        },
        announcements: {
          onDragStart: ({ active }) => `已选中备用线路 ${position(active.id)}，开始排序。`,
          onDragOver: ({ over }) => (over ? `移动到第 ${position(over.id)} 位。` : undefined),
          onDragEnd: ({ over }) =>
            over ? `备用线路已放到第 ${position(over.id)} 位，保存后生效。` : '排序已取消。',
          onDragCancel: () => '排序已取消。',
        },
      }}
      onDragStart={({ active }) => setActiveId(String(active.id))}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={({ active, over }) => {
        setActiveId(null);
        if (disabled || !over || active.id === over.id) return;
        const from = lines.findIndex((line) => line.id === active.id);
        const to = lines.findIndex((line) => line.id === over.id);
        if (from !== -1 && to !== -1) change(arrayMove(lines, from, to));
      }}
    >
      <SortableContext items={lines} strategy={verticalListSortingStrategy}>
        {lines.map((line, index) => (
          <SortableLine
            key={line.id}
            line={line}
            index={index}
            disabled={disabled}
            sortable={lines.length > 1}
            update={(endpoint) =>
              change(lines.map((item) => (item.id === line.id ? { ...item, endpoint } : item)))
            }
            remove={() => change(lines.filter((item) => item.id !== line.id))}
          />
        ))}
      </SortableContext>
      <DragOverlay dropAnimation={null}>
        {active && (
          <div className="line-drag-preview" aria-hidden="true">
            <GripVertical size={18} />
            <div>
              <strong>{active.endpoint.name?.trim() || `备用线路 ${position(active.id)}`}</strong>
              <span>{active.endpoint.url || '未填写地址'}</span>
            </div>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function SortableLine({
  line,
  index,
  disabled,
  sortable,
  update,
  remove,
}: {
  line: AlternateLineDraft;
  index: number;
  disabled: boolean;
  sortable: boolean;
  update: (endpoint: Endpoint) => void;
  remove: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: line.id, disabled: disabled || !sortable });
  const endpoint = line.endpoint;
  return (
    <div
      ref={setNodeRef}
      className={`line-editor alternate-line ${isDragging ? 'is-dragging' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <div className="line-label">
        <button
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          type="button"
          className="line-drag-handle"
          aria-label={`拖动排序备用线路 ${index + 1}`}
          aria-roledescription="排序手柄"
          title="拖动排序"
          disabled={disabled || !sortable}
        >
          <GripVertical size={16} />
        </button>
        备用线路 {index + 1}
        <IconButton label={`删除备用线路 ${index + 1}`} onClick={remove} disabled={disabled}>
          <Trash2 size={15} />
        </IconButton>
      </div>
      <div className="route-fields">
        <Field label="线路地址">
          <input
            type="url"
            value={endpoint.url}
            onChange={(event) => update({ ...endpoint, url: event.target.value })}
            placeholder="http://192.168.1.10:8096"
            required
            maxLength={2048}
          />
        </Field>
        <Field label="线路名称">
          <input
            value={endpoint.name ?? ''}
            onChange={(event) => update({ ...endpoint, name: event.target.value })}
            placeholder="例如：家中直连"
            required
            pattern={'.*\\S.*'}
            title="线路名称不能只包含空白"
            maxLength={100}
          />
        </Field>
      </div>
    </div>
  );
}
