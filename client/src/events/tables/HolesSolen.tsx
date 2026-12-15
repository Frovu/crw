import { useEffect, useState } from 'react';
import { useEventsContextMenu } from '../../app/app';
import { EventsTable } from './Table';
import { equalValues, valueToString } from '../core/util';
import { useFeidCursor, useSelectedSource, useCurrentFeidSources, useEntityCursor } from '../core/eventsState';
import { linkHoleSourceEvent, unlinkHoleSourceEvent } from '../core/sourceActions';
import { cn, dispatchCustomEvent, prettyDate } from '../../util';
import { Button } from '../../components/Button';
import { useTableDataQuery } from '../core/query';
import { tableRowAsDict } from '../core/editableTables';
import { getSolarCursor, useSolarFocusTime } from '../core/solar';
import { Window } from '../../app/LayoutWindow';

const SOLEN_PNG_SINCE = new Date(Date.UTC(2015, 12, 12));
const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

function Menu() {
	const menu = useEventsContextMenu<'solen_holes'>();
	const { id: feidId } = useFeidCursor();
	const ch = menu?.event;
	const chSrc = useSelectedSource('sources_ch');

	const isLinked = ch && chSrc && equalValues(ch.tag, chSrc.tag);

	return !ch ? null : (
		<>
			<Button className={cn(chSrc?.tag && 'text-dark')} onClick={() => feidId && linkHoleSourceEvent('solen_holes', ch, feidId)}>
				Link solen CH
			</Button>
			{isLinked && <Button onClick={() => unlinkHoleSourceEvent('solen_holes')}>Unlink solen CH</Button>}
		</>
	);
}

function SolenDiskView({ location, focusTime }: { location: string; focusTime: number }) {
	const isSouth = location === 'southern';
	const isNorth = location === 'northern';

	const curs = getSolarCursor();
	const val = Math.abs(curs - focusTime) > 86400 * 3 ? focusTime : curs;
	const [day, setDay] = useState(Math.floor(val / 86400 - 1) * 86400);
	const date = new Date(day * 1e3);

	useEffect(() => {
		const interv = setInterval(() => {
			const curs = getSolarCursor();
			const val = Math.abs(curs - focusTime) > 86400 * 3 ? focusTime : curs;
			setDay(Math.floor(val / 86400 - 1) * 86400);
		}, 300);
		return () => clearInterval(interv);
	}, [focusTime]);

	const ext = date >= SOLEN_PNG_SINCE ? 'png' : 'jpg';
	const [y, m, d] = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()];
	const imgUrl =
		`https://solen.info/solar/old_reports/${y}/${months[m!]}/images/` +
		`AR_CH_${y}${(m! + 1).toString().padStart(2, '00')}${d!.toString().padStart(2, '00')}.${ext}`;

	return (
		<div className="relative w-full h-full">
			<img
				className={cn('absolute inset-0 w-full h-full object-cover object-center scale-125')}
				style={{ objectPosition: `50% ${isSouth ? 80 : isNorth ? 20 : 50}%` }}
				alt=""
				src={imgUrl}
				draggable={false}
			></img>
			<a
				className="absolute -right-0.5 -bottom-0.5 z-3 !text-orange-400 bg-black px-1"
				target="_blank"
				rel="noreferrer"
				href={imgUrl}
				onClick={(e) => e.stopPropagation()}
			>
				≈{prettyDate(new Date(date.getTime() + 864e5), true)}
			</a>
		</div>
	);
}

function Panel() {
	const { row: feid, id: feidId } = useFeidCursor();
	const query = useTableDataQuery('solen_holes');
	const sourceCh = useSelectedSource('sources_ch');
	const sources = useCurrentFeidSources();
	const anySourceCh = sourceCh ?? sources.find((s) => s.ch)?.ch;
	const focusTime = useSolarFocusTime();
	const cursor = useEntityCursor('solen_holes');

	if (!query.data?.data.length) return <div className="center">LOADING..</div>;

	const { data, columns } = query.data;
	const solenRow = cursor ? data[cursor.row] : anySourceCh?.tag && data.find((row) => equalValues(row[0], anySourceCh?.tag));
	const solenCh = solenRow ? tableRowAsDict<'solen_holes'>(solenRow, columns) : null;

	const focusIdx = focusTime == null ? data.length : data.findIndex((r) => (r[1] as Date)?.getTime() > focusTime * 1e3);

	return (
		<>
			{solenCh && (
				<Window id="solen" onClose={() => dispatchCustomEvent('escape')}>
					<SolenDiskView key={focusTime} location={solenCh.location} focusTime={solenCh.time.getTime() / 1e3} />
					<div className={cn('absolute left-0 z-3 -top-[2px] !text-orange-400 bg-black px-1 text-lg')}>
						<b>{solenCh?.tag}</b>
					</div>
				</Window>
			)}
			<EventsTable
				{...{
					entity: 'solen_holes',
					data,
					columns,
					focusIdx,
					onKeydown: (e) => {
						if (cursor && solenCh && ['+', '='].includes(e.key)) return feidId && linkHoleSourceEvent('solen_holes', solenCh, feidId);
						if (cursor && e.key === '-') return unlinkHoleSourceEvent('solen_holes');
					},
					onClick: (e, row, column) => {
						if (feidId != null && column.name === 'tag') {
							const ch = tableRowAsDict<'solen_holes'>(row, columns);
							linkHoleSourceEvent('solen_holes', ch, feidId);
							return true;
						}
					},
					rowClassName: (row) => {
						const ch = tableRowAsDict<'solen_holes'>(row, columns);
						const linkedToThisCH = equalValues(sourceCh?.tag, ch.tag);
						if (linkedToThisCH) return 'text-cyan';
						const linkedToThisFEID = sources.find((s) => equalValues(s.ch?.tag, ch.tag));
						const orange = !linkedToThisFEID && (feid?.s_description as string)?.includes(ch.tag);
						if (orange) return 'text-orange';
					},
					cellContent: (val, column) => {
						const value = valueToString(val);
						return column.name === 'tag' ? value.slice(2) : column.name === 'time' ? value.slice(5, 10) : value;
					},
				}}
			/>
		</>
	);
}

export const SolenHoles = {
	name: 'Solen Holes',
	Panel,
	Menu,
};
