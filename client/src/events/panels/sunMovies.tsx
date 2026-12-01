import { useQueries } from '@tanstack/react-query';
import type { sunSources } from '../../api';
import { useMemo, useEffect } from 'react';
import { logError } from '../../app/app';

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

export function useSunMovieQueries(times: (number | null)[], sources: (typeof sunSources)[number][]) {
	return useQueries({
		queries: times.flatMap((time) =>
			sources.map((source) => ({
				enabled: time != null,
				queryKey: ['sun', source, time],
				queryFn: async () => {
					const para = new URLSearchParams({ time: time!.toString(), source }).toString();
					const uri = `${import.meta.env.VITE_API}api/omni/sun?${para}`;
					const res = await fetch(uri);

					if (res.status === 404) return null;
					if (!res.ok) throw new Error(`Failed to load: ${uri}`);

					const buffer = await res.arrayBuffer();
					const timestamps = parseTimestamps(buffer);
					if (!timestamps) throw new Error(`Failed to parse timestamps: ${source} ${time}`);

					const blob = new Blob([buffer], { type: 'video/mp4' });
					return { blob, timestamps };
				},
				staleTime: Infinity,
				gcTime: 1000 * 60 * 3,
				retry: 1,
			})),
		),
	});
}

export function useSunMovie(time: number | null, source: (typeof sunSources)[number]) {
	const query = useSunMovieQueries([time], [source])[0];

	const videoUrl = useMemo(() => {
		if (!query.data?.blob) return null;
		return URL.createObjectURL(query.data.blob);
	}, [query.data]);

	// useEffect(() => {
	// 	if (!videoUrl) return;
	// 	return () => URL.revokeObjectURL(videoUrl);
	// }, [videoUrl]);

	useEffect(() => {
		if (query.error) logError(query.error.toString());
	}, [query.error]);

	return {
		videoUrl,
		timestamps: query.data?.timestamps ?? null,
		isLoading: query.isLoading,
		error: query.error,
	};
}
