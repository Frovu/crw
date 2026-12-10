import { color } from '../../../app/app';
import { LayoutContext, useFindNodes, useNodeExists, type ContextMenuProps, type LayoutContextType } from '../../../app/layout';
import { NumberInput, PlotIntervalInput } from '../../../components/Input';
import { useCrowWindowDebounced } from '../../../crow/core/crowSettings';
import { font } from '../../../plots/common/plotUtil';
import { useFeidCursor } from '../../core/eventsState';
import {
	getSolarCursor,
	setSolarCursor,
	setSpeed,
	setUserSpeed,
	setUserView,
	useRelevantSolarEvents,
	useSolarState,
	useSolarStore,
} from '../../core/solar';
import type { EventsPanel } from '../../core/util';
import { useCallback, useContext, useEffect, useRef, useState, type MouseEvent } from 'react';
import { useSunMovieQueries } from './sunMovies';
import { useEventListener } from '../../../util';
import { Button } from '../../../components/Button';
import { FastForward, Pause, Play, StepBack, StepForward } from 'lucide-react';

const defaultParams = {
	showCmes: true,
	showFlares: true,
};

type Params = typeof defaultParams;

function Menu({ Checkbox }: ContextMenuProps<Params>) {
	return (
		<>
			<Checkbox k="showCmes" label="Show CMEs" />
			<Checkbox k="showFlares" label="Show Flares" />
			<div className="separator" />
			<PlotIntervalInput solar={true} />
		</>
	);
}

const mouseX = (e: MouseEvent<HTMLElement>) => e.clientX - (e.target as HTMLElement).parentElement!.getBoundingClientRect().x;

export function Panel() {
	const {
		size: panelSize,
		params: { showCmes, showFlares },
	} = useContext(LayoutContext)! as LayoutContextType<Params>;
	const size = { width: panelSize.width - 2, height: panelSize.height - 2 };
	const sunViewNodes = useFindNodes('Sun View');
	const crowMode = useNodeExists('Crow Controls');
	const crowWindow = useCrowWindowDebounced();
	const { start: feidTime } = useFeidCursor();
	const { speed, userSpeed, view, eventView, userView, cmeExpectedView } = useSolarState()();
	const [userCursor, setCursor] = useState<{ time: number; drag: number | null } | null>(null);

	const cursorRef = useRef<HTMLDivElement>(null);
	const cursorTextRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);

	const end = crowMode ? crowWindow.end : Math.floor(feidTime.getTime() / 864e5) * 86400;
	const start = crowMode ? crowWindow.start : end - 86400 * 7;
	const relEvents = useRelevantSolarEvents({ start, end });
	const headerH = ((showCmes ? 1 : 0) + (showFlares ? 1 : 0)) * 12;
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

	const mouseTime = useCallback(
		(e: MouseEvent<HTMLElement>) => Math.round((start + (mouseX(e) / size.width) * (end - start)) / 60) * 60,
		[size.width, end, start],
	);

	useEffect(() => {
		if (!userView) return;
		if (start >= userView.end || end <= userView.start) setUserView(null);
	}, [start, end, userView]);

	useEventListener('escape', () => setUserView(null));
	useEventListener('keydown', (e: KeyboardEvent) => {
		console.log(e.key);
		if (e.key === ' ') setSpeed(speed === 0 ? userSpeed : 0);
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
		const canvas = canvasRef.current;
		const ctx = canvas?.getContext('2d');
		if (!ctx || !canvas) return;

		canvas.width = size.width;
		canvas.height = size.height - controlsH;

		const w = canvas.width;
		const h = canvas.height;
		const areaH = h - footerH - headerH;
		const x = (t: number) => ((t - start) / (end - start)) * w;

		ctx.clearRect(0, 0, w, h);
		ctx.font = font(11);
		ctx.textBaseline = 'top';
		ctx.lineCap = 'square';
		ctx.fillStyle = color('text', 0.1);
		ctx.fillRect(0, headerH, w, areaH);
		ctx.fillStyle = color('white');

		for (const [i, day] of days.entries()) {
			ctx.fillStyle = color(colors[i]);
			const date = new Date(day * 1e3).getUTCDate().toString().padStart(2, '00');
			ctx.fillText(date, x(day), headerH + areaH + 1);
		}

		for (const [vw, clr, op] of [
			[cmeExpectedView, 'green', 0.2],
			[userView, 'cyan', 0.3],
			[eventView, 'purple', 0.4],
		] as const) {
			if (!vw) continue;
			ctx.fillStyle = color(clr, op);
			const x0 = Math.max(0, x(vw.start));
			const x1 = Math.min(w, x(vw.end));
			ctx.fillRect(x0, headerH, x1 - x0, areaH);
		}

		if (view) {
			ctx.strokeStyle = color('cyan');
			ctx.lineWidth = 1;
			const x0 = x(view.start);
			const x1 = x(view.end);
			ctx.strokeRect(x0, headerH + 1, x1 - x0, areaH - 2);
		}

		ctx.font = font(12);
		for (const { label, time, important } of relEvents.cmes) {
			ctx.fillStyle = color(label === 'E' ? 'green' : important ? 'white' : 'text');
			const x0 = x(time.getTime() / 1e3);
			const tw = ctx.measureText(label).width;
			ctx.fillText(label, x0 - tw / 2, 1);
		}

		for (const { label, time, important } of relEvents.flares) {
			const x0 = x(time.getTime() / 1e3);
			const tw = ctx.measureText(label).width;
			ctx.fillStyle = color('bg');
			ctx.fillRect(x0 - tw / 2 - 4, 12, tw, 12);
			ctx.fillStyle = color(important ? 'white' : 'text');
			ctx.fillText(label, x0 - tw / 2, 12);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		size.width,
		size.height,
		headerH,
		showCmes,
		showFlares,
		relEvents,
		start,
		end,
		cmeExpectedView,
		view,
		userView,
		eventView,
		// eslint-disable-next-line react-hooks/exhaustive-deps
		JSON.stringify(days),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		JSON.stringify(colors),
	]);

	return (
		<div className="flex flex-col relative">
			<div
				onMouseLeave={() => setCursor(null)}
				onMouseDown={(e) => setCursor({ drag: mouseTime(e), time: mouseTime(e) })}
				onMouseMove={(e) => setCursor((curs) => ({ drag: curs?.drag ?? null, time: mouseTime(e) }))}
				onMouseUp={(e) => {
					if (!userCursor?.drag) return;
					const time = mouseTime(e);
					const start = Math.min(userCursor.drag, time);
					const end = Math.max(userCursor.drag, time);
					if (end - start < 3600 * 3) {
						if (!view || time < view.start || view.end < time)
							setUserView({ start: time - 3 * 3600, end: time + 3 * 3600 });
						else setSolarCursor(time);
					} else {
						setUserView({ start, end });
					}
					setCursor({ drag: null, time });
				}}
				onDoubleClick={() => setUserView(null)}
			>
				<canvas ref={canvasRef} />
				{userCursor && (
					<div
						className="bg-active top-0 w-[1px] absolute"
						style={{
							left: Math.round(((userCursor.time - start) / (end - start)) * size.width),
							height: size.height - footerH - controlsH,
						}}
					/>
				)}
				{userCursor?.drag && (
					<div
						className="bg-active/30 top-0 absolute"
						style={{
							left: Math.round(
								((Math.min(userCursor.time, userCursor.drag) - start) / (end - start)) * size.width,
							),
							width: Math.round((Math.abs(userCursor.time - userCursor.drag) / (end - start)) * size.width),
							height: size.height - footerH - controlsH,
						}}
					/>
				)}
				<div
					ref={cursorRef}
					className="bg-white top-0 w-[1px] absolute"
					style={{ left: -1, height: size.height - footerH - controlsH }}
				/>
			</div>
			<div className="flex items-center h-[24px] border bt-1 text-sm">
				<div ref={cursorTextRef} className="text-dark px-1 text-xs w-32" />
				{userCursor && (
					<div className="absolute text-active bg-bg px-1 text-xs w-32">
						{new Date(userCursor.time * 1e3).toISOString().replace('T', ' ').slice(0, 16)}
					</div>
				)}
				<div>
					spd:{' '}
					<NumberInput
						disabled={userSpeed !== speed}
						className="w-14 h-4.5"
						type="number"
						value={speed}
						min={1}
						max={100}
						onChange={setUserSpeed}
					/>
				</div>
				<div className="grow" />
				<div className="flex [&>*]:px-1.5">
					<Button disabled={speed !== 0} onClick={() => setSolarCursor(getSolarCursor() - 300)}>
						<StepBack size={18} strokeWidth={1.5} />
					</Button>
					<Button onClick={() => setSpeed(speed === 0 ? userSpeed : 0)}>
						{speed === 0 ? <Play size={18} strokeWidth={1.5} /> : <Pause size={18} strokeWidth={1.5} />}
					</Button>
					<Button disabled={speed !== 0} onClick={() => setSolarCursor(getSolarCursor() + 300)}>
						<StepForward size={18} strokeWidth={1.5} />
					</Button>
					<Button onMouseDown={() => setSpeed(Math.min(100, userSpeed * 3))} onMouseUp={() => setSpeed(userSpeed)}>
						<FastForward size={18} strokeWidth={1.5} />
					</Button>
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
