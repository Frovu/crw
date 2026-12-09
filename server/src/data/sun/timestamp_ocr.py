from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import re, cv2, pytesseract, os, atexit
import numpy as np
from datetime import datetime, time, timezone

os.environ["OMP_THREAD_LIMIT"] = "1"
TS_PATTERN = re.compile(r"(\d{2}).*(\d{2}).*(\d{2})")

def _ocr_worker(roi_gray: np.ndarray, source: str) -> int | None:
	upscaled = cv2.resize(roi_gray, None, fx=4, fy=4, interpolation=cv2.INTER_NEAREST if source == 'LASCO_C2' else cv2.INTER_LANCZOS4)
	blurred = cv2.GaussianBlur(upscaled, (5, 5), 0)
	_, thresh = cv2.threshold(blurred, 144 if source == 'LASCO_C2' else 135, 255, cv2.THRESH_BINARY_INV if source == 'LASCO_C2' else cv2.THRESH_OTSU)

	raw_text = pytesseract.image_to_string(thresh, config="--psm 7").strip()

	match = TS_PATTERN.search(raw_text)
	try:
		if not match: raise Exception()
		hr, min, sec = [int(a) for a in match.groups()]
		if hr > 23 or min > 59 or sec > 59: raise Exception()
		res = hr * 3600 + min * 60 + sec
		return res
	except:
		cv2.imwrite("tmp/debug_roi.png", upscaled)
		cv2.imwrite("tmp/debug_roi2.png", blurred)
		cv2.imwrite("tmp/debug_roi3.png", thresh)
		print(f"WARN: hv: timestamp OCR failed: [{raw_text}]")
		return None

def parse_timestamps(
	date: datetime,
	path: Path,
	source: str
):
	cap = cv2.VideoCapture(path)
	height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

	rois = []

	while True:
		ret, frame = cap.read()
		if not ret:
			break

		offset = {
			'AIA_193': 96,
			'LASCO_C2': 182,
			'SUVI_195': 112,
			'EUVI_A_195': 186
		}.get(source, 100) + 77
		roi = frame[height - 36 : height - 23, offset : offset + 61]

		gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
		rois.append(gray)

	cap.release()
	with ProcessPoolExecutor(max_workers=4) as pool:
		times = list(pool.map(_ocr_worker, rois, [source for _ in rois]))
	timestamps: list[int | None] = [None for t in times]

	base = int(date.timestamp())
	max_interp_gap = 25 * 60

	last = 0
	for i, tst in enumerate(times):
		if tst is None: continue
		if tst < last: continue
		found_lt = 0
		for tnext in times[i: i+5]:
			if tnext is not None and tnext < tst:
				found_lt += 1
				break
		if found_lt > 1: continue

		timestamps[i] = base + tst
		last = tst

	for i, tst in enumerate(timestamps[1:-1]):
		if tst is not None: continue
		prev, aft = timestamps[i], timestamps[i + 2]
		if prev is None or aft is None or aft - prev > max_interp_gap:
			continue
		timestamps[i + 1] = (prev + aft) // 2

	return timestamps
