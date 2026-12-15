import { valueToString } from '../core/util';
import { prettyDate, timeInMargin } from '../../util';
import { EruptiveEntityMenu, EruptiveEntityTable } from './EruptiveEntityCore';
import { useEventsDebounced, useSelectedSource } from '../core/eventsState';
import { Window } from '../../app/LayoutWindow';
import { SunView } from '../panels/sun/SunView';
import { useLayoutContext, type ContextMenuProps } from '../../app/layout';

type CMEParams = {
	showLasco: boolean;
	showStereo: boolean;
};

function CMEMenu({ Checkbox }: ContextMenuProps<CMEParams>) {
	return (
		<>
			<EruptiveEntityMenu entity="cme" />
			<Checkbox k="showLasco" label="Show LASCO view" />
			<Checkbox k="showStereo" label="Show STEREO view" />
			<div className="separator" />
			<a className="flex gap-3" href="http://cdaw.gsfc.nasa.gov/CME_list/" target="_blank" rel="noreferrer">
				LASCO Catalog
			</a>
		</>
	);
}

function FLRMenu() {
	return <EruptiveEntityMenu entity="flare" />;
}

function ICMEMenu() {
	return (
		<>
			<EruptiveEntityMenu entity="icme" />
			<div className="separator" />
			<a className="flex gap-3" href="https://izw1.caltech.edu/ACE/ASC/DATA/level3/icmetable2.htm" target="_blank" rel="noreferrer">
				R&C Catalogue
			</a>
		</>
	);
}

function CMEPanel() {
	const { params, setParams } = useLayoutContext<CMEParams>();
	const { showLasco, showStereo } = params;
	const cursor = useEventsDebounced('cursor');
	const erupt = useSelectedSource('sources_erupt');
	const showCor = erupt?.cme_time || cursor?.entity === 'cme';

	return (
		<>
			{showLasco && showCor && (
				<Window id="lasco" params={{ sunSource: 'LASCO_C2' }} keepAspectRatio onClose={() => setParams({ showLasco: false })}>
					<SunView.Panel />
				</Window>
			)}
			{showStereo && showCor && (
				<Window id="stereo" params={{ sunSource: 'COR2_A' }} keepAspectRatio onClose={() => setParams({ showStereo: false })}>
					<SunView.Panel />
				</Window>
			)}
			<EruptiveEntityTable
				entity="cme"
				rowColorCallback={({ event: cme, erupt, feid }) => {
					const linkedEvents = cme.linked_events?.split?.(',');
					const linked = linkedEvents?.find(
						(lnk) =>
							(lnk.includes('GST') || lnk.includes('IPS')) && timeInMargin(feid.time, new Date(lnk.slice(0, 19) + 'Z'), 8 * 36e5),
					);

					if (linked) return 'text-orange';

					const cmeTime = erupt?.cme_time ?? feid.cme_time;
					const nearCme = cmeTime && timeInMargin(cme.time, cmeTime, 6e5);
					const nearFlr = cme.src === 'LSC' && erupt?.flr_start && timeInMargin(cme.time, erupt.flr_start, 36e5);

					return nearCme || nearFlr ? 'text-orange' : null;
				}}
				cellContent={(v) => valueToString(v, true)}
			/>
		</>
	);
}

function FLRPanel() {
	return (
		<EruptiveEntityTable
			entity="flare"
			rowColorCallback={({ event: flare, erupt, feid }) => {
				const flrTime = erupt?.flr_start ?? feid.flr_time;
				const cmeTime = erupt?.cme_time ?? feid.cme_time;

				if (flrTime && timeInMargin(flare.start_time, flrTime, 6e5)) return 'text-orange';

				if (!flare.class?.startsWith('X') && !flare.class?.startsWith('M')) return 'text-dark';

				const linkedEvents = flare.linked_events?.split?.(',');
				const linkedToCme =
					cmeTime && linkedEvents?.find((lnk) => lnk.includes('CME') && timeInMargin(cmeTime, new Date(lnk.slice(0, 19) + 'Z'), 6e5));

				return linkedToCme ? 'text-orange' : null;
			}}
			cellContent={(val, column) => {
				const str = valueToString(val, true);
				return ['peak', 'end'].includes(column.name) ? str.split(' ')[1] : str;
			}}
		/>
	);
}

function ICMEPanel() {
	return (
		<EruptiveEntityTable
			entity="icme"
			rowColorCallback={({ event: icme, feid }) => {
				const startClose = timeInMargin(icme.time, feid.time, 4 * 36e5);
				const mcClose = feid.mc_time && timeInMargin(icme.body_start, feid.mc_time, 4 * 36e5);

				return startClose || mcClose ? 'text-orange' : null;
			}}
			cellContent={(v, col) =>
				col.name === 'CME time' ? (v as any)?.map?.((vv: string) => prettyDate(new Date(vv)).slice(5))?.join('; ') : valueToString(v)
			}
		/>
	);
}

export const FlaresTable = {
	name: 'Flares Table',
	Panel: FLRPanel,
	Menu: FLRMenu,
};

export const CMETable = {
	name: 'CME Table',
	Panel: CMEPanel,
	Menu: CMEMenu,
};

export const ICMETable = {
	name: 'ICME Table',
	Panel: ICMEPanel,
	Menu: ICMEMenu,
};
