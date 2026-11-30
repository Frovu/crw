import { sunSources } from '../../api';
import { SimpleSelect } from '../../components/Select';
import { LayoutContext, type ContextMenuProps, type LayoutContextType } from '../../app/layout';
import type { EventsPanel } from '../core/util';
import { useSunMovie } from './sunMovies';
import { useContext } from 'react';

type Params = {
	sunSource: (typeof sunSources)[number];
};

const defaultParams: Params = {
	sunSource: 'AIA_193',
};

function Menu({ params, set }: ContextMenuProps<Params>) {
	const para = { ...defaultParams, ...params };
	const { sunSource } = para;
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
	const time = 1764547200;

	const { videoUrl, timestamps } = useSunMovie(time, sunSource);
	console.log(timestamps, videoUrl);
	return <div>{videoUrl && <video src={videoUrl} autoPlay controls></video>}</div>;
}

export const SunView: EventsPanel<Params> = {
	name: 'Sun View',
	Menu,
	Panel,
	defaultParams,
};
