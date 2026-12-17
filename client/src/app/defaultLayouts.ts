import type { Layout } from './layout';

export type LayoutPreset = {
	active: string;
	list: { [name: string]: Layout<{ [key: string]: any }> };
};

const feidDefaultLayouts: LayoutPreset = {
	active: 'overview',
	list: {
		overview: {
			tree: {
				root: {
					split: 'row',
					ratio: 0.4,
					children: ['left', 'right'],
				},
				right: {
					split: 'column',
					ratio: 0.4,
					children: ['top', 'bottom'],
				},
				top: {
					split: 'column',
					ratio: 0.6,
					children: ['p1', 'p2'],
				},
				bottom: {
					split: 'column',
					ratio: 0.7,
					children: ['p3', 'p4'],
				},
			},
			items: {
				left: {
					type: 'FEID Table',
					showAverages: true,
				},
				p1: {
					type: 'IMF + Speed',
				},
				p2: {
					type: 'SW Plasma',
					showTimeAxis: false,
				},
				p3: {
					type: 'Cosmic Rays',
					showAxyVector: true,
				},
				p4: {
					type: 'Geomagn',
					showTimeAxis: false,
				},
			},
		},
		stats: {
			tree: {
				root: {
					split: 'column',
					ratio: 0.6,
					children: ['top', 'bottom'],
				},
				top: {
					split: 'row',
					ratio: 0.66,
					children: ['topLeft', 'topR'],
				},
				topR: {
					split: 'column',
					ratio: 0.2,
					children: ['topCorner', 'topRight'],
				},
				bottom: {
					split: 'row',
					ratio: 0.66,
					children: ['row', 'bottomRight'],
				},
				row: {
					split: 'row',
					ratio: 0.5,
					children: ['p1', 'p2'],
				},
			},
			items: {
				topLeft: {
					type: 'FEID Table',
					showAverages: true,
				},
				p1: {
					type: 'Correlation',
				},
				p2: {
					type: 'Histogram',
				},
				bottomRight: {
					type: 'Events history',
				},
				topRight: {
					type: 'Superposed epochs',
				},
				topCorner: {
					type: 'Empty',
				},
			},
		},
		sources: {
			ignoreWhenCycling: true,
			tree: {
				root: {
					split: 'row',
					ratio: 0.67,
					children: ['column0', 'column1'],
				},
				sources0: {
					split: 'row',
					ratio: 0.44,
					children: ['insertCtr', 'cmes'],
				},
				column01top1: {
					split: 'row',
					ratio: 0.754,
					children: ['sources0', 'flares'],
				},
				column01top0: {
					split: 'row',
					ratio: 0.55,
					children: ['mainTable', 'swpc'],
				},
				column01top: {
					split: 'column',
					ratio: 0.3,
					children: ['column01top0', 'column01top1'],
				},
				column01bottom: {
					split: 'column',
					ratio: 0.7,
					children: ['eruptions', 'icmes'],
				},
				column0: {
					split: 'row',
					ratio: 0.48,
					children: ['column01', 'columnPlots'],
				},
				column1: {
					split: 'column',
					ratio: 0.68,
					children: ['sunView', 'underSun'],
				},
				underSun: {
					split: 'column',
					ratio: 0.3,
					children: ['sunTimeline', 'chsRow'],
				},
				chsRow: {
					split: 'row',
					ratio: 0.4,
					children: ['chsLeft', 'chsRight'],
				},
				chsRight: {
					split: 'column',
					ratio: 0.5,
					children: ['chsRightTop', 'chsRightBottom'],
				},
				column01: {
					split: 'column',
					ratio: 0.68,
					children: ['column01top', 'column01bottom'],
				},
				columnPlots: {
					split: 'column',
					ratio: 0.3,
					children: ['plots0', 'plots1'],
				},
				plots0: {
					split: 'column',
					ratio: 0.6,
					children: ['plot0', 'plot1'],
				},
				plots1: {
					split: 'column',
					ratio: 0.8,
					children: ['plots2', 'plot4'],
				},
				plots2: {
					split: 'column',
					ratio: 0.5,
					children: ['plot2', 'plot3'],
				},
			},
			items: {
				sdo0: {
					type: 'Sun View',
					src: 'AIA 193',
				},
				sdo1: {
					type: 'Sun View',
					src: 'LASCO C2',
					slave: true,
				},
				sunView: {
					type: 'Sun View',
				},
				sunTimeline: {
					type: 'Solar Timeline',
				},
				chsLeft: {
					type: 'Holes Src Table',
				},
				chsRightTop: {
					type: 'Solen Holes',
				},
				chsRightBottom: {
					type: 'Chimera Holes',
				},
				plot0: {
					type: 'SW Plasma',
					showTimeAxis: false,
					showMetaLabels: false,
				},
				plot1: {
					type: 'SW Types',
					showMetaLabels: false,
					showTimeAxis: false,
				},
				plot2: {
					type: 'IMF + Speed',
				},
				plot3: {
					type: 'Cosmic Rays',
					showAxyVector: true,
				},
				plot4: {
					type: 'Geomagn',
					showTimeAxis: false,
					showMetaLabels: false,
				},
				icmes: {
					type: 'ICME Table',
				},
				eruptions: {
					type: 'Erupt Src Table',
				},
				insertCtr: {
					type: 'Insert Controls',
				},
				cmes: {
					type: 'CME Table',
				},
				mainTable: {
					type: 'FEID Table',
					showAverages: false,
				},
				swpc: {
					type: 'SWPC Hint',
				},
				flares: {
					type: 'Flares Table',
				},
			},
		},
		export: {
			ignoreWhenCycling: true,
			tree: {
				root: {
					split: 'row',
					ratio: 0.5,
					children: ['left', 'rightTwo'],
				},
				left: {
					split: 'row',
					ratio: 0.5,
					children: ['leftTwo', 'previewAnd'],
				},
				previewAnd: {
					split: 'column',
					ratio: 0.7,
					children: ['preview', 'colors'],
				},
				leftTwo: {
					split: 'column',
					ratio: 0.4,
					children: ['tbl', 'exp'],
				},
				rightTwo: {
					split: 'column',
					ratio: 0.9,
					children: ['right', 'empty'],
				},
				right: {
					split: 'column',
					ratio: 0.4,
					children: ['top', 'bottom'],
				},
				bottom: {
					split: 'column',
					ratio: 0.7,
					children: ['p3', 'p4'],
				},
			},
			items: {
				tbl: {
					type: 'FEID Table',
					showAverages: false,
				},
				exp: {
					type: 'Export Controls',
				},
				colors: {
					type: 'Colors Settings',
				},
				empty: {
					type: 'Empty',
				},
				preview: {
					type: 'Export Preview',
				},
				top: {
					type: 'IMF + Speed',
					showTimeAxis: false,
				},
				p3: {
					type: 'Cosmic Rays',
				},
				p4: {
					type: 'Geomagn',
					showTimeAxis: false,
				},
			},
		},
	},
};

const realtimeDefaultLayouts: LayoutPreset = {
	active: 'swpc',
	list: {
		swpc: {
			tree: {
				root: {
					split: 'column',
					ratio: 0.55,
					children: ['top', 'bottom'],
				},
				top: {
					split: 'column',
					ratio: 0.5,
					children: ['imf', 'sw'],
				},
				bottom: {
					split: 'column',
					ratio: 0.6,
					children: ['plasma', 'geomag'],
				},
			},
			items: {
				imf: {
					type: 'IMF + Speed',
					showTimeAxis: false,
					showSpeed: false,
				},
				sw: {
					type: 'IMF + Speed',
					showBt: false,
					showBz: false,
				},
				plasma: {
					type: 'SW Plasma',
					showTimeAxis: false,
				},
				geomag: {
					type: 'Geomagn',
				},
			},
		},
	},
};

export const defaultLayouts = {
	feid: feidDefaultLayouts,
	realtime: realtimeDefaultLayouts,
};
