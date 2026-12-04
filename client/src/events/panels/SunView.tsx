import { sunSources } from '../../api';
import { SimpleSelect } from '../../components/Select';
import { LayoutContext, type ContextMenuProps, type LayoutContextType } from '../../app/layout';
import type { EventsPanel } from '../core/util';
import { cadenceLookAhaed, closestFrameIdx, exportSunMovieFrame, sunMovieUri, useSunMovieQueries } from './sunMovies';
import { useContext, useEffect, useRef } from 'react';
import { getSolarCursor, useSolarState, useSolarStore } from '../core/solar';
import { clamp } from '../../util';
import { Button } from '../../components/Button';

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
	const containerRef = useRef<HTMLDivElement>(null);
	const gapMsgRef = useRef<HTMLDivElement>(null);

	const day0 = view && Math.floor(view.start / 86400) * 86400;
	const days = view ? [...Array(Math.ceil((view.end - day0!) / 86400)).keys()].map((i) => day0! + i * 86400) : [null];
	const queries = useSunMovieQueries(days, [sunSource]);
	const isReady = queries.every((q) => !q.isLoading);

	useEffect(() => {
		const container = containerRef.current;
		if (!container || !isReady) return;
		container.replaceChildren();
		for (const q of queries) {
			if (q.data) container.appendChild(q.data.video);
		}
	}, [queries, isReady]);

	useEffect(() => {
		const videos = queries.map((q) => q.data?.video);
		if (!isReady || !view || !videos.find((v) => v)) return;

		const firstVideoStartTime = (() => {
			if (!queries[0]?.data) return null;
			const timestamps = queries[0].data.timestamps;
			const frameIdx = closestFrameIdx(view.start, timestamps);
			const frameLen = videos[0]!.duration / timestamps.length;
			return frameIdx * frameLen;
		})();

		const storedCadence = videos.map(() => 300);
		let curVisible = -1;
		const switchVideo = (idx: number) => {
			if (curVisible === idx) return;
			for (const [i, video] of videos.entries()) {
				if (!video || i === idx) continue;
				if (videos[idx]) video.style.opacity = '0';
				video.pause();
				video.currentTime = i === 0 ? (firstVideoStartTime ?? 0) : 0;
			}
			if (videos[idx]) videos[idx].style.opacity = '1';
			if (!videos[idx]?.ended && videos[idx]) videos[idx].play();
			curVisible = idx;
		};

		let gapMessage = false;
		const showGapMessage = (show: boolean, dayIdx: number, force?: boolean) => {
			if (gapMsgRef.current && (show !== gapMessage || force)) {
				console.log('show', show);
				gapMsgRef.current.style.visibility = show ? 'visible' : 'hidden';
				gapMessage = show;
			}
			if (videos[dayIdx]) {
				if (show && !videos[dayIdx].paused) videos[dayIdx].pause();
				if (!show && videos[dayIdx].paused && !videos[dayIdx].ended) videos[dayIdx].play();
			}
		};
		showGapMessage(false, 0, true);

		const sync = (forceIdx?: number) => {
			const cursor = getSolarCursor();
			const dayIdx = forceIdx ?? Math.floor((cursor - day0!) / 86400);

			switchVideo(dayIdx);
			if (!queries[dayIdx]?.data) {
				return showGapMessage(true, dayIdx);
			}
			showGapMessage(false, dayIdx);

			const timestamps = queries[dayIdx].data.timestamps;
			const targetFrameIdx = closestFrameIdx(cursor, timestamps);
			const closestTimestamp = timestamps[targetFrameIdx];

			const isGap = Math.abs((closestTimestamp ?? Infinity) - cursor) > 60 * 30;
			if (isGap) showGapMessage(true, dayIdx);

			const video = videos[dayIdx]!;
			if (video.seeking || isNaN(video.duration)) return;
			const frameLen = video.duration / timestamps.length;
			const targetTime = targetFrameIdx * frameLen;
			const timeLag = targetTime - video.currentTime;

			const { speed } = useSolarStore.getState();
			const cadence = cadenceLookAhaed(timestamps, targetFrameIdx) ?? storedCadence[dayIdx];
			const targetRate = ((speed * 1000) / cadence) * frameLen;
			storedCadence[dayIdx] = cadence;

			if (speed === 0 && !video.paused) video.pause();

			if (Math.abs(timeLag) > (speed === 0 ? 0 : frameLen * (speed / 3 + 5)) || isGap) {
				console.log('timelag =', Math.floor(timeLag * 10) / 10, Math.floor(timeLag / frameLen), 'seeking');
				video.currentTime = targetTime;
				video.playbackRate = clamp(targetRate, 0.0625, 16);
			} else {
				const rate = clamp(targetRate + timeLag, 0.0625, 16);
				if (Math.abs(rate - video.playbackRate) > 0.01) {
					video.playbackRate = rate;
				}
			}

			const msUntilEnd = ((video.duration - video.currentTime) / video.playbackRate) * 1000;
			if (msUntilEnd < 50) {
				setTimeout(sync, msUntilEnd + 10);
			}
		};

		const interval = setInterval(sync, 50);
		return () => clearInterval(interval);
	}, [queries, isReady, view, day0]);

	return (
		<>
			<div ref={containerRef} className="[&>video]:absolute [&>video]:inset-[1px] [&>video]:size-[calc(100%-2px)]" />
			{!isReady && <div className="center text-dark">LOADING...</div>}
			{isReady && !queries.find((q) => q.data) && <div className="center">NO DATA</div>}
			<div ref={gapMsgRef} className="size-full relative bg-bg/60 z-10">
				<div className="center">DATA GAP</div>
			</div>
		</>
	);
}

export const SunView: EventsPanel<Params> = {
	name: 'Sun View',
	Menu,
	Panel,
	defaultParams,
};
