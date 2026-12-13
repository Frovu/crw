import { useEffect, type RefObject } from 'react';
import { font, color } from '../../../plots/common/plotUtil';
import { getSolarCursor, useSolarStore } from '../../core/solar';
import { serializeCoords } from '../../core/sourceActions';
import { dispatchCustomEvent, prettyDate } from '../../../util';
import type { sunSources } from '../../../api';

const sz = 1000;
const sz2 = sz / 2;
const rs = 460;
const { PI, sin, cos, round } = Math;
const deg2rad = PI / 180;

export function computeSolarTilt(timestamp: number) {
	// Reference node crossing: Dec 7, 2000 00:00 UTC (B0 = 0, heading South)
	const daysSinceNode = (timestamp - 976147200) / 86400;
	const yearAngle = (2 * PI * daysSinceNode) / 365.25636;
	// Max tilt is 7.25 degrees (0.1265 radians); negative because Dec -> Mar tilts South pole toward Earth
	return -0.126536 * Math.sin(yearAngle);
}

export function getStereoAngle(timestamp: number) {
	// Reference epoch: Aug 12, 2023 19:00 UTC (STEREO-A at 0° in Earth frame)
	const REF_CONJUNCTION_MS = 1691866800;
	// Synodic drift rate: ~ +21.65°/year (+0.05927°/day)
	const DRIFT_PER_DAY = -0.05927 * deg2rad;
	return (((timestamp - REF_CONJUNCTION_MS) / 86400) * DRIFT_PER_DAY) % (2 * PI);
}

export function useSolarOverlay(
	canvas: HTMLCanvasElement | null,
	videoRef: RefObject<HTMLVideoElement | null>,
	source: (typeof sunSources)[number],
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
		const minFrametime = 40;
		const isCor = ['LASCO_C2', 'COR2_A'].includes(source);
		const isStereo = ['EUVI_A_195', 'COR2_A'].includes(source);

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

			if (isStereo && isCor) {
				const r = 80;
				const stereoRad = getStereoAngle(cursor) + PI / 2;
				const sx = sz2 + r * Math.cos(stereoRad);
				const sy = sz2 + 20 + r * Math.sin(stereoRad);
				ctx.strokeStyle = 'white';
				ctx.lineWidth = 3;
				ctx.beginPath();
				ctx.moveTo(sz2, sz2 + 88);
				ctx.lineTo(sz2, sz2 + 20);
				ctx.lineTo(sx, sy);
				ctx.stroke();
				const ri = stereoRad < PI / 2 || stereoRad > PI * 1.5;
				ctx.fillText('SA', sx + (ri ? 5 : -30), sy - 5);
				ctx.fillText('E', sz2 - 4, sz2 + 110);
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
			if (!isCor && !isStereo && lat != null && lon != null) {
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

			if (source === 'LASCO_C2' && width != null && angle != null) {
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
				ctx.fillText(`width=${width}`, 8, 26);
				ctx.fillText(`angle=${angle}`, 8, 58);
				ctx.stroke();
			}
		};

		const onMouse = (e: MouseEvent) => {
			const { event } = useSolarStore.getState();
			if (!e.ctrlKey || !event) return;
			const cursor = getSolarCursor();

			const rect = (e.target as HTMLCanvasElement).getBoundingClientRect();

			const scl = sz / rect.width;
			const x = ((e.clientX - rect.x) * scl - sz2) / rs;
			const y = (sz2 - (e.clientY - rect.y) * scl) / rs;

			console.log(x);
			const r2 = x * x + y * y;
			if (r2 > 1) return null;
			const z = Math.sqrt(1 - r2);

			const b0 = computeSolarTilt(getSolarCursor());
			const y0 = y * cos(b0) + z * sin(b0);
			const z0 = -y * sin(b0) + z * cos(b0);

			const latRad = Math.asin(Math.max(-1, Math.min(1, y0)));
			const rotatedLonRad = Math.atan2(x, z0);

			const lat = latRad / deg2rad;
			const rotatedLon = rotatedLonRad / deg2rad;

			const dtDays = (cursor - event.time) / 86400;
			const synodicDegPerDay = 13.1988 - 2.0 * sin(latRad) ** 2;
			const lon = rotatedLon - dtDays * synodicDegPerDay;

			dispatchCustomEvent('setSolarCoordinates', {
				time: new Date(round(cursor - 3000) * 1e3),
				lat: round(lat),
				lon: round(lon),
			});
			e.stopPropagation();
		};

		const drawFrame = (now: number) => {
			draw(now);
			frame = requestAnimationFrame(drawFrame);
		};
		let frame = requestAnimationFrame(drawFrame);
		canvas.addEventListener('mousedown', onMouse);
		return () => {
			cancelAnimationFrame(frame);
			canvas.removeEventListener('mousedown', onMouse);
		};
	}, [canvas, source, videoRef]);
}
