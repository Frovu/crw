import { sunSources } from '../../../api';
import { SimpleSelect } from '../../../components/Select';
import { LayoutContext, type ContextMenuProps, type LayoutContextType } from '../../../app/layout';
import type { EventsPanel } from '../../core/util';
import { cadenceLookAhaed, exportSunMovieFrame, findClosestFrameIdx, sunMovieUri, useSunMovieQueries } from './sunMovies';
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getSolarCursor, useSolarState, useSolarStore } from '../../core/solar';
import { clamp } from '../../../util';
import { Button } from '../../../components/Button';
import { useMediaSource } from './useMediaSource';
import { useSolarOverlay } from './solarOverlay';

type Params = {
	sunSource: (typeof sunSources)[number];
};

const defaultParams: Params = {
	sunSource: 'AIA_193',
};

function Menu({ params: { sunSource }, nodeId, set }: ContextMenuProps<Params>) {
	const dayStart = Math.floor(getSolarCursor() / 86400) * 86400;
	return (
		<>
			<div className="flex gap-1 items-center pr-0.5 pl-8">
				Src:
				<SimpleSelect
					className="bg-input-bg"
					value={sunSource}
					onChange={(val) => set('sunSource', val)}
					options={sunSources}
				/>
			</div>
			<div className="separator" />
			<Button onClick={() => exportSunMovieFrame(nodeId)}>Open frame image</Button>
			<Button onClick={() => window.open(sunMovieUri(dayStart, sunSource), '_blank')}>Open daily video</Button>
		</>
	);
}

export function Panel() {
	const {
		params: { sunSource },
	} = useContext(LayoutContext)! as LayoutContextType<Params>;
	const view = useSolarState()((st) => st.view);
	const videoRef = useRef<HTMLVideoElement>(null);
	const gapMsgRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [overlay, setOverlay] = useState<HTMLCanvasElement | null>(null);

	const day0 = view && Math.floor(view.start / 86400) * 86400;
	const days = view ? [...Array(Math.ceil((view.end - day0!) / 86400)).keys()].map((i) => day0! + i * 86400) : [null];
	const queries = useSunMovieQueries(days, [sunSource]);
	const isReady = queries.every((q) => !q.isLoading);

	const queriesKey = queries.map((q) => q.dataUpdatedAt).join();
	const clips = useMemo(
		() => (!isReady ? [] : queries.map((q) => q.data ?? null)),
		// eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/use-memo
		[queriesKey, days.join(), isReady],
	);
	const source = useMediaSource(clips);

	useSolarOverlay(overlay, videoRef, sunSource as any);

	useLayoutEffect(() => {
		const video = videoRef.current;
		const canvas = canvasRef.current;
		if (!video || !source.src) return;
		video.src = source.src;
		const seekd = () => {
			video.style.visibility = 'visible';
		};
		if (Math.abs(getSolarCursor() - (day0 ?? 0)) < 100) seekd();
		video.addEventListener('seeked', seekd);
		return () => {
			const ctx = canvas?.getContext('2d');
			if (ctx) ctx.drawImage(video, 0, 0, 1000, 1000);
			// Detach video source immediately so browser frees SourceBuffer & GPU memory
			video.style.visibility = 'hidden';
			video.pause();
			video.removeAttribute('src');
			video.load();
			video.removeEventListener('seeked', seekd);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [source.src]);

	useEffect(() => {
		const video = videoRef.current;
		const timestamps = source.timestamps;
		if (!source.isReady || !video || !timestamps) return;

		let storedCadence = 300;

		let gapMessage = false;
		const showGapMessage = (show: boolean, force?: boolean) => {
			if (gapMsgRef.current && (show !== gapMessage || force)) {
				gapMsgRef.current.style.visibility = show ? 'visible' : 'hidden';
				gapMessage = show;
			}
			if (show && !video.paused) video.pause();
			if (!show && video.paused && !video.ended) video.play().catch(() => {});
		};
		showGapMessage(false, true);

		// for (const tst of queries[0].data?.timestamps) {
		// 	console.log(tst && new Date(tst * 1e3).toISOString());
		// }

		const sync = () => {
			const cursor = getSolarCursor();

			// if (!queries[dayIdx]?.data) {
			// 	return showGapMessage(true, dayIdx);
			// }

			const closestFrameIdx = findClosestFrameIdx(cursor, timestamps);
			const closestFrameTime = timestamps[closestFrameIdx].time;

			const isGap = Math.abs((closestFrameTime ?? Infinity) - cursor) > 1800;
			showGapMessage(isGap);

			if (video.seeking || isNaN(video.duration)) return;

			const targetTime = timestamps[closestFrameIdx]?.videoTime ?? video.currentTime;
			const timeLag = targetTime - video.currentTime;

			const { speed } = useSolarStore.getState();
			const frameLen = video.duration / timestamps.length;
			const cadence = cadenceLookAhaed(timestamps, closestFrameIdx) ?? storedCadence;
			const targetRate = ((speed * 1000) / cadence) * frameLen;
			storedCadence = cadence;

			if (speed === 0 && !video.paused) video.pause();

			if (Math.abs(timeLag) > (speed === 0 ? 0.01 : 0.5 * targetRate) || targetRate < 0.1) {
				console.log('timelag =', Math.floor(timeLag / frameLen), 'seeking', targetTime);
				video.currentTime = targetTime;
				video.playbackRate = clamp(targetRate, 0.0625, 16);
			} else {
				const rate = clamp(targetRate + timeLag, 0.0625, 16);
				if (Math.abs(rate - video.playbackRate) > 0.01) {
					video.playbackRate = rate;
				}
			}
		};
		const interval = setInterval(sync, 50);
		return () => clearInterval(interval);
	}, [source]);

	const noData = isReady && !queries.find((q) => q.data);

	return (
		<>
			{!noData && (
				<canvas
					ref={canvasRef}
					width="1000"
					height="1000"
					className="absolute inset-[1px] max-w-[calc(100%-2px)] max-h-[calc(100%-2px)] aspect-square"
				/>
			)}
			<video ref={videoRef} playsInline className="absolute inset-[1px] size-[calc(100%-2px)] object-left-top" />
			<div className="max-w-full max-h-full aspect-square relative">
				{source.src && (
					<div ref={gapMsgRef} className="bg-bg/50 z-5 size-full invisible relative">
						<div className="center">DATA GAP</div>
					</div>
				)}
				{!isReady && !source.isReady && <div className="center text-dark">LOADING...</div>}
				{noData && <div className="center">NO DATA</div>}
			</div>
			<canvas
				ref={setOverlay}
				className="absolute z-10 inset-[1px] max-w-[calc(100%-2px)] max-h-[calc(100%-2px)] aspect-square"
			/>
		</>
	);
}

export const SunView: EventsPanel<Params> = {
	name: 'Sun View',
	Menu,
	Panel,
	defaultParams,
};
