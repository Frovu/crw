import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEventsDebounced, useFeidCursor, useSelectedSource } from './eventsState';
import type { Interval } from '../../plots/common/types';
import { useCompoundTable } from './query';
import { equalValues, useEventsSettings } from './util';
import { getSourceLink, parseFlareFlux } from './sourceActions';
import { persist } from 'zustand/middleware';
import { useTable } from './editableTables';
import { useMemo } from 'react';
import { clamp } from '../../util';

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
		if (cursor > end || cursor < start) {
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
	const cursor = useEventsDebounced('cursor', 500);
	const { start: feidTime, end: feidEnd } = useFeidCursor(true);
	const plotOffsetSolar = useEventsSettings((st) => st.plotOffsetSolar);
	const erupt = useSelectedSource('sources_erupt', true);
	const flrs = useCompoundTable('flare', true);
	const cmes = useCompoundTable('cme', true);

	// 1. Find the first cached query matching the partial prefix
	const matchedQuery = useQueryClient()
		.getQueryCache()
		.findAll()
		.find(
			(q) =>
				q.queryKey[0] === 'plot' &&
				q.queryKey.includes('IMF') &&
				(q.queryKey[1] as any)?.start <= feidTime.getTime() / 1e3 &&
				feidTime.getTime() / 1e3 <= (q.queryKey[1] as any)?.end,
		);

	const plotQuery = useQuery({
		queryKey: matchedQuery?.queryKey ?? [],
		enabled: false,
		queryFn: () => null as null | [(number | null)[], (number | null)[]],
	});

	// eslint-disable-next-line @tanstack/query/exhaustive-deps
	useQuery({
		queryKey: [
			'solarState',
			cmes?.query.dataUpdatedAt,
			flrs?.query.dataUpdatedAt,
			plotQuery.dataUpdatedAt,
			JSON.stringify([erupt, cursor, feidTime, feidEnd, plotOffsetSolar]),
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
				start: (Math.floor((event?.time ?? 0) / 3600) + plotOffsetSolar[0]) * 3600,
				end: (Math.floor((event?.time ?? 0) / 3600) + plotOffsetSolar[1]) * 3600,
			};

			const cmeExpectedTime = (() => {
				const startIdx = plotQuery.data?.[0].findLastIndex((t) => t && t < feidTime.getTime() / 1e3);
				const endIdx = plotQuery.data?.[0].findLastIndex((t) => t && t < feidEnd.getTime() / 1e3);
				if (!plotQuery.data || startIdx! < 0 || endIdx! < 0) return Math.floor(feidTime.getTime() / 36e5) * 3600 - 3.5 * 86400;
				const vmax = plotQuery.data[1]
					.slice(startIdx, Math.min(startIdx! + 8, endIdx!))
					.reduce((prev, cur) => (cur && cur > prev! ? cur : prev), 300);
				return feidTime.getTime() / 1e3 - Math.round(clamp(24, 144, 40000 / vmax!) * 3600);
			})();

			const cmeExpectedView = { start: cmeExpectedTime - 86400, end: cmeExpectedTime + 86400 };

			useSolarStore.setState((state) => {
				state.event = event;
				state.eventView = event && eventView;
				state.cmeExpectedView = cmeExpectedView;
				if (!state.view || !state.userView || state.view.start !== state.userView.start || state.view.end !== state.userView.end)
					state.view = state.eventView ?? cmeExpectedView;
				initSolarCursor(state);
			});
			return true;
		},
	});

	return useSolarStore;
};

export const useSolarFocusTime = () => {
	const { event, view, userView } = useSolarState()();
	if (userView || (!event && view)) return (view!.end + view!.start) / 2;
	return event ? event.time : null;
};

export type RelEvent = {
	time: Date;
	label: string;
	important?: boolean;
};
export const useRelevantSolarEvents = (view: Interval | null) => {
	const erupts = useTable('sources_erupt');
	const flrs = useCompoundTable('flare', true);
	const cmes = useCompoundTable('cme', true);
	const [start, end] = [view?.start, view?.end];

	return useMemo(() => {
		if (start == null || end == null) return { cmes: [], flares: [] };
		const [ectime, eftime] = [erupts.index.cme_time, erupts.index.flr_start];
		const tm = (a: unknown) => (a === null ? NaN : (a as Date).getTime() / 1e3);
		const eru = erupts.data.filter((e) => start <= tm(e[ectime] ?? e[eftime]) && tm(e[ectime] ?? e[eftime]) <= end);
		const [ctime, ftime] = [cmes?.index.time, flrs?.index.start_time];
		const cme = cmes?.data.filter((c) => start <= tm(c[ctime!]) && tm(c[ctime!]) <= end);
		const flr = flrs?.data.filter((f) => start <= tm(f[ftime!]) && tm(f[ftime!]) <= end);

		const flares: RelEvent[] = [];
		for (const row of flr ?? []) {
			const { start_time: time, lon, class: cls, src } = flrs!.entry(row);
			const flux = parseFlareFlux(cls) ?? 0;
			const last = flares.at(-1);
			if (last && Math.abs(tm(last.time) - tm(time)) < 3600) continue;
			if (lon == null || flux < 100) continue;
			if (flux < 1000 && Math.abs(lon) > 45) continue;
			if (src === 'NOA' && lon === 0) continue;
			const important = (Math.abs(lon) < 50 && flux >= 500) || Math.abs(lon) < 20;
			const rnd = Math.round(flux / 100) * 100;
			const label = rnd < 1000 ? 'M' + (rnd / 100).toFixed() : 'X' + (rnd / 1000).toFixed();
			flares.push({ label, important, time });
		}

		const rescmes: RelEvent[] = eru.map((e) => ({ time: (e[ectime] ?? e[eftime]) as Date, label: 'E' }));
		for (const row of cme ?? []) {
			const { time, angular_width: width, src, lon, speed } = cmes!.entry(row);
			if (src !== 'DKI' && src !== 'LSC') continue;
			if (src === 'DKI' && (lon == null || Math.abs(lon) > 60)) continue;
			if (src === 'LSC' && ((width ?? 0) < 50 || (width == 360 && lon == null))) continue;
			if (lon != null && Math.abs(lon) > 80) continue;
			const label = src === 'DKI' ? 'D' : width === 360 ? 'H' : 'L';
			const important = (speed ?? 0) > 800 || label === 'H';
			const found = rescmes.find((en) => Math.abs(tm(en.time) - tm(time)) < 3600);
			if (found && found.label !== 'D') continue;
			if (found) Object.assign(found, { label, time, important });
			else rescmes.push({ label, time, important });
		}

		return { flares, cmes: rescmes };
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [flrs?.query.dataUpdatedAt, cmes?.query.dataUpdatedAt, erupts.updatedAt, start, end]);
};
