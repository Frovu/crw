import { useEffect, type RefObject } from 'react';
import { font, color } from '../../../plots/common/plotUtil';
import { getSolarCursor, useSolarStore } from '../../core/solar';
import { serializeCoords } from '../../core/sourceActions';
import { prettyDate } from '../../../util';
import type { SunSource } from './useMediaSource';

const sz = 1000;
const sz2 = sz / 2;
const rs = 460;
const { PI, sin, cos } = Math;
const deg2rad = PI / 180;

export function computeSolarTilt(timestamp: number) {
	// Reference node crossing: Dec 7, 2000 00:00 UTC (B0 = 0, heading South)
	const daysSinceNode = (timestamp - 976147200) / 86400;
	const yearAngle = (2 * PI * daysSinceNode) / 365.25636;
	// Max tilt is 7.25 degrees (0.1265 radians); negative because Dec -> Mar tilts South pole toward Earth
	return -0.126536 * Math.sin(yearAngle);
}

export function useSolarOverlay(
	canvas: HTMLCanvasElement | null,
	videoRef: RefObject<HTMLVideoElement | null>,
	source: SunSource,
) {
	// eslint-disable-next-line react-hooks/immutability
	useEffect(() => {
		const ctx = canvas?.getContext('2d');
		if (!canvas || !ctx) return;
		// eslint-disable-next-line react-hooks/immutability
		canvas.width = 1000;
		canvas.height = 1000;

		let lastx: number;
		let lasty: number;
		let lasttm: number;
		let lastTime = 0;
		const minFrametime = 30;
		const isCor = ['LASCO_C2', 'COR_1_A'].includes(source as any);

		const draw = (now: number) => {
			if (now - lastTime <= minFrametime) return;
			lastTime = now;

			const cursor = getSolarCursor();
			const b0 = computeSolarTilt(cursor);

			const { event } = useSolarStore.getState();

			ctx.clearRect(0, 0, sz, sz);

			ctx.strokeStyle = color('green');
			ctx.fillStyle = 'white';
			ctx.lineCap = 'round';
			ctx.lineWidth = 3;

			const date = prettyDate(cursor);
			ctx.font = font(20);
			if (!isCor) {
				ctx.fillText(date.slice(0, 16), 12, 998);
				ctx.fillText('B₀= ' + (b0 / deg2rad).toFixed(1), 16, 72);
				ctx.font = font(40);
				ctx.fillText(date.slice(5, 13), 12, 42);

				ctx.setLineDash([17, 80]);
				ctx.beginPath();
				ctx.arc(sz2, sz2, rs, 0, 2 * PI);
				ctx.stroke();
			} else {
				ctx.fillText(date.slice(0, 16), 400, 980);
			}

			if (!event) return;
			const { lat, lon, label, width, angle } = event;
			const isCME = label.includes('CME') || label.includes('ERU');

			const near = isCME ? Math.abs(cursor - event.time - 2400) < 7200 : Math.abs(cursor - event.time - 1200) < 2400;
			const far = Math.abs(cursor - event.time - 4 * 3600) > 24 * 3600;
			const back = lon && Math.abs(lon) > 85;
			if (!lon || Math.abs(lon) < 90 || back) ctx.setLineDash(near || back ? (isCME ? [16, 35] : [7, 25]) : []);
			if (near) ctx.lineWidth = 8;
			if (far || back) ctx.strokeStyle = color('green', 0.5);

			ctx.font = font(24, false, 'bold');
			ctx.fillText(label, 12, isCor ? 980 : 950);
			if (!isCor && lat != null && lon != null) {
				const latRad = lat * deg2rad;
				const dtDays = (cursor - event.time) / 86400;
				const synodicDegPerDay = 13.1988 - 2.0 * sin(latRad) ** 2;
				const lonRad = (lon + dtDays * synodicDegPerDay) * deg2rad;

				const x = cos(latRad) * sin(lonRad);
				const y = sin(latRad) * cos(b0) - cos(latRad) * cos(lonRad) * sin(b0);

				const px = sz2 + x * rs;
				const py = sz2 - y * rs;

				if (lastx != null && lasttm === event.time && Math.abs(lastx - px) > 10) {
					const show = () => {
						lastx = px;
						lasty = py;
					};
					videoRef.current?.addEventListener('seeked', show, { once: true });
					setTimeout(show, 100);
				} else {
					lastx = px;
					lasty = py;
					lasttm = event.time;
				}
				ctx.beginPath();
				ctx.arc(lastx, lasty, isCME ? 64 : 36, 0, 2 * PI);
				ctx.stroke();
				ctx.fillText(serializeCoords({ lat, lon }), 12, 920);
			}

			if (isCor && width != null && angle != null) {
				const rcor = 201;
				const rview = 640;
				const angle0 = 270 - angle - width / 2;
				const angle1 = 270 - angle + width / 2;
				ctx.setLineDash([]);
				ctx.beginPath();
				ctx.arc(sz2, sz2, rcor, (angle0 / 180) * PI, (angle1 / 180) * PI);

				const a1 = angle - width / 2;
				const a2 = angle + width / 2;

				const lines = width === 360 ? [angle] : [a1, a2];

				for (const ang of lines) {
					const xr = sz2 + rcor * sin(PI + (ang / 180) * PI);
					const yr = sz2 + rcor * cos(PI + (ang / 180) * PI);
					const xb = sz2 + rview * sin(PI + (ang / 180) * PI);
					const yb = sz2 + rview * cos(PI + (ang / 180) * PI);
					ctx.moveTo(xr, yr);
					ctx.lineTo(xb, yb);
				}

				ctx.font = font(32);
				ctx.fillText(`width=${width}`, 820, 24);
				ctx.fillText(`angle=${angle}`, 820, 58);
				ctx.stroke();
			}
		};

		const drawFrame = (now: number) => {
			draw(now);
			frame = requestAnimationFrame(drawFrame);
		};
		let frame = requestAnimationFrame(drawFrame);
		return () => {
			cancelAnimationFrame(frame);
		};
	}, [canvas, source, videoRef]);
}
