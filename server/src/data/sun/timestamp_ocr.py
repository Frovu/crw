from pathlib import Path
import re, cv2, pytesseract, os
import numpy as np
from datetime import datetime

os.environ["OMP_THREAD_LIMIT"] = "1"
TS_PATTERN = re.compile(r"(\d{2}).*(\d{2}).*(\d{2})")

def _ocr(sheet: np.ndarray, batch_size: int):
	row_height = sheet.shape[0] / batch_size
	data = pytesseract.image_to_data(sheet,
		config="--psm 6 --oem 1 -c tessedit_char_whitelist=0123456789:", output_type=pytesseract.Output.DICT)

	row_tokens = [[] for _ in range(batch_size)]
	for text, top, height, conf in zip(data["text"], data["top"], data["height"], data["conf"]):
		cleaned = text.strip()
		if not cleaned or int(conf) < 0:
			continue

		center_y = top + height / 2.0
		row_idx = int(center_y // row_height)
		if 0 <= row_idx < batch_size:
			row_tokens[row_idx].append(cleaned)

	results: list[int | None] = [None for i in range(batch_size)]
	for i, tokens in enumerate(row_tokens):
		if not len(tokens): continue
		try:
			match = TS_PATTERN.search(''.join(tokens))
			if not match: raise Exception()
			hr, min, sec = [int(a) for a in match.groups()]
			if hr > 23 or min > 59 or sec > 59: raise Exception()
			results[i] = hr * 3600 + min * 60 + sec
		except:
			print(f"WARN: hv: timestamp OCR failed: [{''.join(tokens)}]")
	return results

def _prepare_roi(frame, height, source):
	binary = source in ['LASCO_C2', 'COR2_A', 'EUVI_A_195']
	offset = {
		'AIA_193': 93,
		'LASCO_C2': 182,
		'SUVI_195': 112,
		'EUVI_A_195': 186,
		'COR2_A': 231
	}.get(source, 100) + 77
	roi = frame[height - 35 : height - 24, offset + (4 if binary else 1): offset + (58 if binary else 60)]

	# if binary: roi = roi [8:-8,:]
	gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
	upscaled = cv2.resize(gray, None, fx=4, fy=4, interpolation=cv2.INTER_NEAREST if binary else cv2.INTER_LANCZOS4)

	kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
	thick_gray = cv2.dilate(upscaled, kernel, iterations=1)
	blurred = cv2.GaussianBlur(thick_gray, (5, 5) if binary else (3, 3), 0)
	thr = 160 if source == 'COR2_A' else 144 if binary else 135
	_, thresh = cv2.threshold(blurred, thr, 255, cv2.THRESH_BINARY_INV if binary else cv2.THRESH_OTSU)
	cv2.imwrite('tmp/debug_roi.png', thresh)
	if not binary: thresh = cv2.bitwise_not(thresh)
	thresh = cv2.copyMakeBorder(
		thresh, 10, 10, 20, 20, cv2.BORDER_CONSTANT, value=255
	)

	return thresh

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
		if not ret: break
		rois.append(_prepare_roi(frame, height, source))
	cap.release()

	batch_size = 64
	times = []

	for i in range(0, len(rois), batch_size):
		slice = rois[i: i + batch_size]
		sheet = np.vstack(slice)
		if i == 0:
			cv2.imwrite('tmp/debug_sheet.png', sheet)
		times.extend(_ocr(sheet, len(slice)))

	timestamps: list[int | None] = [None for t in times]

	base = int(date.timestamp())
	max_interp_gap = 25 * 60
	min_cadence = 600 if source in ['LASCO_C2', 'COR2_A'] else 150

	last = -9999
	for i, tst in enumerate(times):
		if tst is None: continue
		if tst < last + min_cadence: continue
		found_lt = 0
		for tnext in times[i: i+5]:
			if tnext is not None and tnext < tst:
				found_lt += 1
		# print(tst and datetime.utcfromtimestamp(tst + base), found_lt)
		if found_lt > 2: continue

		timestamps[i] = base + tst
		last = tst


	for i, tst in enumerate(timestamps[1:-1]):
		prev, aft = timestamps[i], timestamps[i + 2]
		if source == 'LASCO_C2' and prev is None and aft is None: timestamps[i + 1] = None
		if tst is not None: continue
		if prev is None or aft is None or aft - prev > max_interp_gap:
			continue
		timestamps[i + 1] = (prev + aft) // 2

	if source == 'LASCO_C2':
		lasco_cadence = 12 * 60
		for i, tst in enumerate(timestamps[:-1]):
			if tst is not None or i == 0 or timestamps[i - 1] is None: continue
			gap_len = 0
			for tn in timestamps[i:]:
				if tn is not None: break
				gap_len += 1
			if not gap_len or i + gap_len >= len(timestamps): continue
			gap_diff = timestamps[i + gap_len] - timestamps[i - 1]
			print(gap_len, gap_diff / lasco_cadence - 1)
			if abs(gap_diff / lasco_cadence - 1 - gap_len) > .5: continue
			for gi in range(gap_len + 1):
				timestamps[i + gi] = timestamps[i - 1] + (gi + 1) * lasco_cadence

	# print()
	# for i, t in enumerate(timestamps):
	# 	print(times[i] and datetime.utcfromtimestamp(times[i] + base), t and datetime.utcfromtimestamp(t))

	return timestamps
