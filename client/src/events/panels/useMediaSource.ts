import { useEffect, useState } from 'react';

const MIME_CODEC = 'video/mp4; codecs="avc1.42E01E"';

type Timestamp = { time: number | null; videoTime: number };
type State =
	| {
			src: string | null;
			isReady: false;
	  }
	| {
			src: string | null;
			isReady: true;
			timestamps: Timestamp[];
	  };

export function useMediaSource(clips: Array<{ buffer: ArrayBuffer; timestamps: (number | null)[] } | null>) {
	const [state, setState] = useState<State>({ src: null, isReady: false });

	useEffect(() => {
		if (!clips || clips.length === 0 || !clips.find((c) => c)) {
			// eslint-disable-next-line react-hooks/set-state-in-effect
			return setState({ src: null, isReady: false });
		}
		if (!MediaSource.isTypeSupported(MIME_CODEC)) return console.error(`Unsupported MSE MIME/codec: ${MIME_CODEC}`);

		let cancelled = false;
		let sourceBuffer: SourceBuffer | null = null;
		const mediaSource = new MediaSource();
		const objectUrl = URL.createObjectURL(mediaSource);

		setState({ src: objectUrl, isReady: false });

		const appendChunk = (sb: SourceBuffer, buffer: ArrayBuffer) =>
			new Promise<void>((resolve, reject) => {
				const onUpdateEnd = () => {
					sb.removeEventListener('updateend', onUpdateEnd);
					sb.removeEventListener('error', onError);
					resolve();
				};
				const onError = (e: unknown) => {
					sb.removeEventListener('updateend', onUpdateEnd);
					sb.removeEventListener('error', onError);
					reject(e);
				};
				sb.addEventListener('updateend', onUpdateEnd);
				sb.addEventListener('error', onError);
				sb.appendBuffer(buffer);
			});

		const onSourceOpen = async () => {
			if (cancelled || mediaSource.readyState !== 'open') return;

			try {
				sourceBuffer = mediaSource.addSourceBuffer(MIME_CODEC);
				sourceBuffer.mode = 'sequence';

				const frames: Timestamp[] = [];
				let cumulativeOffset = 0;

				for (let clipIndex = 0; clipIndex < clips.length; clipIndex++) {
					if (cancelled || mediaSource.readyState !== 'open') return;
					if (!clips[clipIndex]) continue; // FIXME

					const { buffer, timestamps } = clips[clipIndex]!;
					await appendChunk(sourceBuffer, buffer);

					if (cancelled || mediaSource.readyState !== 'open') return;

					// Read exact cumulative end time from MSE after appending this clip
					const budLen = sourceBuffer.buffered.length;
					const newEnd = budLen > 0 ? sourceBuffer.buffered.end(budLen - 1) : cumulativeOffset;
					const actualDuration = newEnd - cumulativeOffset;

					if (timestamps.length > 0) {
						const frameStep = actualDuration / timestamps.length;
						for (let frameIndex = 0; frameIndex < timestamps.length; frameIndex++) {
							frames.push({
								time: timestamps[frameIndex],
								videoTime: cumulativeOffset + frameIndex * frameStep,
							});
						}
					}

					cumulativeOffset = newEnd;
				}

				if (!cancelled && mediaSource.readyState === 'open') {
					mediaSource.endOfStream();
					setState({
						isReady: true,
						src: objectUrl,
						timestamps: frames,
					});
				}
			} catch (err) {
				if (!cancelled) {
					console.error('MSE timeline build failed:', err);
				}
			}
		};

		mediaSource.addEventListener('sourceopen', onSourceOpen, { once: true });

		// Cleanup: abort pending operations, flush SourceBuffer RAM, and revoke Object URL
		return () => {
			cancelled = true;
			mediaSource.removeEventListener('sourceopen', onSourceOpen);

			if (sourceBuffer && mediaSource.readyState === 'open') {
				try {
					if (sourceBuffer.updating) {
						sourceBuffer.abort();
					}
					mediaSource.removeSourceBuffer(sourceBuffer);
				} catch {
					// Ignore if already detached during teardown
				}
			}

			if (mediaSource.readyState === 'open') {
				try {
					mediaSource.endOfStream();
				} catch {
					// Ignore if stream was already ended or closed
				}
			}

			URL.revokeObjectURL(objectUrl);
		};
	}, [clips]);

	return state;
}
