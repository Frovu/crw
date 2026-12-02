import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import '../styles/index.css';
import 'uplot/dist/uPlot.min.css';
import TemperatureApp from '../crow/muon/Temperature';
import Neutron from '../crow/neutron/Neutron';
import MuonApp from '../crow/muon/Muon';
import OmniApp from '../crow/omni/Omni';
import { AuthNav, AuthWrapper } from './Auth';
import EventsApp from '../events/EventsApp';
import { dispatchCustomEvent, useEventListener } from '../util';
import {
	closeContextMenu,
	handleGlobalKeydown,
	openContextMenu,
	themeOptions,
	useAppSettings,
	logColor,
	APPS,
	useContextMenuStore,
	closeConfirmation,
	APP_NAME,
} from './app';
import { LayoutNav } from './LayoutNav';
import { Button } from '../components/Button';
import { SimpleSelect } from '../components/Select';
import { CatchErrors } from '../components/CatchErrors';
import { Confirmation } from '../components/Confirmation';
import ManualView from './Manual';
import RealtimeApp from '../crow/RealtimeApp';

const queryCache = new QueryCache();

queryCache.subscribe((event) => {
	if (event.type === 'removed') {
		if (!event.query.queryKey.includes('sun') || !event.query.state.data) return;
		const { video, blobUrl } = event.query.state.data as { video: HTMLVideoElement; blobUrl: string };

		video.pause();
		video.removeAttribute('src');
		video.load(); // Releases hardware decoder & buffered frames
		URL.revokeObjectURL(blobUrl);
	}
});

const theQueryClient = new QueryClient({
	queryCache,
});

// Tanstack Query dev tools
// This code is only for TypeScript
declare global {
	interface Window {
		__TANSTACK_QUERY_CLIENT__: import('@tanstack/query-core').QueryClient;
	}
}
// This code is for all users
window.__TANSTACK_QUERY_CLIENT__ = theQueryClient;

function Logs() {
	const { log } = useAppSettings();
	const [hover, setHover] = useState(false);
	const [expand, setExpand] = useState(false);
	const [show, setShow] = useState(true);
	const last = log.findLast((l) => l.type !== 'debug');

	useEffect(() => {
		queueMicrotask(() => setShow(true));
		const interval = setInterval(() => setShow(false), ['error', 'success'].includes(last?.type as any) ? 20000 : 5000);
		return () => clearInterval(interval);
	}, [last]);

	useEventListener('mousedown', () => setExpand(false));
	useEventListener('contextmenu', () => setExpand(false));

	return (
		<div
			className="grow h-full max-w-128 relative"
			onMouseEnter={() => setHover(true)}
			onMouseLeave={() => setHover(false)}
		>
			{!expand && hover && (
				<Button className="w-full h-full" onClick={() => setExpand((s) => !s)}>
					show logs
				</Button>
			)}
			{!expand && !hover && last && show && (
				<div
					className="pl-1 overflow-clip whitespace-nowrap text-ellipsis"
					style={{ color: last.type === 'info' ? 'var(--color-dark)' : logColor[last.type] }}
				>
					{last.text}
				</div>
			)}
			{expand && (
				<div className="absolute p-1 flex flex-col-reverse bg-bg border break-all w-full h-64 overflow-y-scroll left-0 bottom-0 text-xs">
					{[...log].reverse().map(({ time, text, type }) => (
						<div key={time.getTime() + text} style={{ color: logColor[type] }}>
							<span className="text-dark">{time.toLocaleTimeString('en-gb')}:</span> {text}
						</div>
					))}
				</div>
			)}
		</div>
	);
}

function App() {
	const { app, theme, setTheme, setApp } = useAppSettings();
	const confirmation = useContextMenuStore((s) => s.confirmation);

	useEffect(() => {
		const titleApp = APPS.find((a) => window.location.pathname.endsWith(a)) ?? null;
		if (titleApp != null && titleApp !== app) setApp(titleApp);

		const icon = document.head.querySelector("link[rel~='icon']") as HTMLAnchorElement;
		icon.href = app === 'feid' ? './feid.png' : './favicon.png';
	}, [app, setApp]);

	const selectApp = (a: (typeof APPS)[number]) => {
		window.history.replaceState(null, '', a);
		setApp(a as any);
	};

	useEventListener('action+switchTheme', () =>
		setTheme(themeOptions[(themeOptions.indexOf(theme) + 1) % themeOptions.length]),
	);
	document.documentElement.setAttribute('main-theme', theme);

	useEventListener('escape', closeContextMenu);
	useEventListener('mousedown', (e) => !(e.target instanceof HTMLHtmlElement) && closeContextMenu()); // fix for radix select
	useEventListener('contextmenu', (e: PointerEvent) => {
		e.preventDefault();
		closeContextMenu();
	});
	useEventListener('keydown', handleGlobalKeydown);

	if (app === null)
		return (
			<div>
				<title>Cosmic Rays Research Workstation - IZMIRAN</title>
				<meta
					name="description"
					content="A set of publicly available data applications used for research in IZMIRAN cosmic rays department"
				/>
				<h2 className="text-xl p-4 font-bold">Select an application:</h2>
				{APPS.map((ap) => (
					<Button key={ap} className="block p-1 ml-8 text-lg" onClick={() => selectApp(ap)}>
						- {APP_NAME[ap]}
					</Button>
				))}
			</div>
		);

	const showNav = app !== 'realtime';
	return (
		<div className="w-screen h-screen flex flex-col gap-[1px]">
			<div className="grow shrink min-h-0">
				<CatchErrors>
					{app === 'realtime' && <RealtimeApp />}
					{app === 'feid' && <EventsApp />}
					{app === 'meteo' && <TemperatureApp />}
					{app === 'neutron' && <Neutron />}
					{app === 'muon' && <MuonApp />}
					{app === 'omni' && <OmniApp />}
				</CatchErrors>
			</div>
			{showNav && (
				<div
					className="flex z-10 h-6 px-[2px] gap-[1px] items-center text-sm border-t [&>*:nth-child(n+2)]:border-l [&>*:nth-child(n+2)]:h-full select-none"
					onContextMenu={openContextMenu('app')}
				>
					<SimpleSelect
						className="pl-2 h-5 w-21 text-dark"
						options={APPS.map((a) => [a, '/' + a] as const)}
						value={app as any}
						onChange={(a) => selectApp(a)}
					/>
					<AuthNav />
					{app === 'feid' && <LayoutNav />}
					<div className="flex items-center pl-2 text-dark" title="Application color scheme">
						theme:
						<SimpleSelect
							className={theme === 'Monochrome' ? 'h-5 w-30' : 'h-5 w-16'}
							options={themeOptions.map((t) => [t, t] as const)}
							value={theme}
							onChange={(th) => setTheme(th)}
						/>
					</div>
					<div className="grow h-full" />
					<Logs />
					<Button className="px-4" onClick={() => dispatchCustomEvent('action+toggleManual')}>
						Info & Manual
					</Button>
				</div>
			)}
			{confirmation && (
				<CatchErrors>
					<Confirmation closeSelf={closeConfirmation} callback={confirmation.callback}>
						{confirmation.content}
					</Confirmation>
				</CatchErrors>
			)}
			<ManualView />
		</div>
	);
}

export default function AppWrapper() {
	const { renderColors } = useAppSettings();
	return (
		<div style={{ ...renderColors() }}>
			<QueryClientProvider client={theQueryClient}>
				<AuthWrapper>
					<App />
				</AuthWrapper>
			</QueryClientProvider>
		</div>
	);
}
