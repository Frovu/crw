import { sunSources } from '../../api';
import { SimpleSelect } from '../../components/Select';
import { LayoutContext, type ContextMenuProps, type LayoutContextType } from '../../app/layout';
import type { EventsPanel } from '../core/util';
import { useSunMovie } from './sunMovies';
import { useContext, useEffect, useRef, useState } from 'react';
import { useSolarState } from '../core/solar';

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
	const { cursor } = useSolarState()();
	const [, trigger] = useState(0);
	const videoRef = useRef<HTMLVideoElement>(null);
	const day = cursor == null ? null : Math.floor(cursor / 86400) * 86400;

	const { videoUrl, timestamps } = useSunMovie(day, sunSource);

	useEffect(() => {
		const video = videoRef.current;
		if (!video || !timestamps || !cursor || isNaN(video.duration)) return;
		if (video.seeking) return;
		const frameLen = video.duration / timestamps.length;
		let idx = timestamps.findIndex((t) => t && cursor < t);
		if (idx < 0) idx = timestamps.length - 1;
		else if (timestamps[idx + 1] && cursor - timestamps[idx]! > timestamps[idx + 1]! - cursor) idx = idx + 1;

		video.currentTime = idx * frameLen;
		console.log(cursor, idx, timestamps.length, timestamps);
	}, [cursor, timestamps]);

	return <div>{videoUrl && <video ref={videoRef} src={videoUrl} />}</div>;
}

export const SunView: EventsPanel<Params> = {
	name: 'Sun View',
	Menu,
	Panel,
	defaultParams,
};
