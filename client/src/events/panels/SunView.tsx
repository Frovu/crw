import { sunSources } from '../../api';
import { SimpleSelect } from '../../components/Select';
import { LayoutContext, type ContextMenuProps, type LayoutContextType } from '../../app/layout';
import type { EventsPanel } from '../core/util';
import { useSunMovieQueries } from './sunMovies';
import { useContext, useEffect, useRef } from 'react';
import { getSolarCursor, useSolarState } from '../core/solar';

type Params = {
	sunSource: (typeof sunSources)[number];
};

const defaultParams: Params = {
	sunSource: 'AIA_193',
};

function Menu({ params: { sunSource }, set }: ContextMenuProps<Params>) {
	return (
		<>
			<div className="flex gap-1 items-center pr-0.5">
				Src:
				<SimpleSelect
					className="bg-input-bg"
					value={sunSource}
					onChange={(val) => set('sunSource', val)}
					options={sunSources}
				/>
			</div>
		</>
	);
}

export function Panel() {
	const {
		params: { sunSource },
	} = useContext(LayoutContext)! as LayoutContextType<Params>;
	const view = useSolarState()((st) => st.view);
	const containerRef = useRef<HTMLDivElement>(null);

	// FIXME:
	const days = view ? [...Array((view.end - view.start) / 86400 + 1).keys()].map((i) => view.start + i * 86400) : [null];
	const queries = useSunMovieQueries(days, [sunSource]);
	const isReady = queries.every((q) => !q.isLoading);

	useEffect(() => {
		console.log('mnt');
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

		let curVisible = 0;
		let curIdx = 0;
		const switchVideo = (idx: number) => {
			videos[curVisible]!.style.opacity = '0';
			videos[curVisible]!.currentTime = 0;
			videos[curVisible]!.pause();
			videos[idx]!.style.opacity = '1';
			videos[idx]!.play();
			videos[idx]!.playbackRate = 0.5;

			curVisible = idx;
		};
		switchVideo(0);

		const tick = () => {
			const cursor = getSolarCursor();
			const dayIdx = Math.floor(cursor / 86400) - Math.floor(view.start / 86400);
			if (queries[dayIdx]?.data) {
				const video = videos[dayIdx]!;
				if (!video.seeking && !isNaN(video.duration)) {
					const timestamps = queries[dayIdx].data.timestamps;
					const frameLen = video.duration / timestamps.length;
					let idx = timestamps.findIndex((t) => t && cursor < t);
					if (idx < 0) idx = timestamps.length - 1;
					else if (timestamps[idx + 1] && cursor - timestamps[idx]! > timestamps[idx + 1]! - cursor) idx = idx + 1;

					if (curIdx !== idx) video.currentTime = idx * frameLen;
					curIdx = idx;
				}

				if (curVisible != dayIdx) switchVideo(dayIdx);
			}

			frame = setTimeout(tick, 300);
		};

		let frame = setTimeout(tick, 300);
		return () => clearTimeout(frame);
	}, [queries, isReady, view]);

	return (
		<div ref={containerRef} className="[&>video]:absolute [&>video]:inset-[1px] [&>video]:size-[calc(100%-2px)]">
			{!isReady && <div className="center">LOADING..</div>}
			{isReady && !queries.find((q) => q.data) && <div className="center">NO DATA</div>}
		</div>
	);
}

export const SunView: EventsPanel<Params> = {
	name: 'Sun View',
	Menu,
	Panel,
	defaultParams,
};
