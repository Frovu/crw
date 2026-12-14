import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { sourceLabels, type Column, type FeidInfoResponse, type TableDataResponse, type Tables } from '../../api';
import { apiGet } from '../../util';
import { editableTables, setRawData, tableRowAsDict, type EditableTable, type TableRow } from './editableTables';
import { compoundTables, type EruptiveEvent } from './sourceActions';
import { logError, logMessage } from '../../app/app';
import { useMemo } from 'react';

const tablesColumnOrder = {
	flare: ['class', 'start_time', 'lat', 'lon', 'active_region', 'peak_time', 'end_time'],
	cme: ['time', 'speed', 'lat', 'lon', 'angular_width', 'central_angle', 'enlil_id', 'note'],
	icme: ['time'],
	sources_erupt: [
		'flr_start',
		'cme_time',
		'lat',
		'lon',
		'coords_source',
		'cme_speed',
		'flr_source',
		'cme_source',
		'lasco_cme_time',
		'rc_icme_time',
	],
	sources_ch: ['time', 'tag', 'lat', 'b', 'phi', 'area', 'width'],
} as const;

async function fetchTable(entity: keyof Tables, chlog?: boolean) {
	try {
		const { columns, data: rData, changelog } = await apiGet<TableDataResponse>('events', { entity, changelog: !!chlog });
		const data = rData as TableRow[];

		for (const [i, col] of columns.entries()) {
			if (col.dtype === 'time') {
				for (const row of data) {
					if (row[i] === null) continue;
					const date = new Date((row[i] as number) * 1e3);
					row[i] = isNaN(date.getTime()) ? null : date;
				}
			}
		}

		if (entity === 'sources_ch' || entity === 'sources_erupt') {
			const colsNames = new Set(['id', ...tablesColumnOrder[entity], ...columns.map((col) => col.sql_name)]);
			const indexes = [...colsNames.values()].map((name) => columns.findIndex((col) => col.sql_name === name));

			return {
				columns: indexes.map((i) => columns[i]),
				data: data.map((row) => indexes.map((i) => row[i]) as TableRow),
				changelog,
			};
		}

		return { columns, data, changelog };
	} catch (e) {
		console.error(e);
		logError(`Fetching ${entity}: ${e}`);
		throw e;
	}
}

export function useCompoundTable<T extends keyof typeof compoundTables>(which: T, soft = false) {
	const query = useQuery({
		enabled: !soft,
		queryKey: ['compoundTable', which],
		staleTime: Infinity,
		placeholderData: keepPreviousData,
		queryFn: async () => {
			const tables = compoundTables[which];
			const results = await Promise.all(tables.map((t) => fetchTable(t)));
			const sCols = results.map((q) => q.columns);
			const sData = results.map((q) => q.data);
			const pairs = Object.values(sCols).flatMap((cols) => cols.map((col) => [col.sql_name, col]));
			const cols = [...new Map([...(tablesColumnOrder[which].map((cn) => [cn, null]) as any), ...pairs]).values()] as Column[];
			const indexes = tables.map((_, ti) => cols.map((col) => sCols[ti].findIndex((scol) => scol.sql_name === col.sql_name)));
			const data = sData.flatMap((rows, ti) =>
				rows.map((row) => [sourceLabels[tables[ti]], ...indexes[ti].map((idx) => (idx < 0 ? null : row[idx]))]),
			);
			const tIdx = cols.findIndex((col) => col.sql_name === (which === 'flare' ? 'start_time' : 'time')) + 1;
			data.sort((a, b) => (a[tIdx] as Date)?.getTime() - (b[tIdx] as Date)?.getTime());

			const columns = [{ sql_name: 'src', name: 'src', description: '' } as Column, ...cols];
			const index = Object.fromEntries(columns.map((col, i) => [col.sql_name, i])) as {
				[c in keyof EruptiveEvent<T>]: number;
			};

			console.log('%cloaded comp table:', 'color: #0af', which, columns, data);

			return {
				data,
				columns,
				index,
				entry: <V extends (typeof data)[number] | undefined>(row: V): V extends undefined ? undefined : EruptiveEvent<T> =>
					row && tableRowAsDict(row, columns),
			};
		},
		throwOnError: true,
	});
	// eslint-disable-next-line react-hooks/exhaustive-deps
	return useMemo(() => query.data && { ...query.data, query }, [query.data]);
}

export function useTableDataQuery(tbl: keyof Tables, soft = false) {
	return useQuery({
		enabled: !soft,
		staleTime: Infinity,
		placeholderData: keepPreviousData,
		structuralSharing: false,
		queryKey: ['tableData', tbl],
		queryFn: async () => {
			const { columns, data, changelog } = await fetchTable(tbl, tbl === 'feid');
			console.log('%cloaded table:', 'color: #0ff', tbl, columns, data, changelog);
			logMessage('Loaded table: ' + tbl, 'debug');
			if (editableTables.includes(tbl as any)) setRawData(tbl as EditableTable, data, columns, changelog);
			return { columns, data, changelog };
		},
	});
}

export function useFeidInfo() {
	return (
		useQuery({
			queryKey: ['feidInfo'],
			queryFn: async () => {
				const { series, functions, helpers } = await apiGet<FeidInfoResponse>('events/info');
				console.log('%cloaded info:', 'color: #0af', series, functions, helpers);
				return { series, functions, helpers };
			},
		}).data ?? {
			series: [],
			functions: {},
			helpers: {},
		}
	);
}
