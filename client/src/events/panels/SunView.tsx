import { sunSources } from '../../api';
import { SimpleSelect } from '../../components/Select';
import { LayoutContext, type ContextMenuProps, type LayoutContextType } from '../../app/layout';
import type { EventsPanel } from '../core/util';
import { cadenceLookAhaed, closestFrameIdx, exportSunMovieFrame, sunMovieUri, useSunMovieQueries } from './sunMovies';
import { useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { getSolarCursor, useSolarState, useSolarStore } from '../core/solar';
import { clamp } from '../../util';
import { Button } from '../../components/Button';
import { useMediaSource } from './useMediaSource';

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
		size,
	} = useContext(LayoutContext)! as LayoutContextType<Params>;
	const view = useSolarState()((st) => st.view);
	const containerRef = useRef<HTMLDivElement>(null);
	const gapMsgRef = useRef<HTMLDivElement>(null);

	const day0 = view && Math.floor(view.start / 86400) * 86400;
	const days = view ? [...Array(Math.ceil((view.end - day0!) / 86400)).keys()].map((i) => day0! + i * 86400) : [null];
	const queries = useSunMovieQueries(days, [sunSource]);
	const isReady = queries.every((q) => !q.isLoading);

	const queriesKey = queries.map((q) => q.dataUpdatedAt).join();
	const clips = useMemo(
		() => (!isReady ? [] : queries.map((q) => q.data ?? null)),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[queriesKey, isReady],
	);
	const source = useMediaSource(clips);

	useLayoutEffect(() => {
		const container = containerRef.current;
		if (!container || !videos) return;
		container.replaceChildren(...videos.filter((v) => v != null));
		const canvas = container.parentElement!.querySelector('canvas');
		const ctx = canvas?.getContext('2d');
		if (!ctx) return;
		return () => {
			const videos = container.querySelectorAll('video');
			const video = Array.from(videos).find((video) => {
				return window.getComputedStyle(video).opacity === '1';
			});
			if (!video) return;
			const w = Math.min(canvas!.width, canvas!.height);
			ctx.drawImage(video, 0, 0, w, w);
		};
	}, [videos]);

	useEffect(() => {}, [queries, isReady]);

	useEffect(() => {
		if (!isReady || !view || !videos?.find((v) => v)) return;

		const firstVideoStartTime = () => {
			if (!queries[0]?.data || !videos[0] || isNaN(videos[0].duration)) return null;
			const timestamps = queries[0].data.timestamps;
			const frameIdx = closestFrameIdx(view.start, timestamps);
			const frameLen = videos[0]!.duration / timestamps.length;
			return frameIdx * frameLen;
		};

		const storedCadence = videos.map(() => 300);
		let curVisible = -1;
		const switchVideo = (idx: number) => {
			if (curVisible === idx) return;
			if (!videos[idx]?.ended && videos[idx]?.paused) videos[idx].play().catch(() => {});
			setTimeout(() => {
				const video = videos[idx];
				const ended = () => {};
				const show = () => {
					for (const [i, video] of videos.entries()) {
						if (!video) continue;
						if (videos[idx]) video.style.opacity = '0';
						video.removeEventListener('ended', ended);
						video.pause();
						video.currentTime = i === 0 ? (firstVideoStartTime() ?? 0) : 0;
					}
					video!.style.opacity = '1';
					console.log('show', idx, video?.currentTime);
					video!.removeEventListener('seeked', show);
					video!.removeEventListener('ended', ended);
				};
				if (video?.seeking) video?.addEventListener('seeked', show);
				else show();
				video?.addEventListener('ended', ended);
			}, 1);
			curVisible = idx;
		};

		let gapMessage = false;
		const showGapMessage = (show: boolean, dayIdx: number, force?: boolean) => {
			if (gapMsgRef.current && (show !== gapMessage || force)) {
				gapMsgRef.current.style.visibility = show ? 'visible' : 'hidden';
				gapMessage = show;
			}
			if (videos[dayIdx]) {
				if (show && !videos[dayIdx].paused) videos[dayIdx].pause();
				if (!show && videos[dayIdx].paused && !videos[dayIdx].ended) videos[dayIdx].play().catch(() => {});
			}
		};
		showGapMessage(false, 0, true);

		// for (const tst of queries[0].data?.timestamps) {
		// 	console.log(tst && new Date(tst * 1e3).toISOString());
		// }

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

			if (Math.abs(timeLag) > (speed === 0 ? 0.01 : frameLen * (speed / 3 + 5))) {
				console.log('timelag =', Math.floor(timeLag / frameLen), 'seeking', targetTime);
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
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [queriesKey, isReady, view, day0, videos]);

	return (
		<>
			<div
				ref={containerRef}
				className="[&>*]:absolute [&>*]:inset-[1px] [&>*]:size-[calc(100%-2px)] [&>*]:object-left-top [&>*]:opacity-0"
			/>
			<video
				ref={videoRef}
				controls
				muted
				playsInline
				className="[&>*]:absolute [&>*]:inset-[1px] [&>*]:size-[calc(100%-2px)] [&>*]:object-left-top [&>*]:opacity-0"
			/>
			{!isReady && <div className="center text-dark">LOADING...</div>}
			{isReady && !queries.find((q) => q.data) && <div className="center">NO DATA</div>}
			<div ref={gapMsgRef} className="size-full relative bg-bg/40 bg-red z-10 hidden">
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
