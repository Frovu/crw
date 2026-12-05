from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import re, cv2, pytesseract, os, atexit
import numpy as np
from datetime import datetime, timezone

os.environ["OMP_THREAD_LIMIT"] = "1"
TS_PATTERN = re.compile(r"(\d{4}).(\d{2}).(\d{2}).*(\d{2}).(\d{2}).(\d{2})")

def _ocr_worker(roi_gray: np.ndarray, source: str) -> int | None:
	upscaled = cv2.resize(roi_gray, None, fx=4, fy=4, interpolation=cv2.INTER_NEAREST if source == 'LASCO_C2' else cv2.INTER_LANCZOS4)
	blurred = cv2.GaussianBlur(upscaled, (5, 5), 0)
	_, thresh = cv2.threshold(blurred, 140 if source == 'LASCO_C2' else 135, 255, cv2.THRESH_BINARY_INV if source == 'LASCO_C2' else cv2.THRESH_OTSU)

	raw_text = pytesseract.image_to_string(thresh, config="--psm 7").strip()

	match = TS_PATTERN.search(raw_text)
	try:
		if not match: raise Exception()
		res = int(datetime(*[int(a) for a in match.groups()], tzinfo=timezone.utc).timestamp())
		# if res <= 1764549981:
		# 	print(datetime.utcfromtimestamp(res))
		# 	cv2.imwrite("tmp/debug_roi.png", thresh)
		# 	cv2.imwrite("tmp/debug_roi2.png", blurred)
		return res
	except:
		cv2.imwrite("tmp/debug_roi.png", upscaled)
		cv2.imwrite("tmp/debug_roi2.png", blurred)
		cv2.imwrite("tmp/debug_roi3.png", thresh)
		print(f"WARN: hv: timestamp OCR failed: [{raw_text}]")
		return None

def parse_timestamps(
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
		}.get(source, 100)
		roi = frame[height - 36 : height - 23, offset : offset + 138]

		# 2. Preprocess for white text + black border on grey background:
		gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
		rois.append(gray)

	cap.release()
	with ProcessPoolExecutor(max_workers=8) as pool:
		timestamps = list(pool.map(_ocr_worker, rois, [source for _ in rois]))

	a = np.array(timestamps)
	m_cadence = round(np.median(np.diff(a[a != None])))

	for i, tst in enumerate(timestamps):
		bad = tst and next((t for t in timestamps[i:] if t and t < tst), None)
		if i > 0 and (tst is None or bad):
			timestamps[i] = timestamps[i - 1] + m_cadence

	return timestamps
