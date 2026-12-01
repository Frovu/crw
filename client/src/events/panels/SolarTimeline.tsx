import { color } from '../../app/app';
import { LayoutContext, useFindNodes, useNodeExists, type ContextMenuProps, type LayoutContextType } from '../../app/layout';
import { NumberInput } from '../../components/Input';
import { useCrowWindowDebounced } from '../../crow/core/crowSettings';
import { font } from '../../plots/common/plotUtil';
import { prettyDate } from '../../util';
import { useFeidCursor } from '../core/eventsState';
import { getSolarCursor, setSpeed, useSolarState, useSolarStore } from '../core/solar';
import type { EventsPanel } from '../core/util';
import { useContext, useEffect, useRef } from 'react';
import { useSunMovieQueries } from './sunMovies';

type Params = {};

const defaultParams: Params = {};

function Menu({ params, set }: ContextMenuProps<Params>) {
	return <></>;
}

export function Panel() {
	const { size } = useContext(LayoutContext)! as LayoutContextType<Params>;
	const sunViewNodes = useFindNodes('Sun View');
	const crowMode = useNodeExists('Crow Controls');
	const crowWindow = useCrowWindowDebounced();
	const { start: feidTime } = useFeidCursor();
	const { speed, view, eventView, userView, cmeExpectedView } = useSolarState()();
	const cursorRef = useRef<HTMLDivElement>(null);
	const cursorTextRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const end = crowMode ? crowWindow.end : Math.floor(feidTime.getTime() / 864e5) * 86400;
	const start = crowMode ? crowWindow.start : end - 86400 * 7;
	const footerH = 12;
	const controlsH = 24;

	const days = [...Array((end - start) / 86400).keys()].map((i) => start + i * 86400);
	const sources = [...new Set(sunViewNodes.map((item) => (item as any).sunSource ?? 'AIA_193'))];
	const queries = useSunMovieQueries(days, sources);
	const colors = days.map((day, i) => {
		const qs = queries.slice(i * sources.length, (i + 1) * sources.length);
		if (qs.find((q) => q.isLoading)) return 'dark';
		const errors = qs.filter((q) => !q.data).length;
		if (errors === 0) return 'text';
		if (errors < sources.length) return 'yellow';
		return 'red';
	});

	useEffect(() => {
		const tick = () => {
			const { view } = useSolarStore.getState();
			if (!cursorRef.current || !cursorTextRef.current || !view) return;
			const cursor = getSolarCursor();
			const left = ((cursor - start) / (end - start)) * size.width;
			// cursorRef.current.style.left = left.toFixed(0) + 'px';
			cursorRef.current.style.transform = `translate3d(${left.toFixed(0)}px, 0, 0)`;
			cursorTextRef.current.textContent = new Date(cursor * 1e3).toISOString().replace('T', ' ').slice(0, 16);

			frame = requestAnimationFrame(tick);
		};
		let frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [size.width, start, end]);

	useEffect(() => {
		console.log('draw');
		const canvas = canvasRef.current;
		const ctx = canvas?.getContext('2d');
		if (!ctx || !canvas) return;

		canvas.width = size.width;
		canvas.height = size.height - controlsH;

		const w = canvas.width;
		const h = canvas.height;
		const x = (t: number) => ((t - start) / (end - start)) * w;

		ctx.clearRect(0, 0, w, h);
		ctx.font = font(11);
		ctx.textBaseline = 'top';
		ctx.fillStyle = color('text', 0.1);
		ctx.fillRect(0, 0, w, h - footerH);
		ctx.fillStyle = color('white');

		for (const [i, day] of days.entries()) {
			ctx.fillStyle = color(colors[i]);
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
	}, [size, start, end, cmeExpectedView, userView, eventView, JSON.stringify(days), JSON.stringify(colors)]);

	return (
		<div className="flex flex-col relative">
			<canvas ref={canvasRef} />
			<div
				ref={cursorRef}
				className="bg-white w-[1px] absolute"
				style={{ left: -1, height: size.height - footerH - controlsH }}
			/>
			<div className="flex items-center h-[24px] border bt-1 text-sm">
				<div ref={cursorTextRef} className="text-dark px-1 text-xs w-32" />
				<div>
					spd:{' '}
					<NumberInput className="w-14 h-4.5" type="number" value={speed} min={1} max={100} onChange={setSpeed} />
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
