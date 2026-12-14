import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { equalValues } from './util';
import { sourceLinks, type ChangelogEntry, type ChangelogResponse, type Column, type StaticColumn, type Tables } from '../../api';
import { useTableDataQuery } from './query';
import { useEventsState } from './eventsState';
import { useMemo } from 'react';
import type { WritableDraft } from 'immer';

export type TableValue = string | number | Date | null;
export type TableRow = [number, ...TableValue[]];

export const editableTables = ['feid', 'feid_sources', 'sources_erupt', 'sources_ch'] as const;
export type EditableTable = keyof Tables & (typeof editableTables)[number];

type TableState<T extends EditableTable> = {
	changes: ChangeValue[];
	created: TableRow[];
	deleted: number[];
	columns: (T extends 'feid' ? Column : StaticColumn)[];
	index: { [c in keyof Tables[T]]: number };
	rawData: TableRow[];
	data: TableRow[];
	changelog: null | ChangelogResponse;
	updatedAt: number;
};
type TablesState = { [t in EditableTable]: TableState<t> };

export type ChangeValue = { id: number; column: string; value: TableValue; silent?: boolean; fast?: boolean };

const defaultSate = Object.fromEntries(
	editableTables.map((t) => [
		t,
		{
			changes: [] as any,
			created: [] as any,
			deleted: [] as any,
			columns: [] as any,
			rawData: [] as any,
			data: [] as any,
			index: {} as any,
			changelog: null,
			updatedAt: 0,
		},
	]),
) as TablesState;

export const useTablesStore = create<TablesState>()(
	immer(() => ({
		...defaultSate,
	})),
);

export const setRawData = (tbl: EditableTable, rdata: TableRow[], columns: Column[], changelog: null | ChangelogResponse) =>
	queueMicrotask(() =>
		useTablesStore.setState((state) => {
			state[tbl].changelog = changelog;
			state[tbl].columns = columns;
			state[tbl].index = Object.fromEntries(columns.map((col, i) => [col.sql_name, i])) as any;
			state[tbl].rawData = rdata;
			renderTableData(state, tbl);
		}),
	);

type Uhhhh = Parameters<Extract<Parameters<typeof useTablesStore.setState>[0], (...args: any[]) => any>>[0];
const renderTableData = (state: Uhhhh, tbl: EditableTable) => {
	const { columns, rawData, deleted, created, changes } = state[tbl];

	const data = [...rawData.map((r) => [...r]), ...created.map((r) => [...r])].filter((r) => !deleted.includes(r[0] as number)) as typeof rawData;

	for (const { id, column, value } of changes) {
		const row = data.find((r) => r[0] === id);
		const columnIdx = columns.findIndex((col) => col.sql_name === column);
		if (row) row[columnIdx] = value;
	}

	if (tbl === 'sources_erupt') {
		const [i1, i2, i3] = (['flr_start', 'cme_time', 'rc_icme_time'] as const).map((name) => state[tbl].index[name]);
		data.sort((a: any, b: any) => (a[i1] ?? a[i2] ?? a[i3]) - (b[i1] ?? b[i2] ?? b[i3]));
	} else if (tbl !== 'feid_sources') {
		const idx = state[tbl].index.time;
		data.sort((a: any, b: any) => a[idx] - b[idx]);
	}

	state[tbl].data = data;
	state[tbl].updatedAt = Date.now();
};

export const tableRowAsDict = <T extends keyof Tables = never>(row: TableValue[], columns: Column[]) =>
	Object.fromEntries(columns.map((c, i) => [c.sql_name, row?.[i] ?? null])) as Tables[T];

const tableApi = <T extends EditableTable>({ columns, data, index }: Pick<TableState<T>, 'columns' | 'data' | 'index'>) => ({
	columns,
	data,
	index,
	entry: <V extends TableValue[] | undefined>(row: V): V extends undefined ? undefined : Tables[T] => row && tableRowAsDict(row, columns),
	getById: (id: number | null) => {
		if (id === null) return null;
		const row = data.find((r) => r[0] === id);
		return row ? tableRowAsDict<T>(row, columns) : null;
	},
});

export const getTable = <T extends EditableTable>(tbl: T) => tableApi(useTablesStore.getState()[tbl]);

export const useTable = <T extends EditableTable>(tbl: T, soft = false) => {
	const query = useTableDataQuery(tbl, soft);
	const columns = useTablesStore((st) => st[tbl].columns);
	const data = useTablesStore((st) => st[tbl].data);
	const index = useTablesStore((st) => st[tbl].index);
	const updatedAt = useTablesStore((st) => st[tbl].updatedAt);

	if (!data && query.isFetched) query.refetch();
	return useMemo(() => ({ ...tableApi({ columns, data, index }), updatedAt }), [columns, data, index, updatedAt]);
};

export const discardChange = (tbl: EditableTable, { column, id }: ChangeValue) =>
	useTablesStore.setState((state) => {
		state[tbl].changes = state[tbl].changes.filter((c) => c.id !== id || column !== c.column);
		renderTableData(state, tbl);
	});

export const discardCreated = (tbl: EditableTable, id: number) =>
	useTablesStore.setState((state) => {
		state[tbl].created = state[tbl].created.filter((r) => r[0] !== id);
		renderTableData(state, tbl);
	});

export const discardDeleted = (tbl: EditableTable, id: number) =>
	useTablesStore.setState((state) => {
		state[tbl].deleted = state[tbl].deleted.filter((did) => did !== id);
		renderTableData(state, tbl);
	});

export const resetChanges = (keepData: boolean) =>
	useTablesStore.setState((state) => {
		for (const tbl of editableTables) {
			state[tbl].changes = [];
			state[tbl].created = [];
			state[tbl].deleted = [];
			if (!keepData) renderTableData(state, tbl);
		}
	});

export const getChangelogEntry = (tbl: EditableTable, eventId: number, columnSql: string) => {
	const { changelog } = useTablesStore.getState()[tbl];

	const forColumn = changelog?.events[eventId]?.[columnSql];

	if (!forColumn) return null;

	return forColumn.map((row) => Object.fromEntries(changelog.fields.map((f, i) => [f, row[i]])) as ChangelogEntry);
};

function deleteEventImpl(tbl: EditableTable, id: number, st: WritableDraft<TablesState>) {
	if (tbl === 'sources_ch' || tbl === 'sources_erupt') {
		const idIdx = st.feid_sources.index['sources_erupt' === tbl ? 'erupt_id' : 'ch_id'];
		const toDelete = st.feid_sources.data?.filter((r) => r[idIdx] === id).map((row) => row[0] as number);
		toDelete.forEach((id) => deleteEventImpl('feid_sources', id, st));
	}

	if (st[tbl].created.find((cr) => cr[0] === id)) {
		st[tbl].created = st[tbl].created.filter((cr) => cr[0] !== id);
		st[tbl].data = st[tbl].data.filter((cr) => cr[0] !== id);
		console.log(
			tbl,
			st[tbl].created.map((t) => t[0]),
			id,
		);
		st[tbl].changes = st[tbl].changes.filter((ch) => ch.id !== id);
		st[tbl].updatedAt = Date.now();
		return;
	}
	st[tbl].deleted = [...st[tbl].deleted, id];
	st[tbl].data = st[tbl].data?.filter((r) => r[0] !== id);
	st[tbl].updatedAt = Date.now();
}

export function deleteEvent(tbl: EditableTable, id: number) {
	useTablesStore.setState((st) => deleteEventImpl(tbl, id, st));
}

export function makeChange(tbl: EditableTable, chgs: ChangeValue | ChangeValue[]) {
	const changes = Array.isArray(chgs) ? (chgs as ChangeValue[]) : [chgs];

	useTablesStore.setState((st) => {
		for (const [i, { id, value, column, fast, silent }] of changes.entries()) {
			const rawRow = st[tbl].rawData.find((r) => r[0] === id);
			const colIdx = st[tbl].columns.findIndex((c) => c.sql_name === column);

			// TODO: handle deleting created entries

			st[tbl].changes = [
				...st[tbl].changes.filter((change) => change.id !== id || column !== change.column),
				...(!equalValues(rawRow?.[colIdx] ?? null, value) ? [{ id, column, value, silent }] : []),
			];

			if (fast || i < changes.length - 1) {
				const row = st[tbl].data!.find((r) => r[0] === id);
				if (row) row[colIdx] = value;
			} else {
				console.log('rendering changes', tbl);
				renderTableData(st, tbl);
			}
		}
	});
}

export function createFeid(row: { time: Date; duration: number }) {
	const id = Date.now() % 1e6;
	useTablesStore.setState((state) => {
		const { columns, created } = state.feid;
		const newRow = [id, ...columns.slice(1).map((col) => row[col.sql_name as keyof typeof row] ?? null)];
		state.feid.created = [newRow as any, ...created];
		renderTableData(state, 'feid');
	});
	return id;
}

export function linkSource(tbl: 'sources_ch' | 'sources_erupt', feidId: number, sourceId?: number) {
	const feidSrcId = (Date.now() % 1e6) + 1e6;
	const id = sourceId ?? Date.now() % 1e6;
	useTablesStore.setState((state) => {
		const { columns, data, created } = state[tbl];

		if (sourceId == null) {
			const newRow = [id, ...columns.slice(1).map(() => null)] as TableRow;
			state[tbl].created = [...created, newRow];
			state[tbl].data = [...data, newRow];
			state[tbl].updatedAt = Date.now();
		}

		const targetIdCol = tbl === 'sources_ch' ? 'ch_id' : 'erupt_id';
		const feidSrcRow = [
			feidSrcId,
			...state.feid_sources.columns.slice(1).map((c) => ({ [targetIdCol]: id, feid_id: feidId })[c.sql_name] ?? null),
		] as TableRow;
		state.feid_sources.created = [...state.feid_sources.created, feidSrcRow];
		state.feid_sources.data = [...state.feid_sources.data, feidSrcRow];
		state.feid_sources.updatedAt = Date.now();

		useEventsState.setState((estate) => {
			estate.modifySourceId = feidSrcId;
		});
	});
	return id;
}

export function makeSourceChanges<T extends 'sources_ch' | 'sources_erupt'>(tbl: T, row: Tables[T]) {
	makeChange(
		tbl,
		Object.entries(row)
			.filter((e) => e[0] !== 'id')
			.map(([column, value]) => ({
				id: row.id,
				column,
				value: value ?? null,
				silent:
					!Object.values(sourceLinks)
						.map((l) => l[0])
						.includes(column as any) && !column.endsWith('source'),
			})),
	);
}
