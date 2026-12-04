import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { useQuery } from '@tanstack/react-query';
import { useEventsDebounced, useFeidCursor, useSelectedSource } from './eventsState';
import type { Interval } from '../../plots/common/types';
import { useCompoundTable } from './query';
import { equalValues, useEventsSettings } from './util';
import { getSourceLink } from './sourceActions';
import { persist } from 'zustand/middleware';

export type SolarEventInfo = {
	time: number;
	label: string;
	lat?: number | null;
	lon?: number | null;
	angle?: number | null;
	width?: number | null;
};

const defaultState = {
	speed: 10,
	userSpeed: 10,
	cmeExpectedView: null as Interval | null,
	eventView: null as Interval | null,
	event: null as SolarEventInfo | null,
	userView: null as Interval | null,
	view: null as Interval | null,
};

let cursor = 0;
let cursorInterv: ReturnType<typeof setInterval>;

type Store = typeof defaultState;

export const useSolarStore = create<Store>()(
	immer(
		persist(
			() => ({
				...defaultState,
			}),
			{
				name: 'feid:solarState',
				partialize: ({ userSpeed, speed }) => ({ userSpeed, speed }),
			},
		),
	),
);

export const initSolarCursor = (state: Store) => {
	clearInterval(cursorInterv);
	if (!state.view) return;
	const { start, end } = state.view;
	if (cursor < start || cursor > end) {
		cursor = start;
	}
	const spd = state.speed;

	cursorInterv = setInterval(() => {
		cursor += spd * 20;
		if (cursor > end) {
			cursor = start;
		}
	}, 20);
};

export const getSolarCursor = () => cursor;
export const setSolarCursor = (val: number) => {
	cursor = val;
};

export const setSpeed = (spd: number | null) =>
	useSolarStore.setState((state) => {
		state.speed = spd ?? state.userSpeed ?? 10;
		initSolarCursor(state);
	});

export const setUserSpeed = (spd: number | null) =>
	useSolarStore.setState((state) => {
		state.speed = state.userSpeed = spd ?? state.speed;
		initSolarCursor(state);
	});

export const setUserView = (view: Interval | null) =>
	useSolarStore.setState((state) => {
		state.userView = view;
		state.view = view ?? state.eventView ?? state.cmeExpectedView;
		initSolarCursor(state);
	});

export const useSolarState: () => typeof useSolarStore = () => {
	const cursor = useEventsDebounced('cursor', 1000);
	const { start: feidTime } = useFeidCursor(true);
	const plotOffsetSolar = useEventsSettings((st) => st.plotOffsetSolar);
	const erupt = useSelectedSource('sources_erupt', true);
	const flrs = useCompoundTable('flare', true);
	const cmes = useCompoundTable('cme', true);

	// eslint-disable-next-line @tanstack/query/exhaustive-deps
	useQuery({
		queryKey: [
			'solarState',
			cmes?.query.dataUpdatedAt,
			flrs?.query.dataUpdatedAt,
			JSON.stringify([erupt, cursor, feidTime, plotOffsetSolar]),
		],
		queryFn: () => {
			const event: SolarEventInfo | null = (() => {
				const cme = (() => {
					if (!cmes) return null;
					if (cursor?.entity === 'cme') return cmes.entry(cmes.data[cursor.row]);
					if (!erupt) return null;
					const link = getSourceLink('cme', 'LSC');
					const idColIdx = cmes.index[link.id]!;
					const found = cmes.data.find((row) => row[0] === 'LSC' && equalValues(row[idColIdx], erupt[link.link]));
					return found ? cmes.entry(found) : null;
				})();

				if (flrs && cursor?.entity === 'flare') {
					const { start_time: time, lat, lon, src, class: cls } = flrs.entry(flrs.data[cursor.row]);
					return { time: time.getTime() / 1e3, lat, lon, label: `${src} ${cls}` };
				}

				if (cme) {
					const { time, lat, lon, src } = cme;
					const angle = cme.central_angle ?? cme.measurement_angle;
					return { time: time.getTime() / 1e3, lat, lon, label: `${src} CME`, angle, width: cme.angular_width };
				}

				if (erupt) {
					const { cme_time, flr_start, lat, lon, coords_source } = erupt;
					const time = ((flr_start ?? cme_time)?.getTime() ?? 0) / 1e3;
					return { time, lat, lon, label: `${coords_source} ERU` };
				}

				return null;
			})();

			const eventView = {
				start: Math.floor((event?.time ?? 0) / 3600 - plotOffsetSolar[0]) * 3600,
				end: Math.floor((event?.time ?? 0) / 3600 + plotOffsetSolar[1]) * 3600,
			};
			// TODO: cme expected time
			const cmeExpectedTime = Math.floor((feidTime.getTime() ?? 0) / 36e5) * 3600 - 4 * 86400;
			const cmeExpectedView = { start: cmeExpectedTime - 86400, end: cmeExpectedTime + 86400 };

			useSolarStore.setState((state) => {
				state.event = event;
				state.eventView = event && eventView;
				state.cmeExpectedView = cmeExpectedView;
				if (
					!state.view ||
					!state.userView ||
					state.view.start !== state.userView.start ||
					state.view.end !== state.userView.end
				)
					state.view = state.eventView ?? cmeExpectedView;
				initSolarCursor(state);
			});

			return true;

			// const flrTidx = flr?.columns.findIndex((col) => col.sql_name === 'start_time');
			// const flrStart = (row: any) => row[flrTidx!].getTime() / 1e3;
			// const flares = flr?.data
			// 	.filter((row) => start <= flrStart(row) && flrStart(row) <= end)
			// 	.map((row) => flr.entry(row));

			// const flrs = new Map();
			// for (const flare of flares ?? []) {
			// 	const { start_time: time, src } = flare;
			// 	const k = (time as any).getTime();
			// 	const old = flrs.get(k);
			// 	flrs.set(k, {
			// 		sources: [...(old?.sources ?? []), src],
			// 		flare: old?.flare ?? flare,
			// 		time,
			// 	});
			// }
		},
	});

	return useSolarStore;
};
