import { useQueries } from '@tanstack/react-query';
import type { sunSources } from '../../api';

export const closestFrameIdx = (cursor: number, timestamps: (number | null)[]) => {
	const firstTimestamp = timestamps.find((t) => t != null);
	if (firstTimestamp == null || cursor < firstTimestamp) return 0;
	let idx = timestamps.findIndex((t) => t && cursor < t);
	if (idx < 0) idx = timestamps.findLastIndex((t) => t != null);
	else if (timestamps[idx + 1] && cursor - timestamps[idx]! > timestamps[idx + 1]! - cursor) idx = idx + 1;
	return idx;
};

const LOOK_WINDOW = 20;
export const cadenceLookAhaed = (timestamps: (number | null)[], idx: number) => {
	if (idx >= timestamps.length - LOOK_WINDOW) return null;
	let acc = 0;
	let cnt = 0;
	for (let i = idx; i < idx + LOOK_WINDOW - 1; ++i) {
		if (timestamps[i + 1] == null || timestamps[i] == null) continue;

		const diff = timestamps[i + 1]! - timestamps[i]!;
		if (cnt === 0 ? diff > 60 * 30 : diff > (acc / cnt) * 2) continue;
		if (cnt === 0 ? diff < 60 : diff < acc / cnt / 2) continue;
		acc += diff;
		cnt += 1;
	}
	return cnt === 0 ? null : acc / cnt;
};

function parseTimestamps(buffer: ArrayBuffer) {
	const bytes = new Uint8Array(buffer);
	const view = new DataView(buffer);

	// Search for the '©cmt' atom marker: [0xA9, 'c', 'm', 't']
	// (With +faststart, this sits inside the 'moov' atom near the start of the file)
	for (let i = 4; i < bytes.length - 20; i++) {
		if (
			bytes[i] === 0xa9 &&
			bytes[i + 1] === 0x63 && // 'c'
			bytes[i + 2] === 0x6d && // 'm'
			bytes[i + 3] === 0x74 // 't'
		) {
			// Inside '©cmt' is a 'data' sub-atom:
			// [4 bytes size][4 bytes 'data'][4 bytes type][4 bytes locale][UTF-8 string]
			const dataAtomSize = view.getUint32(i + 4, false);
			const textStart = i + 4 + 16;
			const textEnd = i + 4 + dataAtomSize;

			const jsonStr = new TextDecoder('utf-8').decode(bytes.subarray(textStart, textEnd));
			return JSON.parse(jsonStr.slice(0, jsonStr.indexOf(']') + 1)) as (number | null)[];
		}
	}
	return null;
}

export const sunMovieUri = (time: number, source: (typeof sunSources)[number]) => {
	const para = new URLSearchParams({ time: time!.toString(), source }).toString();
	return `${import.meta.env.VITE_API}api/omni/sun?${para}`;
};

export function useSunMovieQueries(times: (number | null)[], sources: (typeof sunSources)[number][]) {
	return useQueries({
		queries: times.flatMap((time) =>
			sources.map((source) => ({
				enabled: time != null,
				queryKey: ['sun', source, time],
				queryFn: async () => {
					const res = await fetch(sunMovieUri(time!, source));

					if (res.status === 404) return null;
					if (!res.ok) throw new Error(`Failed to load: ${sunMovieUri(time!, source)}`);

					const buffer = await res.arrayBuffer();
					const timestamps = parseTimestamps(buffer);
					if (!timestamps) throw new Error(`Failed to parse timestamps: ${source} ${time}`);

					const blob = new Blob([buffer], { type: 'video/mp4' });
					const blobUrl = URL.createObjectURL(blob);

					const video = document.createElement('video');
					video.src = blobUrl;
					video.playsInline = true;
					video.preload = 'auto';
					return { blobUrl, video, timestamps };
				},
				staleTime: Infinity,
				gcTime: 1000 * 60 * 3,
				retry: 1,
			})),
		),
	});
}

export function exportSunMovieFrame(nodeId: string) {
	const parent = document.getElementById('node:' + nodeId);
	const videos = parent?.querySelectorAll('video');

	const video = Array.from(videos ?? []).find((video) => {
		return window.getComputedStyle(video).opacity === '1';
	});

	if (!video) return;

	const canvas = document.createElement('canvas');
	canvas.width = video.videoWidth;
	canvas.height = video.videoHeight;

	const ctx = canvas.getContext('2d');
	ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);

	canvas.toBlob((blob) => {
		if (!blob) return;
		const url = URL.createObjectURL(blob);
		window.open(url, '_blank');
	}, 'image/png');
}
