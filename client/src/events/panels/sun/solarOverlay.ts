import { useCallback, useEffect } from 'react';
import { font, color } from '../../../plots/common/plotUtil';
import { getSolarCursor, useSolarStore } from '../../core/solar';

const sz = 1000;
const sz2 = sz / 2;
const rs = 460;
const { PI, sin, cos } = Math;

function computeDecl(time: number) {
	const doy = ((time * 1000 - Date.UTC(new Date(time).getUTCFullYear(), 0, 0)) / 864e5) % 365.256;
	const ascDoy = 356;
	const decl = 7.155 * Math.sin(((doy - ascDoy) / 365.256) * 2 * Math.PI);

	return decl;
}

export function useSolarOverlay(canvas: HTMLCanvasElement | null) {
	const draw = useCallback(() => {
		const ctx = canvas?.getContext('2d');
		if (!canvas || !ctx) return;
		ctx.clearRect(0, 0, sz, sz);

		ctx.strokeStyle = color('green');
		ctx.fillStyle = 'white';
		ctx.lineWidth = 3;
		ctx.font = font(10);
		ctx.setLineDash([16, 80]);
		ctx.beginPath();
		ctx.arc(sz2, sz2, rs, 0, 2 * PI);
		ctx.stroke();

		ctx.beginPath();
		const cursor = getSolarCursor();
		const { event } = useSolarStore.getState();
		if (!event) return;
		const { lat, lon } = event;

		const near = Math.abs(cursor - event.time) < 2400;
		if (!lon || Math.abs(lon) < 90) ctx.setLineDash(near ? [16, 16] : []);
		if (near) ctx.lineWidth = 6;

		if (lat != null && lon != null) {
			const sunRotation = 360 / 27.27 / 86400; // kinda
			const rot = (cursor - event.time) * sunRotation;
			const flat = lat + computeDecl(cursor);
			const flon = lon + rot;
			const x = sz2 + rs * sin((flon / 180) * PI) * cos((flat / 180) * PI);
			const y = sz2 + rs * -sin((flat / 180) * PI);
			ctx.arc(x, y, 36, 0, 2 * PI);
		}
		ctx.stroke();
	}, [canvas]);

	useEffect(() => {
		if (!canvas) return;
		// eslint-disable-next-line react-hooks/immutability
		canvas.width = 1000;
		canvas.height = 1000;

		const drawFrame = () => {
			draw();
			frame = requestAnimationFrame(drawFrame);
		};
		let frame = requestAnimationFrame(drawFrame);
		return () => {
			cancelAnimationFrame(frame);
		};
	}, [canvas, draw]);
}
