import { useContext, useMemo, useRef, type ReactNode } from 'react';
import { CloseButton } from '../components/Button';
import { CatchErrors } from '../components/CatchErrors';
import { useEventListener } from '../util';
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

	useEventListener('mousemove', (e) => {
		if (!drag.current) return;
		const { pos, x: sx, y: sy, resize } = drag.current;
		const { x, y, w, h } = pos;
		const cx = e.clientX;
		const cy = e.clientY;

		const mov = (ps: Partial<typeof pos>) => {
			const npos = { ...pos, ...ps };
			if (keepAspectRatio) npos.w = npos.h = Math.max(npos.w, npos.h);
			moveWindow(parentId, id, npos);
		};

		if (!resize)
			mov({
				x: x + cx - sx,
				y: y + cy - sy,
			});
		else if (resize === 'nw')
			mov({
				x: x + cx - sx,
				y: y + cy - sy,
				w: w + sx - cx,
				h: h + sy - cy,
			});
		else if (resize === 'sw')
			mov({
				x: x + cx - sx,
				w: w + sx - cx,
				h: h + cy - sy,
			});
		else if (resize === 'se')
			mov({
				w: w + cx - sx,
				h: h + cy - sy,
			});
	});

	useEventListener('mouseup', () => {
		drag.current = null;
	});

	// eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/use-memo
	const ctx = useMemo(() => ({ ...context, params: { ...context.params, ...params } }), [context, JSON.stringify(params)]);

	return (
		<div
			className="fixed z-3 bg-bg p-[1px] border "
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
			{onClose && <CloseButton className="absolute z-20 -top-[1px] -right-[1px] bg-bg border" onClick={onClose} />}
			<div
				style={{ position: 'absolute', cursor: 'nw-resize', zIndex: 4, top: -4, left: -4, width: 16, height: 16 }}
				onMouseDown={(e) => {
					drag.current = { pos, x: e.clientX, y: e.clientY, resize: 'nw' };
					e.stopPropagation();
				}}
			/>
			<div
				style={{ position: 'absolute', cursor: 'sw-resize', zIndex: 4, bottom: -4, left: -4, width: 16, height: 16 }}
				onMouseDown={(e) => {
					drag.current = { pos, x: e.clientX, y: e.clientY, resize: 'sw' };
					e.stopPropagation();
				}}
			/>
			<div
				style={{ position: 'absolute', cursor: 'se-resize', zIndex: 4, bottom: -4, right: -4, width: 16, height: 16 }}
				onMouseDown={(e) => {
					drag.current = { pos, x: e.clientX, y: e.clientY, resize: 'se' };
					e.stopPropagation();
				}}
			/>
		</div>
	);
}
