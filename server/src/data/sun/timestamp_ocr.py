from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import re, cv2, pytesseract, os
import numpy as np
from datetime import datetime, timezone
from database import log

os.environ["OMP_THREAD_LIMIT"] = "1"
TS_PATTERN = re.compile(r"(\d{4}).(\d{2}).(\d{2}).*(\d{2}).(\d{2}).(\d{2})")

def _ocr_worker(roi_gray: np.ndarray) -> int | None:
	upscaled = cv2.resize(roi_gray, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
	blurred = cv2.GaussianBlur(upscaled, (5, 5), 0)
	_, thresh = cv2.threshold(blurred, 140, 255, cv2.THRESH_BINARY_INV)

	raw_text = pytesseract.image_to_string(thresh, config="--psm 7").strip()

	match = TS_PATTERN.search(raw_text)
	try:
		if not match: raise Exception()
		return int(datetime(*[int(a) for a in match.groups()], tzinfo=timezone.utc).timestamp())
	except:
		cv2.imwrite("tmp/debug_roi.png", thresh)
		log.debug(f"hv: timestamp OCR failed: [{raw_text}]")
		return None

def parse_timestamps(
	path: Path,
	source: str
):
	cap = cv2.VideoCapture(path)
	width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
	height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

	rois = []

	while True:
		ret, frame = cap.read()
		if not ret:
			break

		# 1. Crop bottom watermark strip (left half where timestamp sits)
		if source == 'LASCO_C2':
			roi = frame[height - 36 : height - 23, 180 : width-180]
		else:
			offset = 96 if source == 'AIA_193' else 110
			roi = frame[height - 36 : height - 23, offset : offset + 134]

		# 2. Preprocess for white text + black border on grey background:
		gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
		rois.append(gray)

	cap.release()
	with ProcessPoolExecutor(max_workers=8) as pool:
		timestamps = list(pool.map(_ocr_worker, rois))

	# linear interp single missing timestamps
	for i, tst in enumerate(timestamps):
		if tst is None and i > 0 and i < len(timestamps) - 2:
			prev, aft = timestamps[i-1], timestamps[i+1]
			if prev is not None and aft is not None:
				timestamps[i] = (prev + aft) // 2

	return timestamps
