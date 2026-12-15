import { useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { CloseButton } from '../components/Button';
import { CatchErrors } from '../components/CatchErrors';
import { clamp, useEventListener } from '../util';
import { openContextMenu } from './app';
import { moveWindow, LayoutContext, useLayout } from './layout';

export function Window({
	id,
	children,
	params,
	keepAspectRatio,
	onClose,
}: {
	id: string;
	children: ReactNode;
	onClose?: () => void;
	keepAspectRatio?: boolean;
	params?: Record<string, unknown>;
}) {
	const context = useContext(LayoutContext)!;
	const { id: parentId } = context;
	const layoutPos = useLayout().items[parentId]?.windows?.[id];
	const pos =
		layoutPos ??
		(() => {
			const div = document.getElementById('node:' + parentId);
			const bbox = div?.getBoundingClientRect();
			const x = bbox ? bbox.x + bbox.width : 0;
			const y = bbox ? bbox.y : 0;
			return { x, y, w: 240, h: 240 };
		})();

	const drag = useRef<null | { pos: typeof pos; x: number; y: number; resize?: string }>(null);

	useEffect(() => {
		if (pos.x > window.innerWidth - 20 || pos.y > window.innerHeight - 40) moveWindow(parentId, id, { x: 0, y: 0, w: 240, h: 240 });
	});

	useEventListener('mousemove', (e) => {
		if (!drag.current) return;
		const { pos, x: sx, y: sy, resize } = drag.current;
		const { x, y, w, h } = pos;
		const ww = window.innerWidth;
		const wh = window.innerHeight - 25;
		const cx = e.clientX;
		const cy = e.clientY;
		const minsz = 160;

		const mov = (ps: Partial<typeof pos>) => {
			const npos = { ...pos, ...ps };
			if (keepAspectRatio && (ps.w || ps.h)) {
				const sz = Math.max(ps.w ?? 0, ps.h ?? 0, minsz);
				npos.w = npos.h = Math.min(sz, ww - x, wh - y);
			}
			moveWindow(parentId, id, npos);
		};

		if (!resize)
			mov({
				x: clamp(0, ww - w, x + cx - sx),
				y: clamp(0, wh - h, y + cy - sy),
			});
		else if (resize === 's')
			mov({
				h: clamp(minsz, wh - y, h + cy - sy),
			});
		else if (resize === 'e')
			mov({
				w: clamp(minsz, ww - x, w + cx - sx),
			});
		else if (resize === 'se')
			mov({
				w: clamp(minsz, ww - x, w + cx - sx),
				h: clamp(minsz, wh - y, h + cy - sy),
			});
	});

	useEventListener('mouseup', () => {
		drag.current = null;
	});

	// eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/use-memo
	const ctx = useMemo(() => ({ ...context, params: { ...context.params, ...params } }), [context, JSON.stringify(params)]);

	return (
		<div
			className="fixed z-10 bg-bg p-[1px] border overflow-clip"
			style={{ left: pos.x, top: pos.y, width: pos.w, height: pos.h }}
			onDoubleClick={onClose}
			onContextMenu={openContextMenu('layout', { nodeId: parentId })}
			onMouseDown={(e) => {
				drag.current = { pos, x: e.clientX, y: e.clientY };
			}}
		>
			<LayoutContext.Provider value={ctx}>
				<CatchErrors>{children}</CatchErrors>
			</LayoutContext.Provider>
			{onClose && <CloseButton className="absolute z-15 -top-[1px] -right-[1px] bg-bg border" onClick={onClose} />}
			<div
				className="absolute z-11"
				style={{ cursor: 's-resize', bottom: -4, left: 0, width: pos.w, height: 12 }}
				onMouseDown={(e) => {
					drag.current = { pos, x: e.clientX, y: e.clientY, resize: 's' };
					e.stopPropagation();
				}}
			/>
			<div
				className="absolute z-11"
				style={{ cursor: 'e-resize', top: 0, right: -4, width: 12, height: pos.h }}
				onMouseDown={(e) => {
					drag.current = { pos, x: e.clientX, y: e.clientY, resize: 'e' };
					e.stopPropagation();
				}}
			/>
			<div
				className="absolute z-11"
				style={{ cursor: 'se-resize', bottom: -4, right: -4, width: 16, height: 16 }}
				onMouseDown={(e) => {
					drag.current = { pos, x: e.clientX, y: e.clientY, resize: 'se' };
					e.stopPropagation();
				}}
			/>
		</div>
	);
}
