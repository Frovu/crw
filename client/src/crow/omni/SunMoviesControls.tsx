import { useMutation, useQuery } from '@tanstack/react-query';
import { sunSources, sunStatus } from '../../api';
import { Button } from '../../components/Button';
import { useCrowWindowDebounced } from '../core/crowSettings';
import { apiGet, apiPost, cn, prettyDate } from '../../util';
import { logError } from '../../app/app';

type Source = (typeof sunSources)[number];
type Status = (typeof sunStatus)[number];

const COLOR: { [k in Status]: string } = {
	missing: 'bg-crimson/80',
	init: 'bg-text',
	waiting: 'bg-skyblue',
	building: 'bg-blue',
	downloading: 'bg-purple',
	processing: 'bg-yellow',
	transcoding: 'bg-green',
	ready: 'bg-green/50',
};

export function SunMoviesControls() {
	const { start, end } = useCrowWindowDebounced();

	const query = useQuery({
		queryKey: ['sunControls', start, end],
		queryFn: async (ctx) => {
			const data = await apiGet<{ time: number[] } & { [k in Source]: Status[] }>('omni/sun/coverage', {
				from: start,
				to: end,
			});

			if (!sunSources.find((src) => data?.[src].find((sta) => sta !== 'missing' && sta !== 'ready'))) {
				ctx.client.invalidateQueries({ queryKey: ['sun'] });
				console.log('sun controls =>', data);
			}

			return data;
		},
		refetchInterval: (query) => {
			if (sunSources.find((src) => query.state.data?.[src].find((sta) => sta !== 'missing' && sta !== 'ready')))
				return 500;
			return false;
		},
	});

	const { mutate: obtain } = useMutation({
		mutationFn: ({
			overwrite,
			sources,
			start,
			end,
		}: {
			sources: readonly Source[];
			start: number;
			end: number;
			overwrite?: boolean;
		}) =>
			apiPost('omni/sun/coverage', {
				from: start,
				to: end,
				sources,
				overwrite,
			}),
		onSuccess: () => query.refetch(),
		onError: (err: Error) => logError(err.toString()),
	});

	return (
		<>
			<div className="flex flex-wrap pl-0.5 gap-0.5">
				{(['*ALL', ...sunSources] as const).map((src) => (
					<Button
						key={src}
						variant="default"
						className="min-w-20 max-w-26"
						onClick={() => obtain({ sources: src === '*ALL' ? sunSources : [src], start, end })}
					>
						{src}
					</Button>
				))}
			</div>
			<div className="overflow-y-scroll pt-1 pr-1">
				{query.data &&
					sunSources.map((source) => (
						<div key={source} className="flex items-center">
							<div className="w-24 text-center">{source}</div>
							{query.data[source].map((status, i) => (
								<div
									onDoubleClick={() =>
										obtain({
											sources: [source],
											start: query.data.time[i],
											end: query.data.time[i] + 1,
											overwrite: true,
										})
									}
									key={source + i}
									title={`${prettyDate(query.data.time[i])} ${source}: ${status}`}
									className={cn('h-8 grow hover:opacity-90', COLOR[status])}
								></div>
							))}
						</div>
					))}
			</div>
		</>
	);
}
