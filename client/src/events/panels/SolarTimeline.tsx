import { color } from '../../app/app';
import { LayoutContext, useNodeExists, type ContextMenuProps, type LayoutContextType } from '../../app/layout';
import { NumberInput } from '../../components/Input';
import { useCrowWindowDebounced } from '../../crow/core/crowSettings';
import { font } from '../../plots/common/plotUtil';
import { prettyDate, useSize } from '../../util';
import { useFeidCursor } from '../core/eventsState';
import { useSolarState } from '../core/solar';
import type { EventsPanel } from '../core/util';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';

type Params = {};

const defaultParams: Params = {};

function Menu({ params, set }: ContextMenuProps<Params>) {
	return <></>;
}

export function Panel() {
	const { size } = useContext(LayoutContext)! as LayoutContextType<Params>;
	const crowMode = useNodeExists('Crow Controls');
	const crowWindow = useCrowWindowDebounced();
	const { start: feidTime } = useFeidCursor();
	const { speed, cursor, view, eventView, userView, cmeExpectedView } = useSolarState()();
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const end = crowMode ? crowWindow.end : Math.floor(feidTime.getTime() / 86e5) * 86400;
	const start = crowMode ? crowWindow.start : end - 86400 * 7;

	console.log(cursor, view, eventView, userView, cmeExpectedView);

	useEffect(() => {
		const canvas = canvasRef.current;
		const ctx = canvas?.getContext('2d');
		if (!ctx || !canvas) return;

		canvas.width = size.width;
		canvas.height = size.height - 24;

		const w = canvas.width;
		const h = canvas.height;
		const footerH = 12;
		const x = (t: number) => ((t - start) / (end - start)) * w;

		ctx.clearRect(0, 0, w, h);
		ctx.font = font(11);
		ctx.textBaseline = 'top';
		ctx.fillStyle = color('text', 0.1);
		ctx.fillRect(0, 0, w, h - footerH);
		ctx.fillStyle = color('white');

		for (let day = start; day < end; day += 86400) {
			const date = new Date(day * 1e3).getUTCDate().toString().padStart(2, '00');
			ctx.fillText(date, x(day), h - footerH);
		}

		for (const [vw, clr, op] of [
			[cmeExpectedView, 'green', 0.2],
			[userView, 'blue', 0.5],
			[eventView, 'peach', 0.5],
		] as const) {
			if (!vw) continue;
			ctx.fillStyle = color(clr, op);
			const x0 = Math.max(0, x(vw.start));
			const x1 = Math.min(w, x(vw.end));
			console.log(x0, w, clr, start, prettyDate(start), prettyDate(vw.start));
			ctx.fillRect(x0, 0, x1 - x0, h - footerH);
		}
	}, [size, start, end, cmeExpectedView, userView, eventView]);

	return (
		<div className="flex flex-col">
			<canvas ref={canvasRef} />
			<div className="flex items-center h-[24px] border bt-1">
				<div className="text-dark text-center text-sm w-40">{prettyDate(cursor)}</div>
				<div>
					spd: <NumberInput className="w-14 h-4.5" type="number" value={speed} onChange={() => {}} />
				</div>
			</div>
		</div>
	);
}

export const SolarTimeline: EventsPanel<Params> = {
	name: 'Solar Timeline',
	Menu,
	Panel,
	defaultParams,
};
