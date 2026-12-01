import AppLayout from '../app/Layout';
import type { ContextMenuProps, LayoutsMenuDetails } from '../app/layout';
import { cn, useEventListener } from '../util';
import type { EventsPanel } from './core/util';
import { useEventsSettings } from './core/util';

import { Bolt, ChartLine, ChartNoAxesColumn, ChartSpline, Sun, Table } from 'lucide-react';
import { useContextMenuStore } from '../app/app';
import { ColorsSettings } from '../app/Colors';
import { Button } from '../components/Button';
import { EventsCheckbox } from '../components/Checkbox';
import { PlotIntervalInput } from '../components/Input';
import { OmniControls } from '../crow/omni/OmniControls';
import { CrowControls } from '../crow/panels/CrowControls';
import { RSMPlot } from '../plots/time/CirclesPlot';
import { defaultPlotParams } from '../plots/common/types';
import { Correlation } from '../plots/stat/Correlate';
import { EventsHistory } from '../plots/stat/EventsHistory';
import { Histogram } from '../plots/stat/Histogram';
import { SuperposedEpochs } from '../plots/stat/SuperposedEpochs';
import { CMEHeightPlot } from '../plots/time/CMEHeight';
import { CustomPlot } from '../plots/time/CustomPlot';
import { GeomagnPlot } from '../plots/time/Geomagn';
import { GSMPlot } from '../plots/time/GSM';
import { IMFPlot } from '../plots/time/IMF';
import { SatParticlesPlot } from '../plots/time/Particles';
import { SWPlasmaPlot } from '../plots/time/SW';
import { SWTypesPlot } from '../plots/time/SWTypes';
import { XraysPlot } from '../plots/time/XRays';
import { renderPlotInANewTab } from './export/exportablePlots';
import { ExportControls } from './export/ExportControls';
import { ExportPreview } from './export/ExportPreview';
import { InsertControls } from './insert/Insert';
import { ENLILView } from './panels/ENLIL';
import { FeidTable } from './panels/FeidPanel';
import { SunView } from './panels/SunView';
import { SFTFlare } from './panels/SFTFlare';
import { SWPCHint } from './panels/SWPC';
import { EruptionsTable } from './tables/Eruptions';
import { CMETable, FlaresTable, ICMETable } from './tables/EruptiveEntity';
import { ChimeraHoles } from './tables/HolesChimera';
import { SolenHoles } from './tables/HolesSolen';
import { HolesTable } from './tables/HolesSrc';
import CrowController from '../crow/core/CrowController';
import { RSMHourPlot } from '../crow/rsm/RSMHourPlot';
import { CorrelationCrow } from '../plots/stat/CorrelateCrow';
import { SolarTimeline } from './panels/SolarTimeline';

const panels: EventsPanel<any>[] = [
	GSMPlot,
	IMFPlot,
	SWPlasmaPlot,
	SWTypesPlot,
	GeomagnPlot,
	RSMPlot,
	CustomPlot,
	Correlation,
	CorrelationCrow,
	Histogram,
	SuperposedEpochs,
	EventsHistory,
	SatParticlesPlot,
	CMEHeightPlot,
	XraysPlot,
	RSMHourPlot,
	SolarTimeline,
	SunView,
	ENLILView,
	SFTFlare,
	ExportControls,
	ExportPreview,
	ColorsSettings,
	InsertControls,
	FeidTable,
	EruptionsTable,
	HolesTable,
	FlaresTable,
	CMETable,
	ICMETable,
	ChimeraHoles,
	SolenHoles,
	SWPCHint,
	CrowControls,
	OmniControls,
	{
		name: 'Empty',
		Panel: () => null,
	},
];

function PanelWrapper<T>({ panel }: { panel: EventsPanel<T> }) {
	return (
		<div className={cn('h-full select-none overflow-clip', !panel.name?.includes('Table') && 'border')}>
			<panel.Panel />
		</div>
	);
}

function MenuWrapper<T>({ panel, params, set, setParams, Checkbox }: { panel: EventsPanel<T> } & ContextMenuProps<any>) {
	const details = (useContextMenuStore((state) => state.menu?.detail) as LayoutsMenuDetails | null) ?? null;
	const { name: type, isPlot, isSolar, isStat, Menu } = panel;
	return (
		<div className="flex flex-col gap-1 items-end select-none [&>*]:w-full [&>*]:text-right [&>*]:justify-end">
			{isPlot && (
				<>
					<div className="flex gap-2">
						<PlotIntervalInput solar={isSolar && (type !== 'Particles' || params.solarTime)} />
						{['Particles', 'X-Rays'].includes(type) && <Checkbox label="solar" k="solarTime" />}
					</div>
					<div className="separator" />
					<div className="flex gap-3">
						<EventsCheckbox label="grid" k="showGrid" />
						{(!isStat || type === 'Events history') && <EventsCheckbox label="markers" k="showMarkers" />}
						<EventsCheckbox label="legend" k="showLegend" />
						{type === 'Correlation' && <EventsCheckbox label="title" k="showTitle" />}
					</div>
				</>
			)}
			{isPlot && !isStat && (
				<>
					<div className="separator" />
					<div className="flex gap-3">
						<Checkbox label="time axis" k="showTimeAxis" />
						<Checkbox label="meta" k="showMetaInfo" />
						<Checkbox label="label" k="showMetaLabels" />
					</div>
					{(!isSolar || (type === 'Particles' && params.solarTime === false)) && (
						<div className="flex gap-3">
							<EventsCheckbox label="show unlisted" k="plotUnlistedEvents" />
							<EventsCheckbox label="MCs" k="showMagneticClouds" />
							<EventsCheckbox label="ends" k="showEventsEnds" />
						</div>
					)}
					{Menu && <div className="separator" />}
				</>
			)}
			{Menu && <Menu {...{ params, set, setParams, Checkbox }} />}
			{isPlot && (
				<>
					<div className="separator" />
					{details && (
						<Button className="h-7" onClick={() => renderPlotInANewTab(details.nodeId)}>
							Open image in new tab
						</Button>
					)}
				</>
			)}
		</div>
	);
}

const eventsPanels = Object.fromEntries(
	panels.map((p) => [
		p.name,
		{
			...p,
			defaultParams: { ...defaultPlotParams, ...p.defaultParams },
			Panel: () => <PanelWrapper panel={p as any} />,
			Menu: (props: ContextMenuProps<any>) => <MenuWrapper panel={p as any} {...props} />,
			Icon:
				p.name === 'Sun View' || p.name === 'Solar Timeline'
					? Sun
					: p.isSolar
						? ChartSpline
						: p.isStat
							? ChartNoAxesColumn
							: p.isPlot
								? ChartLine
								: p.name.includes('Table') || p.name.includes('Holes')
									? Table
									: Bolt,
		},
	]),
);

export default function EventsApp() {
	const { reset } = useEventsSettings();

	useEventListener('resetSettings', reset);

	return (
		<>
			<title>FEID - Forbush Effects and Interplanetary Disturbances database</title>
			<meta
				name="description"
				content="Multifunctional online interface to the Forbush Effects and Interplanetary Disturbances database"
			/>
			<CrowController />
			<AppLayout panels={eventsPanels} />
		</>
	);
}
