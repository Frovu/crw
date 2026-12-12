import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiGet } from '../../util';
import { scaled, axisDefaults, customTimeSplits, font } from '../common/plotUtil';
import type uPlot from 'uplot';
import { ExportableUplot } from '../../events/export/ExportableUplot';
import { color } from '../../app/app';
import { usePlot } from '../../events/core/plot';
import { SolarPlotOverlay } from '../common/BasicPlot';
import type { EventsPanel } from '../../events/core/util';
import { useSolarState } from '../../events/core/solar';

const colors = {
	north: 'green',
	east: 'purple',
	south: 'acid',
	west: 'magenta',
} as const;

function Panel() {
	const params = usePlot();
	const { showGrid } = params;
	const { view: solarView } = useSolarState()();
	const view = solarView ?? params.interval!;

	const [upl, setUpl] = useState<uPlot | null>(null);

	const query = useQuery({
		queryKey: ['CMEHT', view.start, view.end],
		queryFn: () =>
			apiGet<{ time: number; speed: number; width: number; mpa: number; ht: [number, number][] }[]>(
				'events/cme_heighttime',
				{
					from: view.start - 7200,
					to: view.end,
				},
			),
	});

	const plot = useMemo(() => {
		if (query.isLoading) return null;
		const dirColor = (mpa: number) => {
			if (mpa >= 45 && mpa < 135) return colors.east;
			if (mpa >= 135 && mpa < 225) return colors.south;
			if (mpa >= 225 && mpa < 315) return colors.west;
			return colors.north;
		};
		const data = [[], ...(query.data?.map((c) => [0, 1].map((i) => c.ht.map((r) => r[i]))) ?? [])] as any;
		const options = () => {
			const scale = scaled(1);
			const px = (a: number) => a * scale;
			return {
				data,
				mode: 2,
				padding: [scaled(6), scaled(6), 0, 0],
				focus: { alpha: 1 },
				cursor: { focus: { prox: 24 }, drag: { x: false, y: false, setScale: false } },
				hooks: {
					drawAxes: [
						(u) => {
							const { ctx, bbox } = u;
							ctx.save();
							ctx.font = font(px(16));
							ctx.fillStyle = color('bg');
							ctx.strokeStyle = color('grid');
							ctx.lineWidth = 2;
							const x = bbox.left,
								y = px(4),
								w = px(32),
								h = px(32);
							ctx.fillRect(x, y, w, h);
							ctx.fillStyle = color(colors.north);
							ctx.textAlign = 'center';
							ctx.textBaseline = 'top';
							ctx.fillText('N', x + w / 2, y);
							ctx.textBaseline = 'bottom';
							ctx.fillStyle = color(colors.south);
							ctx.fillText('S', x + w / 2, y + h);
							ctx.textBaseline = 'middle';
							ctx.textAlign = 'right';
							ctx.fillStyle = color(colors.west);
							ctx.fillText('W', x + w, y + h / 2);
							ctx.fillStyle = color(colors.east);
							ctx.textAlign = 'left';
							ctx.fillText('E', x, y + h / 2);
							ctx.restore();
						},
					],
				},
				axes: [
					{
						...axisDefaults(showGrid),
						...customTimeSplits(params),
					},
					{
						...axisDefaults(showGrid),
						label: 'Height, Rs',
					},
				],
				scales: {
					x: { range: [view.start + 1800, view.end - 1800] },
					y: { range: (u, min, max) => [2, max] },
				},
				series: [
					{},
					...((query.data?.map((c) => ({
						scale: 'y',
						stroke: color(dirColor(c.mpa)),
						width: scaled(c.width >= 360 ? 3 : c.width >= 120 ? 2 : 1),
					})) as uPlot.Series[]) ?? []),
				],
			} as Omit<uPlot.Options, 'width' | 'height'>;
		};
		return <ExportableUplot {...{ options, data: null as any, onCreate: setUpl }} />;
	}, [query.isLoading, query.data, showGrid, params, view.start, view.end]);

	if (query.isError)
		return (
			<div className="center" style={{ color: color('red') }}>
				FAILED TO LOAD
			</div>
		);
	if (query.isLoading) return <div className="center">LOADING...</div>;
	if (!query.data?.length) return <div className="center">NO LASCO CMEs</div>;
	return (
		<div>
			{plot}
			{upl && <SolarPlotOverlay upl={upl} />}
		</div>
	);
}

export const CMEHeightPlot: EventsPanel<unknown> = {
	name: 'CME Height',
	Panel,
	isPlot: true,
	isSolar: true,
};
